import { createHmac } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import type { ServerWebSocket } from "bun";
import QRCode from "qrcode";
import { ErroSala, Sala } from "./sala";
import { buscaLigada, buscar, detalhes, idDoLink } from "./youtube";

type Dados = {
  cid: string; // identifica a conexão; é o endereço usado na sinalização de voz
  sala?: Sala;
  papel?: "tv" | "palco" | "celular"; // "palco" é uma tela extra, sem comando
  id?: string;
  tela?: string; // a tela que esta conexão é, ou diante da qual a pessoa está
  ehTela?: boolean;
  relatos?: number;
  reserva?: string[]; // telas que ainda não fecharam a ligação direta de voz
  ip: string;
  creditos: { n: number; em: number }; // freio de mensagens
  pedindo?: boolean;
  ultimaBusca: number;
  ultimaReacao: number;
  paradaDesde?: number; // tela mestre com o vídeo preso
  presa?: number; // música em que o vídeo desta tela não andou
};
type Tempo = { chave: number; pos: number; dur: number; em: number; tocando: boolean; parado: boolean };
type Ws = ServerWebSocket<Dados>;

const PORTA = Number(process.env.PORT ?? 4321);
const PUBLICO = join(import.meta.dir, "../public");
const REACOES = ["fogo", "amei", "arrasou", "ri", "bis"];
const LIMITE_SALAS = 500;
const GRACA = Number(process.env.GRACA_MS ?? 6000);
const PACIENCIA = 25_000; // mais que um anúncio que não dá para pular
const SEIS_HORAS = 6 * 3600_000;

const salas = new Map<string, Sala>();
const conexoes = new Map<Sala, Set<Ws>>();
const mics = new Map<Sala, Set<Ws>>(); // celulares com o microfone aberto: um, ou dois no dueto
const micsDe = (sala: Sala) => mics.get(sala) ?? new Set<Ws>();
const tempos = new Map<Sala, Tempo>(); // última posição contada pela tela mestre
const volumes = new Map<Sala, { voz: number; musica: number }>(); // 0 a 100, valem para todas as telas
const VOLUME_PADRAO = { voz: 60, musica: 60 };
const LIMITE_TELAS = 20; // o celular de quem canta envia a voz para cada uma

const telasDe = (sala: Sala) => [...(conexoes.get(sala) ?? [])].filter((c) => c.data.ehTela);

/** A tela de quem canta dita o tempo; as outras se alinham a ela. */
function mestreDe(sala: Sala) {
  const todas = telasDe(sala), livres = todas.filter((c) => c.data.presa !== sala.atual?.chave);
  const telas = livres.length ? livres : todas; // uma tela cujo vídeo não anda não segura a festa
  const ehDono = (c: Ws) => Boolean(c.data.id) && c.data.id === sala.atual?.dono;
  const cantor = [...micsDe(sala)].find(ehDono) ?? [...(conexoes.get(sala) ?? [])].find(ehDono);
  return telas.find((c) => c.data.tela === cantor?.data.tela) ?? telas.find((c) => c.data.papel === "tv") ?? telas[0];
}

/** Freio simples: `max` de uma vez, repondo `porSegundo`. */
function gastar(c: { n: number; em: number }, max: number, porSegundo: number) {
  const agora = Date.now();
  c.n = Math.min(max, c.n + ((agora - c.em) / 1000) * porSegundo);
  c.em = agora;
  return c.n >= 1 && (c.n--, true);
}
const freios = new Map<string, { n: number; em: number }>();
const porIp = new Map<string, number>(); // conexões abertas
const CONEXOES_POR_IP = Number(process.env.CONEXOES_POR_IP ?? 150); // uma festa inteira sai pelo mesmo Wi-Fi
/** Limita uma ação por endereço: 20 em 10 minutos. */
function podeIp(acao: string, ip: string) {
  const k = `${acao} ${ip}`, c = freios.get(k) ?? { n: 20, em: Date.now() };
  freios.set(k, c);
  return gastar(c, 20, 20 / 600);
}
/** Atrás do proxy, o endereço de quem chama é o último que o proxy anotou. */
const ipDe = (req: Request, direto?: string) =>
  (process.env.CONFIAR_PROXY ? req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() : "") || direto || "?";

