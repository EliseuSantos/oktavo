import { afterAll, beforeAll, expect, test } from "bun:test";

const PORTA = 4399;
const base = `localhost:${PORTA}`;
let proc: ReturnType<typeof Bun.spawn>;

beforeAll(async () => {
  proc = Bun.spawn([process.execPath, "src/server.ts"], { env: { ...process.env, PORT: String(PORTA), PUBLIC_URL: "", GRACA_MS: "300", DADOS: "/private/tmp/claude-501/s/455350813571/scratchpad/dados-teste" }, stdout: "ignore" });
  for (let i = 0; i < 50; i++) {
    if (await fetch(`http://${base}/`).then((r) => r.ok, () => false)) return;
    await Bun.sleep(50);
  }
  throw new Error("o servidor não subiu");
});
afterAll(() => proc.kill());

async function ligar(apresentacao: object) {
  const ws = new WebSocket(`ws://${base}/ws`);
  const msgs: any[] = [];
  ws.onmessage = (e) => msgs.push(JSON.parse(String(e.data)));
  await new Promise((ok) => (ws.onopen = ok));
  const enviar = (m: object) => ws.send(JSON.stringify(m));
  enviar(apresentacao);
  const achar = async (f: (m: any) => boolean) => {
    for (let i = 0; i < 100; i++) {
      const m = msgs.findLast(f);
      if (m) return m;
      await Bun.sleep(20);
    }
    throw new Error("mensagem não chegou");
  };
  return { ws, msgs, enviar, achar };
}

test("duas casas: tela de quem canta manda no tempo e a voz só vai para telas", async () => {
  const { codigo, token } = (await (await fetch(`http://${base}/api/salas`, { method: "POST" })).json()) as any;
  const tv = await ligar({ t: "tv", codigo, token });
  const casa2 = await ligar({ t: "palco", codigo, tela: "c-casa2" });
  const ana = await ligar({ t: "entrar", codigo, token: "a".repeat(20), nome: "Ana", tela: "tv" });
  const bia = await ligar({ t: "entrar", codigo, token: "b".repeat(20), nome: "Bia", tela: "c-casa2" });
  const longe = await ligar({ t: "entrar", codigo, token: "c".repeat(20), nome: "Caio" });
  await longe.achar((m) => m.t === "estado");

  bia.enviar({ t: "adicionar", link: "aqz-KE-bpKQ" });
  await casa2.achar((m) => m.t === "estado" && m.mestre && m.atual?.nome === "Bia");
  bia.enviar({ t: "comecar" });
  bia.enviar({ t: "mic", ligado: true });
  const e = await bia.achar((m) => m.ouvintes?.length === 3);
  expect(e.ouvintes.filter((o: any) => o.minha)).toHaveLength(1);
  const cidMic = e.mics[0];

  // quem não está cantando não abre microfone, nem manda sinal
  ana.enviar({ t: "mic", ligado: true });
  await ana.achar((m) => m.t === "erro");
  ana.enviar({ t: "sinal", para: cidMic, dados: "intruso" });
  for (const o of e.ouvintes) bia.enviar({ t: "sinal", para: o.cid, dados: "oferta" });
  for (const c of [tv, casa2, longe]) expect((await c.achar((m) => m.t === "sinal")).de).toBe(cidMic);
  tv.enviar({ t: "sinal", para: cidMic, dados: "resposta" });
  expect((await bia.achar((m) => m.t === "sinal")).dados).toBe("resposta");
  expect(bia.msgs.some((m) => m.dados === "intruso")).toBe(false);

  // caminho reserva: só chega às telas listadas, e só vindo do microfone aberto
  const sons = { tv: 0, casa2: 0 };
  for (const [nome, c] of [["tv", tv], ["casa2", casa2]] as const) {
    const antes = c.ws.onmessage!;
    c.ws.binaryType = "arraybuffer";
    c.ws.onmessage = (ev) => (typeof ev.data === "string" ? antes.call(c.ws, ev) : void sons[nome]++);
  }
  const cidTv = (await tv.achar((m) => m.t === "sinal")) && e.ouvintes[0].cid;
  bia.enviar({ t: "reserva", para: [cidTv] });
  bia.ws.send(new Uint8Array(968));
  ana.ws.send(new Uint8Array(968));
  await Bun.sleep(150);
  expect(sons).toEqual({ tv: 1, casa2: 0 });

  // quem canta regula o volume de todas as telas; a plateia não
  bia.enviar({ t: "volume", voz: 90, musica: 500 });
  await tv.achar((m) => m.t === "estado" && m.volumes.voz === 90 && m.volumes.musica === 100);
  longe.enviar({ t: "volume", voz: 0 });
  expect((await longe.achar((m) => m.t === "erro")).msg).toContain("volume");

  // só a tela mestre marca o tempo e encerra a música
  const chave = e.atual.chave;
  tv.enviar({ t: "tempo", chave, pos: 99, dur: 100, em: Date.now(), tocando: true });
  tv.enviar({ t: "terminou", chave });
  casa2.enviar({ t: "tempo", chave, pos: 7, dur: 100, em: Date.now(), tocando: true });
  expect((await tv.achar((m) => m.t === "tempo")).pos).toBe(7);

  // a casa de quem canta caiu: a TV principal assume
  casa2.ws.close();
  await tv.achar((m) => m.t === "estado" && m.mestre && m.fase === "cantando" && m.tempo?.pos === 7);
  // o celular caiu: o microfone fecha
  bia.ws.close();
  await tv.achar((m) => m.t === "estado" && m.fase === "cantando" && m.mics.length === 0 && m.pessoas.some((p: any) => p.nome === "Bia" && !p.presente));
}, 20_000);