function servidoresIce() {
  const lista: object[] = [{ urls: process.env.STUN_URL || "stun:stun.l.google.com:19302" }];
  const { TURN_URL, TURN_SECRET } = process.env;
  if (TURN_URL && TURN_SECRET) {
    // Credencial temporária no formato do coturn (use-auth-secret).
    const username = String(Math.floor(Date.now() / 1000) + 12 * 3600);
    lista.push({ urls: TURN_URL.split(","), username, credential: createHmac("sha1", TURN_SECRET).update(username).digest("base64") });
  }
  return lista;
}

function novaSala() {
  if (salas.size >= LIMITE_SALAS) return null;
  const letras = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let codigo: string;
  do codigo = Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => letras[n % letras.length]).join("");
  while (salas.has(codigo));
  const sala: Sala = new Sala(codigo, crypto.randomUUID(), () => { transmitir(sala); agendarGravacao(); });
  salas.set(codigo, sala);
  conexoes.set(sala, new Set());
  return sala;
}

// As festas ficam em disco para sobreviver a um reinício. O arquivo tem as chaves de acesso das salas.
const PASTA = process.env.DADOS ?? join(import.meta.dir, "../dados");
const ARQUIVO = join(PASTA, "salas.json");
let gravacao: ReturnType<typeof setTimeout> | undefined;
function agendarGravacao() {
  gravacao ??= setTimeout(gravar, 1000);
}
function gravar() {
  clearTimeout(gravacao);
  gravacao = undefined;
  try {
    mkdirSync(PASTA, { recursive: true });
    const lista = [...salas.values()].map((s) => ({ sala: s.guardar(), volumes: volumes.get(s) }));
    writeFileSync(`${ARQUIVO}.novo`, JSON.stringify(lista), { mode: 0o600 });
    renameSync(`${ARQUIVO}.novo`, ARQUIVO); // troca de uma vez: uma queda no meio não corrompe o arquivo
  } catch (e) { console.error("não gravei as salas:", e); }
}
function retomarSalas() {
  if (!existsSync(ARQUIVO)) return;
  try {
    for (const g of JSON.parse(readFileSync(ARQUIVO, "utf8"))) {
      if (Date.now() - g.sala.ultimoUso > SEIS_HORAS) continue;
      const sala: Sala = Sala.retomar(g.sala, () => { transmitir(sala); agendarGravacao(); });
      salas.set(sala.codigo, sala);
      conexoes.set(sala, new Set());
      if (g.volumes) volumes.set(sala, g.volumes);
    }
  } catch (e) { console.error("não consegui retomar as salas:", e); }
}

// Fotos: um arquivo pequeno por pessoa, que some quando ela ou a sala vai embora.
const FOTOS = join(PASTA, "fotos"), FOTO_MAX = 60_000;
const arquivoDaFoto = (codigo: string, id: string) => join(FOTOS, `${codigo}-${id}.jpg`);
function limparFotos() {
  if (!existsSync(FOTOS)) return;
  for (const nome of readdirSync(FOTOS)) {
    const [codigo, id] = nome.replace(".jpg", "").split("-");
    if (!salas.get(codigo!)?.pessoas.get(id!)?.foto) unlinkSync(join(FOTOS, nome));
  }
}
async function receberFoto(req: Request, sala?: Sala) {
  const p = sala?.porToken(req.headers.get("x-chave") ?? "");
  if (!sala || !p) return new Response("Entre na festa primeiro", { status: 403 });
  if (!podeIp("foto", `${sala.codigo}${p.id}`)) return new Response("Fotos demais. Espere um pouco.", { status: 429 });
  if (req.method === "DELETE") {
    sala.definirFoto(p.id, null);
    await Bun.file(arquivoDaFoto(sala.codigo, p.id)).delete().catch(() => {});
    return new Response(null, { status: 204 });
  }
  if (!(Number(req.headers.get("content-length")) <= FOTO_MAX)) return new Response("Foto grande demais", { status: 413 });
  const b = await req.bytes();
  if (b.length > FOTO_MAX || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return new Response("Mande uma foto JPEG", { status: 415 });
  mkdirSync(FOTOS, { recursive: true });
  await Bun.write(arquivoDaFoto(sala.codigo, p.id), b, { mode: 0o600 });
  sala.definirFoto(p.id, Date.now().toString(36));
  return new Response(null, { status: 204 });
}
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { gravar(); process.exit(0); });