test("dueto: dois microfones, um por pessoa da dupla, e as vozes chegam separadas", async () => {
  const { codigo, token } = (await (await fetch(`http://${base}/api/salas`, { method: "POST" })).json()) as any;
  const tv = await ligar({ t: "tv", codigo, token });
  const ana = await ligar({ t: "entrar", codigo, token: "d".repeat(20), nome: "Ana", tela: "tv" });
  const bia = await ligar({ t: "entrar", codigo, token: "e".repeat(20), nome: "Bia", tela: "tv" });
  const caio = await ligar({ t: "entrar", codigo, token: "f".repeat(20), nome: "Caio", tela: "tv" });
  ana.enviar({ t: "adicionar", link: "aqz-KE-bpKQ" });
  const { atual, pessoas } = await ana.achar((m) => m.atual && m.pessoas.length === 3);
  ana.enviar({ t: "convidar", chave: atual.chave, id: pessoas.find((p: any) => p.nome === "Bia").id });
  await bia.achar((m) => m.atual?.convite === m.eu);
  bia.enviar({ t: "mic", ligado: true }); // antes de aceitar, não abre
  await bia.achar((m) => m.t === "erro");
  bia.enviar({ t: "responder", chave: atual.chave, sim: true });
  await tv.achar((m) => m.atual?.nome === "Ana e Bia");
  for (const c of [ana, bia, caio]) c.enviar({ t: "mic", ligado: true });
  await caio.achar((m) => m.t === "erro");
  const { mics } = await tv.achar((m) => m.mics?.length === 2);
  const donos: string[] = [];
  const antes = tv.ws.onmessage!;
  tv.ws.binaryType = "arraybuffer";
  tv.ws.onmessage = (ev) => (typeof ev.data === "string" ? antes.call(tv.ws, ev) : void donos.push(new TextDecoder().decode(new Uint8Array(ev.data as any, 0, 12))));
  const cidTv = (await ana.achar((m) => m.ouvintes?.length === 1)).ouvintes[0].cid;
  for (const c of [ana, bia]) { c.enviar({ t: "reserva", para: [cidTv] }); c.ws.send(new Uint8Array(488)); }
  await Bun.sleep(150);
  expect(donos.toSorted()).toEqual(mics.toSorted());
  bia.enviar({ t: "responder", chave: atual.chave, sim: false }); // desiste: o microfone dela fecha
  await tv.achar((m) => m.mics?.length === 1 && m.atual.nome === "Ana");
}, 20_000);

test("limites: salas demais e códigos chutados são barrados, com cabeçalhos de segurança", async () => {
  const pagina = await fetch(`http://${base}/`);
  expect(pagina.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  expect(await (await fetch(`http://${base}/saude`)).json()).toMatchObject({ ok: true });
  const ws = new WebSocket(`ws://${base}/ws`);
  await new Promise((ok) => (ws.onopen = ok));
  const fechou = new Promise((ok) => (ws.onclose = ok));
  for (let i = 0; i < 25; i++) ws.send(JSON.stringify({ t: "palco", codigo: "ZZZZZ", tela: "c-abcd" }));
  await fechou;
  const estados: number[] = [];
  for (let i = 0; i < 25; i++) estados.push((await fetch(`http://${base}/api/salas`, { method: "POST" })).status);
  expect(estados).toContain(429);
}, 10_000);