const enviar = (ws: Ws, msg: unknown) => void ws.send(JSON.stringify(msg));

function transmitir(sala: Sala) {
  const abertos = micsDe(sala);
  for (const c of abertos) if (!sala.canta(c.data.id)) abertos.delete(c);
  const lista = [...abertos].map((c) => c.data.cid);
  const mestre = mestreDe(sala);
  const telas = telasDe(sala);
  let tempo = tempos.get(sala);
  if (tempo?.tocando && !telas.length) {
    // Ninguém assistindo: a música espera onde parou.
    const agora = Date.now();
    tempos.set(sala, (tempo = { ...tempo, pos: Math.min(tempo.dur || Infinity, tempo.pos + (agora - tempo.em) / 1000), em: agora, tocando: false }));
  }
  for (const ws of conexoes.get(sala) ?? []) {
    enviar(ws, {
      t: "estado", ...sala.estado(ws.data.id), buscaLigada: buscaLigada(),
      volumes: volumes.get(sala) ?? VOLUME_PADRAO,
      mestre: ws === mestre,
      mics: lista,
      vozes: [...abertos].map((c) => ({ cid: c.data.cid, selo: sala.pessoas.get(c.data.id!)?.selo ?? 0 })),
      cantorAqui: [...abertos].some((c) => c.data.tela === ws.data.tela), // o par canta diante desta tela
      tempo: tempo && tempo.chave === sala.atual?.chave ? tempo : null,
      ouvintes: !abertos.has(ws) ? undefined
        : telas.filter((c) => c !== ws).map((c) => ({ cid: c.data.cid, minha: c.data.tela === ws.data.tela })),
    });
  }
}

function acomodar(ws: Ws, sala: Sala, dados: Partial<Dados>) {
  Object.assign(ws.data, dados, { sala });
  conexoes.get(sala)!.add(ws);
  enviar(ws, { t: "oi", ice: servidoresIce() });
  transmitir(sala);
}

/** Onde a pessoa vê a festa: diante de uma tela da sala ou no próprio aparelho. */
function telaDaPessoa(sala: Sala, id: string, pedido: unknown, ws: Ws): Pick<Dados, "tela" | "ehTela"> {
  if (typeof pedido === "string" && /^(tv|c-\w{4,12})$/.test(pedido)) return { tela: pedido, ehTela: false };
  if (!ws.data.ehTela && telasDe(sala).length >= LIMITE_TELAS) throw new ErroSala("Essa festa já tem telas demais.");
  return { tela: `p-${id}`, ehTela: true };
}

function enderecoPublico(req: Request) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, "");
  const u = new URL(req.url);
  if (req.headers.get("x-forwarded-proto") === "https") return `https://${u.host}`; // atrás de proxy ou túnel
  if (["localhost", "127.0.0.1"].includes(u.hostname)) {
    // "localhost" no QR levaria o celular para ele mesmo; usa o IP da rede.
    const ip = Object.values(networkInterfaces()).flat().find((i) => i?.family === "IPv4" && !i.internal)?.address;
    if (ip) u.hostname = ip;
  }
  return u.origin;
}

async function tratar(ws: Ws, m: any) {
  const d = ws.data;
  if (m.t === "ping") return enviar(ws, { t: "pong", t0: m.t0, s: Date.now() });
  if (!d.sala) {
    const sala = salas.get(String(m.codigo ?? "").toUpperCase());
    if (!sala) {
      enviar(ws, { t: "semSala" });
      if (!podeIp("codigo", d.ip)) ws.close(); // alguém tentando adivinhar códigos
      return;
    }
    if (m.t === "tv") {
      if (m.token !== sala.tokenTv) return enviar(ws, { t: "semSala" });
      return acomodar(ws, sala, { papel: "tv", tela: "tv", ehTela: true });
    }
    if (m.t === "palco") {
      if (!/^c-\w{4,12}$/.test(String(m.tela))) return;
      if (telasDe(sala).length >= LIMITE_TELAS) throw new ErroSala("Essa festa já tem telas demais.");
      return acomodar(ws, sala, { papel: "palco", tela: m.tela, ehTela: true });
    }
    if (m.t === "entrar") {
      if (typeof m.token !== "string" || m.token.length < 16 || m.token.length > 64) return;
      const p = sala.entrar(m.token, String(m.nome ?? ""), m.selo);
      let onde;
      try { onde = telaDaPessoa(sala, p.id, m.tela, ws); } catch (e) { sala.sair(p.id); throw e; }
      return acomodar(ws, sala, { papel: "celular", id: p.id, ...onde });
    }
    return;
  }

  const { sala } = d;
  if (d.ehTela && ws === mestreDe(sala)) {
    if (m.t === "terminou") return sala.terminou(Number(m.chave));
    if (m.t === "falhou") return sala.falhou(Number(m.chave));
    if (m.t === "tempo") return marcarTempo(ws, sala, m);
  }
  if (m.t === "sinal") {
    // Só passa entre o microfone aberto e uma tela da mesma sala.
    const abertos = micsDe(sala);
    const alvo = [...conexoes.get(sala)!].find((c) => c.data.cid === m.para);
    if (alvo && alvo !== ws && ((abertos.has(ws) && alvo.data.ehTela) || (abertos.has(alvo) && d.ehTela))) {
      enviar(alvo, { t: "sinal", de: d.cid, dados: m.dados });
    }
    return;
  }
  if (m.t === "ouvindo") {
    // A tela confirma para quem canta que a voz chegou e está tocando.
    const mic = [...micsDe(sala)].find((c) => c.data.cid === m.de);
    if (mic && d.ehTela && Number.isFinite(m.nivel)) enviar(mic, { t: "ouvindo", minha: d.tela === mic.data.tela, nivel: m.nivel, tocando: Boolean(m.tocando), atraso: Number(m.atraso) || 0, perda: Number(m.perda) || 0, cortes: Number(m.cortes) || 0 });
    return;
  }
  if (m.t === "relato") {
    if (d.ehTela && (d.relatos = (d.relatos ?? 0) + 1) <= 40) console.log("tela", JSON.stringify(m.info ?? null).slice(0, 600));
    return;
  }
  if (d.papel === "palco") return;

  const quem = d.papel === "tv" ? "tv" : d.id!;
  switch (m.t) {
    case "comecar": return sala.comecar(quem);
    case "pausar": return sala.pausar(quem, Boolean(m.valor));
    case "pular": return sala.pular(quem);
    case "remover": return sala.remover(quem, Number(m.chave));
    case "encerrarFesta": return sala.encerrarFesta(quem);
    case "passarComando": return sala.passarComando(quem, String(m.id));
    case "tirar":
      sala.tirar(quem, String(m.id));
      return despedir(sala, String(m.id));
  }
  if (m.t === "volume") {
    if (quem !== "tv" && quem !== sala.anfitriao && !sala.canta(quem)) throw new ErroSala("Só quem está no palco mexe no volume.");
    const novo = { ...(volumes.get(sala) ?? VOLUME_PADRAO) };
    for (const k of ["voz", "musica"] as const) if (Number.isFinite(m[k])) novo[k] = Math.max(0, Math.min(100, Math.round(m[k])));
    volumes.set(sala, novo);
    return transmitir(sala);
  }
  if (d.papel === "tv") return;
  const agora = Date.now();
  switch (m.t) {
    case "tela":
      Object.assign(d, telaDaPessoa(sala, quem, m.tela, ws));
      return transmitir(sala);
    case "nome": return sala.renomear(quem, String(m.nome ?? ""), m.selo);
    case "convidar": return sala.convidar(quem, Number(m.chave), typeof m.id === "string" ? m.id : null);
    case "responder": return sala.responder(quem, Number(m.chave), Boolean(m.sim));
    case "antecipar": return sala.antecipar(quem, Number(m.chave));
    case "sair":
      sala.sairDeVez(quem);
      return despedir(sala, quem);
    case "mic":
      if (m.ligado) {
        if (!sala.canta(quem)) throw new ErroSala("O microfone abre quando chegar a sua vez.");
        const abertos = micsDe(sala);
        for (const c of abertos) if (c.data.id === quem) abertos.delete(c); // um microfone por pessoa
        mics.set(sala, abertos.add(ws));
      } else micsDe(sala).delete(ws);
      return transmitir(sala);
    case "reserva":
      if (Array.isArray(m.para)) d.reserva = m.para.slice(0, LIMITE_TELAS).map(String);
      return;
    case "diag":
      if (process.env.DIAGNOSTICO) console.log("voz", sala.codigo, d.cid, JSON.stringify(m.info ?? null).slice(0, 300));
      return;
    case "luz": return sala.acender(quem, Boolean(m.acesa));
    case "votar": return sala.votar(quem, Number(m.nota));
    case "adicionar": {
      const id = idDoLink(String(m.link ?? ""));
      if (!id) throw new ErroSala("Esse não parece um link do YouTube.");
      if (d.pedindo) throw new ErroSala("Calma, um pedido por vez.");
      d.pedindo = true;
      try { sala.adicionar(quem, await detalhes(id)); } finally { d.pedindo = false; }
      return enviar(ws, { t: "adicionada" });
    }
    case "buscar": {
      if (!buscaLigada()) return;
      if (agora - d.ultimaBusca < 1000) throw new ErroSala("Calma, uma busca por vez.");
      d.ultimaBusca = agora;
      return enviar(ws, { t: "resultados", lista: await buscar(String(m.q ?? "")) });
    }
    case "reagir": {
      if (!REACOES.includes(m.tipo) || agora - d.ultimaReacao < 250) return;
      d.ultimaReacao = agora;
      for (const c of conexoes.get(sala)!) if (c.data.ehTela || sala.canta(c.data.id)) enviar(c, { t: "reacao", tipo: m.tipo, nome: sala.pessoas.get(quem)?.nome ?? "", selo: sala.pessoas.get(quem)?.selo ?? 0 });
    }
  }
}

/** Fecha as conexões de quem deixou a festa. */
function despedir(sala: Sala, id: string) {
  for (const c of [...conexoes.get(sala)!].filter((c) => c.data.id === id)) {
    enviar(c, { t: "fora" });
    conexoes.get(sala)!.delete(c);
    micsDe(sala).delete(c);
    c.close();
  }
  transmitir(sala);
}

function marcarTempo(ws: Ws, sala: Sala, m: any) {
  if (![m.pos, m.dur, m.em].every(Number.isFinite) || m.chave !== sala.atual?.chave) return;
  if (Math.abs(m.em - Date.now()) > 5000) return;
  const tempo: Tempo = { chave: m.chave, pos: m.pos, dur: m.dur, em: m.em, tocando: Boolean(m.tocando), parado: Boolean(m.parado) };
  tempos.set(sala, tempo);
  if (!tempo.parado) ws.data.paradaDesde = undefined;
  else if (Date.now() - (ws.data.paradaDesde ??= Date.now()) > PACIENCIA && telasDe(sala).some((c) => c !== ws && c.data.presa !== m.chave)) {
    ws.data.paradaDesde = undefined;
    ws.data.presa = m.chave;
    transmitir(sala);
  }
  for (const c of conexoes.get(sala)!) {
    if ((c.data.ehTela && c !== ws) || sala.canta(c.data.id)) enviar(c, { t: "tempo", ...tempo });
  }
}

/** Caminho reserva da voz: repassa os pacotes às telas que não têm ligação direta. */
function repassarVoz(ws: Ws, pacote: Uint8Array) {
  const { sala, reserva } = ws.data;
  if (!sala || !micsDe(sala).has(ws) || !reserva?.length || pacote.byteLength > 2048) return;
  // Vai com o endereço de quem canta, para a tela separar as vozes de um dueto.
  const marcado = Buffer.concat([Buffer.from(ws.data.cid), pacote]);
  for (const c of telasDe(sala)) {
    // Voz velha não serve: se a rede da tela engasgou, descarta em vez de acumular atraso.
    if (reserva.includes(c.data.cid) && c.getBufferedAmount() < 4_000) c.sendBinary(marcado);
  }
}

const cabecalhos = {
  "Referrer-Policy": "strict-origin-when-cross-origin", // o player do YouTube exige o referrer
  "X-Content-Type-Options": "nosniff",
  "Permissions-Policy": "microphone=(self), camera=(), geolocation=()",
  "Content-Security-Policy": [
    "default-src 'self'", "script-src 'self' https://www.youtube.com https://s.ytimg.com", "frame-src https://www.youtube.com https://www.youtube-nocookie.com",
    "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' data: blob: https://i.ytimg.com",
    "connect-src 'self' ws: wss:", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'", "object-src 'none'",
  ].join("; "),
  "Cache-Control": "no-cache, no-transform", // o proxy não pode mexer nas páginas
};
const compactados = new Map<string, { em: number; corpo: Uint8Array<ArrayBuffer> }>();
async function arquivo(nome: string, req: Request) {
  const f = Bun.file(join(PUBLICO, nome));
  if (!req.headers.get("accept-encoding")?.includes("gzip")) return new Response(f, { headers: { ...cabecalhos, Vary: "Accept-Encoding" } });
  let c = compactados.get(nome);
  if (c?.em !== f.lastModified) compactados.set(nome, (c = { em: f.lastModified, corpo: Bun.gzipSync(await f.bytes()) }));
  return new Response(c!.corpo, { headers: { ...cabecalhos, Vary: "Accept-Encoding", "Content-Encoding": "gzip", "Content-Type": f.type } });
}
const ESTATICOS = new Set(["base.js", "estilo.css", "comum.js", "inicio.js", "tv.js", "celular.js", "cartaz.js", "ideias.js", "palco.js", "mic.js", "captura.js", "voz.js", "microfone.svg"]);

/** Um endereço por versão: os arquivos de uma página são sempre da mesma leva, mesmo com o navegador ou o proxy guardando cópias. */
let leva = { chave: "", versao: "" };
function versaoAtual() {
  const chave = [...ESTATICOS].map((n) => Bun.file(join(PUBLICO, n)).lastModified).join();
  if (chave !== leva.chave) {
    const h = new Bun.CryptoHasher("sha256");
    for (const n of ESTATICOS) h.update(readFileSync(join(PUBLICO, n)));
    leva = { chave, versao: h.digest("hex").slice(0, 10) };
  }
  return leva.versao;
}
async function pagina(nome: string) {
  const html = (await Bun.file(join(PUBLICO, nome)).text()).replace(/(src|href)="\/([\w.]+)"/g, (tudo, a, n) => (ESTATICOS.has(n) ? `${a}="/v/${versaoAtual()}/${n}"` : tudo));
  return new Response(html, { headers: { ...cabecalhos, "Content-Type": "text/html; charset=utf-8" } });
}

retomarSalas();
limparFotos();
const servidor = Bun.serve<Dados>({
  port: PORTA,
  async fetch(req, srv) {
    const { pathname, searchParams } = new URL(req.url);
    if (pathname === "/ws") {
      const ip = ipDe(req, srv.requestIP(req)?.address);
      if ((porIp.get(ip) ?? 0) >= CONEXOES_POR_IP) return new Response("Conexões demais", { status: 429 });
      const ok = srv.upgrade(req, { data: { cid: crypto.randomUUID().slice(0, 12), ip, creditos: { n: 400, em: Date.now() }, ultimaBusca: 0, ultimaReacao: 0 } });
      return ok ? undefined : new Response("Esperava um WebSocket", { status: 400 });
    }
    if (pathname === "/api/salas" && req.method === "POST") {
      if (!podeIp("sala", ipDe(req, srv.requestIP(req)?.address))) return Response.json({ erro: "Você abriu salas demais. Espere alguns minutos." }, { status: 429 });
      const sala = novaSala();
      if (!sala) return Response.json({ erro: "Muitas salas abertas agora." }, { status: 503 });
      return Response.json({ codigo: sala.codigo, token: sala.tokenTv });
    }
    const qr = pathname.match(/^\/api\/qr\/([A-Z0-9]{5})$/);
    if (qr) {
      const tela = searchParams.get("t") ?? "";
      const link = `${enderecoPublico(req)}/s/${qr[1]}${/^(tv|c-\w{4,12})$/.test(tela) ? `?t=${tela}` : ""}`;
      const svg = await QRCode.toString(link, { type: "svg", margin: 2, color: { dark: "#1f0710", light: "#ffe9e1" } });
      return Response.json({ link, svg });
    }
    if (pathname === "/api/erro" && req.method === "POST") {
      if (Number(req.headers.get("content-length") ?? 9999) < 2000 && podeIp("erro", ipDe(req, srv.requestIP(req)?.address))) {
        console.log("erro na página", JSON.stringify((await req.text()).slice(0, 500)), JSON.stringify((req.headers.get("user-agent") ?? "").slice(0, 160)));
      }
      return new Response(null, { status: 204 });
    }
    const foto = pathname.match(/^\/foto\/([A-Z0-9]{5})(?:\/([0-9a-f]{8}))?$/);
    if (foto) {
      const sala = salas.get(foto[1]!), id = foto[2];
      if (!id) return req.method === "PUT" || req.method === "DELETE" ? receberFoto(req, sala) : new Response(null, { status: 405 });
      if (!sala?.pessoas.get(id)?.foto) return new Response(null, { status: 404 });
      return new Response(Bun.file(arquivoDaFoto(sala.codigo, id)), { headers: { ...cabecalhos, "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=21600" } });
    }
    if (pathname === "/saude") return Response.json({ ok: true, salas: salas.size });
    if (pathname === "/") return pagina("index.html");
    if (pathname === "/tv") return pagina("tv.html");
    if (/^\/s\/[A-Za-z0-9]{5}$/.test(pathname)) {
      console.log("abriu no celular", JSON.stringify((req.headers.get("user-agent") ?? "").slice(0, 160)));
      return pagina("celular.html");
    }
    if (/^\/fontes\/[a-z]+-\d{3}\.woff2$/.test(pathname)) {
      const f = Bun.file(join(PUBLICO, pathname));
      if (await f.exists()) return new Response(f, { headers: { ...cabecalhos, "Cache-Control": "public, max-age=31536000, immutable" } });
    }
    const versionado = pathname.match(/^\/v\/([0-9a-f]{10})\/([\w.]+)$/);
    if (versionado && ESTATICOS.has(versionado[2]!)) {
      const r = await arquivo(versionado[2]!, req);
      r.headers.set("Cache-Control", versionado[1] === versaoAtual() ? "public, max-age=31536000, immutable, no-transform" : "no-store");
      return r;
    }
    if (ESTATICOS.has(pathname.slice(1))) return arquivo(pathname.slice(1), req);
    return new Response("Página não encontrada", { status: 404 });
  },
  websocket: {
    maxPayloadLength: 16_384,
    open(ws) { porIp.set(ws.data.ip, (porIp.get(ws.data.ip) ?? 0) + 1); },
    async message(ws, bruto) {
      if (!gastar(ws.data.creditos, 400, 120)) return; // voz gasta 50 por segundo
      if (typeof bruto !== "string") return repassarVoz(ws, bruto);
      try {
        const m = JSON.parse(String(bruto));
        if (m && typeof m === "object") await tratar(ws, m);
      } catch (e) {
        if (e instanceof ErroSala) { console.log("recusado:", e.message); enviar(ws, { t: "erro", msg: e.message }); }
        else if (!(e instanceof SyntaxError)) console.error(e);
      }
    },
    close(ws) {
      const { sala, id, ip } = ws.data;
      const n = (porIp.get(ip) ?? 1) - 1;
      if (n > 0) porIp.set(ip, n); else porIp.delete(ip);
      if (!sala) return;
      conexoes.get(sala)?.delete(ws);
      micsDe(sala).delete(ws);
      if (!id) return transmitir(sala);
      transmitir(sala);
      setTimeout(() => sala.sair(id), GRACA); // quem só recarregou volta antes disso, sem perder luz, voto nem lugar
      if (sala.anfitriao === id) setTimeout(() => sala.trocarAnfitriaoAusente(), 60_000);
    },
  },
});

setInterval(() => {
  for (const [k, c] of freios) if (Date.now() - c.em > 600_000) freios.delete(k);
  for (const [codigo, sala] of salas) {
    // Sala em que ninguém entrou some logo; uma festa parada espera seis horas.
    if (conexoes.get(sala)!.size || Date.now() - sala.ultimoUso < (sala.pessoas.size ? SEIS_HORAS : SEIS_HORAS / 12)) continue;
    sala.encerrar();
    salas.delete(codigo);
    conexoes.delete(sala);
    tempos.delete(sala);
    volumes.delete(sala);
    mics.delete(sala);
    agendarGravacao();
  }
  limparFotos();
}, 600_000);

console.log(`Oktavo no ar em http://localhost:${servidor.port}`);
