import { $, REACOES, SELOS, conectar, corDo, el, festa, fita, icone, manterAcesa, medidor, nota, pintar, porSelos, selo, voar, aoTocar, sessaoDeSom } from "./comum.js";
import { TEMAS } from "./ideias.js";
import { criarMic } from "./mic.js";
import { criarPalco } from "./palco.js";

const codigo = location.pathname.split("/")[2].toUpperCase();
$("sala").textContent = codigo;

// randomUUID só existe em HTTPS; na rede local o endereço é http.
const novoToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
let token = localStorage.getItem("oktavo.token");
if (!token) localStorage.setItem("oktavo.token", (token = novoToken()));

let canal, e, sumico, oi, mexeuEm = 0, fimEm = 0, vezAnterior = false;
// "tv" ou "c-…": está diante daquela tela. null: vê a festa neste aparelho.
let tela = new URLSearchParams(location.search).get("t");
let palco = null, montando = false;
const mic = criarMic({ enviar: (m) => canal.enviar(m), enviarSom: (p) => canal.enviarSom(p), agora: () => canal.agora(), aoMudar: () => e && desenhar() });
const calor = medidor();
let meuSelo = Number(localStorage.getItem("oktavo.selo") ?? Math.floor(Math.random() * SELOS.length));
if (!SELOS[meuSelo]) meuSelo = 0;

function aviso(texto, ms = 3500) {
  $("aviso").textContent = texto;
  $("aviso").hidden = false;
  clearTimeout(sumico);
  sumico = setTimeout(() => ($("aviso").hidden = true), ms);
}
/** O navegador só aceita vibrar depois de um toque na página. */
function vibrar(ritmo) { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ritmo); }
/** Só troca o texto quando muda, para o leitor de tela não repetir. */
function dizer(texto) { if ($("situacaoMic").textContent !== texto) $("situacaoMic").textContent = texto; }
const enviar = (m) => canal.enviar(m) || (aviso("Sem conexão. Tentando voltar…"), false);

async function ajustarTela() {
  $("tela").hidden = tela !== null;
  if (tela !== null) { palco?.destruir(); palco = null; return; }
  if (palco || montando) return;
  montando = true;
  try {
    palco = await criarPalco($("video"), {
      enviar: (m) => canal?.enviar(m),
      agora: () => canal?.agora() ?? Date.now(),
      certo: () => canal?.certo() ?? false,
      aoTravar: (sim) => ($("travou").hidden = !sim),
      aoEsperar: (sim) => { if ($("espere").hidden === sim) $("espere").hidden = !sim; },
    });
    if (oi) palco.receber(oi);
    if (e) palco.receber(e);
  } catch { aviso("O vídeo não carregou. Confira a internet e recarregue."); }
  montando = false;
  if (tela !== null) ajustarTela();
}

/** Guarda a festa e o lugar da pessoa, para ela voltar direto ao recarregar ou reabrir. */
function lembrarFesta() {
  sessionStorage.setItem("oktavo.sala", codigo);
  festa.guardar("festa", { codigo, tela });
}

function entrar(nome) {
  ajustarTela();
  localStorage.setItem("oktavo.nome", nome);
  localStorage.setItem("oktavo.selo", meuSelo);
  lembrarFoto();
  manterAcesa();
  canal?.parar();
  canal = conectar(() => ({ t: "entrar", codigo, token, nome, tela, selo: meuSelo }), receber);
}

function receber(m) {
  palco?.receber(m);
  if (m.t === "caiu") $("caiu").hidden = false;
  else if (m.t === "oi") { $("caiu").hidden = true; oi = m; mic.reconectou(m.ice); }
  else if (m.t === "ouvindo") mic.ouvindo(m);
  else if (m.t === "sinal") mic.sinal(m).catch((erro) => console.warn("microfone:", erro));
  else if (m.t === "estado") {
    const voltou = !e;
    e = m;
    fimEm = Date.now() + m.restaMs;
    lembrar();
    if (voltou) {
      mandarFoto();
      lembrarFesta();
      // Recarregou cantando: o microfone que estava aberto volta sozinho.
      if (sessionStorage.getItem("oktavo.mic") === String(m.atual?.chave) && canto(m.atual) && m.fase !== "votacao" && !mic.ligado()) ligarMic();
    }
    if (mic.noAr() && !canto(e.atual)) mic.desligar();
    else if (mic.ligado() && canto(e.atual)) mic.publicar();
    if (e.ouvintes) mic.ouvintes(e.ouvintes.filter((o) => !o.minha || $("vozNaTv").checked));
    desenhar();
    if (voltou) requestAnimationFrame(() => scrollTo(0, 0)); // o teclado do iPhone deixa a página rolada
  }
  else if (m.t === "reacao") { calor.esquentar(); if (tela === null) voar($("tela"), m); }
  else if (m.t === "tempo") {
    const falta = Math.max(0, Math.round(m.dur - m.pos));
    $("tempo").value = m.dur ? m.pos / m.dur : 0;
    $("falta").textContent = `Faltam ${Math.floor(falta / 60)}:${String(falta % 60).padStart(2, "0")}`;
  }
  else if (m.t === "erro") {
    aviso(m.msg);
    liberar();
    if (!e) { canal.parar(); $("caiu").hidden = true; $("porta").hidden = false; } // não deixaram entrar
  }
  else if (m.t === "adicionada") { aviso("Tá na fila!"); $("q").value = ""; rotularBusca(); $("noYoutube").hidden = true; $("resultados").replaceChildren(); liberar(); irPara("Palco"); }
  else if (m.t === "resultados") { mostrarResultados(m.lista); liberar(); }
  else if (m.t === "semSala" || m.t === "fora") {
    canal.parar();
    mic.desligar();
    palco?.destruir();
    palco = null;
    document.body.classList.remove("no-palco");
    $("lanterna").hidden = true;
    $("caiu").hidden = true;
    sessionStorage.removeItem("oktavo.sala");
    festa.largar("festa");
    e = null;
    if (m.t === "fora") {
      $("sumiuTitulo").textContent = saindo ? "Até a próxima" : "Você foi retirado da festa";
      $("sumiuTexto").textContent = saindo ? "Para voltar, leia o QR da TV." : "Fale com quem comanda a festa.";
    }
    $("dentro").hidden = $("base").hidden = $("porta").hidden = true;
    $("sumiu").hidden = false;
  }
}

/** Canta a música: quem pediu ou o par do dueto. */
const canto = (m) => Boolean(m && e && (m.dono === e.eu || m.par === e.eu));
const nomeDe = (id) => e.pessoas.find((p) => p.id === id)?.nome ?? "";
/** "Você", "Você e Bia" ou o nome de quem canta. */
const quemCanta = (m) => (!canto(m) ? m.nome : m.par ? `Você e ${nomeDe(m.par === e.eu ? m.dono : m.par)}` : "Você");
let saindo = false, abrindo = false; // abrindo: o navegador está pedindo permissão do microfone
const ocupados = new Set();
function ocupar(b) { b.disabled = true; ocupados.add(b); setTimeout(liberar, 10_000); }
function liberar() { for (const b of ocupados) b.disabled = false; ocupados.clear(); }

function desenhar() {
  $("porta").hidden = true;
  $("dentro").hidden = $("base").hidden = false;
  const { fase, atual } = e;
  document.body.dataset.fase = fase; // move a cortina
  const souEu = canto(atual);
  const pedi = atual?.dono === e.eu;
  const mando = e.anfitriao === e.eu;
  const noPalco = souEu && fase === "cantando";
  if (noPalco && !document.body.classList.contains("no-palco")) { calor.zerar(); $("tempo").value = 0; $("falta").textContent = ""; scrollTo(0, 0); }
  document.body.classList.toggle("no-palco", noPalco);
  $("aovivo").hidden = !noPalco;
  $("reacoes").hidden = $("acender").hidden = souEu || fase !== "cantando";
  apagarOuAcender();
  porSelos($("selosCena"), atual?.selos ?? []);
  $("micCena").hidden = Boolean(atual);
  desenharCartaz();
  if (souEu && !vezAnterior) {
    irPara("Palco");
    vibrar([200, 100, 200]);
  }
  vezAnterior = souEu;
  document.title = souEu ? "É a sua vez! · Oktavo" : "Oktavo · celular";
  desenharMinhaVez();

  $("rotulo").textContent = {
    espera: "Palco livre",
    chamada: souEu ? "É a sua vez" : "Já vai cantar",
    cantando: e.pausado ? "Em pausa" : "Cantando agora",
    votacao: souEu ? "A plateia está votando" : e.meuVoto ? "Nota enviada" : "Que nota merece?",
  }[fase];
  $("cantor").textContent = atual ? quemCanta(atual) : e.historico.length ? "Quem canta?" : "Quem começa?";
  $("musica").textContent = atual?.titulo ?? "O palco está esperando por você.";
  $("irMusicas").hidden = Boolean(atual);
  const falta = souEu && !mic.ligado() && Boolean(navigator.mediaDevices); // chegou a vez e o microfone está fechado
  $("comecar").hidden = fase !== "chamada" || !(souEu || mando);
  $("comecar").textContent = abrindo ? "Abrindo microfone…" : falta ? "Ligar microfone e começar" : "Começar agora";
  $("semMic").hidden = $("comecar").hidden || !falta;
  $("mic").hidden = fase === "chamada" && falta;
  $("mic").textContent = abrindo ? "Abrindo microfone…" : mic.ligado() ? "Desligar microfone" : souEu ? "Ligar microfone" : "Testar microfone";
  $("mic").classList.toggle("forte", souEu && !mic.ligado());
  $("mic").disabled = abrindo || !navigator.mediaDevices;
  $("comecar").disabled = abrindo;
  $("mesa").hidden = fase !== "cantando" || !(souEu || mando);
  if (Date.now() - mexeuEm > 800) { $("volVoz").value = e.volumes.voz; $("volMusica").value = e.volumes.musica; encher(); }
  $("ondas").hidden = !mic.ligado();
  $("ondas").style.setProperty("--gel", corDo(meuSelo));
  dizer(mic.situacao());
  $("linhaTv").hidden = tela === null || !souEu;
  $("dicaMic").hidden = Boolean(navigator.mediaDevices) && !mic.ligado() && !(souEu && tela === null);
  $("dicaMic").textContent = !navigator.mediaDevices ? "O microfone só abre em endereço https."
    : tela === null ? "Use fone de ouvido, para a música não vazar na sua voz."
    : "Se a TV apitar, afaste o celular dela.";
  $("trocar").textContent = tela === null ? "Estou na frente da TV" : "Ver neste aparelho";
  $("votar").hidden = fase !== "votacao" || souEu;
  for (const b of $("notas").children) b.ariaPressed = String(Number(b.textContent) === e.meuVoto);
  $("comandos").hidden = !atual || !(mando || pedi);
  $("chamarPar").hidden = fase !== "chamada" || !pedi || e.pessoas.filter((p) => p.presente).length < 2;
  if (atual) $("chamarPar").textContent = rotuloPar(atual);
  desenharConvite();
  $("pausar").hidden = !mando || fase !== "cantando";
  $("pausar").textContent = e.pausado ? "Continuar" : "Pausar";
  $("pausar").dataset.i = e.pausado ? "toca" : "pausa";

  $("videoTeste").hidden = Boolean(atual);
  $("conta").hidden = !e.fila.length;
  $("conta").textContent = e.fila.length;

  desenharResumo();
  const daVez = e.fila.find((m) => m.dono === e.eu)?.chave;
  pintar("fila", [e.fila, mando, e.eu, e.pessoas.map((p) => [p.nome, p.rosto, p.presente])], () => (e.fila.length ? e.fila.map((m) => {
    const meu = m.dono === e.eu;
    const par = meu && e.pessoas.some((p) => p.presente && p.id !== e.eu) && el("button", {
      textContent: rotuloPar(m), ariaLabel: `${rotuloPar(m)}: ${m.titulo}`, onclick: () => escolherPar(m),
    });
    const largar = m.par === e.eu && el("button", {
      textContent: "Sair do dueto", ariaLabel: `Sair do dueto: ${m.titulo}`, onclick: () => enviar({ t: "responder", chave: m.chave, sim: false }),
    });
    const subir = meu && m.chave !== daVez && el("button", {
      textContent: "Cantar antes", ariaLabel: `Cantar ${m.titulo} antes`, onclick: () => enviar({ t: "antecipar", chave: m.chave }),
    });
    const tirar = (meu || mando) && el("button", {
      textContent: "Tirar", ariaLabel: `Tirar ${m.titulo}`, onclick: () => enviar({ t: "remover", chave: m.chave }),
    });
    const acoes = [par, largar, subir, tirar].filter(Boolean);
    return el("li", { className: "pedido", id: `m-${m.chave}` }, el("span", { className: "selos" }, ...m.selos.map(selo)), el("div", {},
      el("p", { className: "duas", textContent: m.titulo }),
      el("p", { className: canto(m) ? "meu" : "suave", textContent: quemCanta(m) })), acoes.length ? el("div", { className: "acoes" }, ...acoes) : null);
  }) : [el("li", { className: "suave", textContent: "Ninguém na fila. A próxima pode ser sua." })]));

  $("encerrar").hidden = !mando || (e.fim && !atual);
  const gente = e.pessoas.filter((p) => p.presente || p.cantou);
  pintar("pessoas", [gente, e.anfitriao, e.eu], () => gente.map((p) =>
    el("li", { id: `p-${p.id}` }, selo(p.rosto), el("div", {},
      el("p", { textContent: p.nome + (p.id === e.eu ? " (você)" : "") }),
      p.id === e.anfitriao ? el("p", { className: "suave", textContent: "Comanda a festa" }) : p.presente ? null : el("p", { className: "suave", textContent: "Saiu por enquanto" })),
      p.media === null ? null : el("b", { textContent: `Média ${nota(p.media)}` }),
      mando && p.id !== e.eu ? el("button", { textContent: "Opções", ariaLabel: `Opções para ${p.nome}`, onclick: () => opcoes(p) }) : null)));
  const vistas = new Set(minhas.map((v) => v.id));
  const cantadas = e.historico.toReversed().filter((v) => v.id !== TESTE && !vistas.has(v.id) && vistas.add(v.id)).slice(0, 10);
  $("blocoCantadas").hidden = !cantadas.length;
  pintar("cantadas", cantadas, () => cantadas.map(itemVideo));
  marcarPedidas();
}

function itemVideo(v) {
  const b = el("button", { textContent: "Cantar", ariaLabel: `Cantar ${v.titulo}` });
  b.dataset.video = v.id;
  b.onclick = () => { if (enviar({ t: "adicionar", link: v.id })) ocupar(b); };
  return el("li", {}, el("img", { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: "", loading: "lazy" }),
    el("div", {}, el("p", { className: "duas", textContent: v.titulo }), el("p", { className: "corta suave", textContent: v.canal })), b);
}

/** O que a pessoa já pediu aparece como pedido, em vez de falhar no toque. */
function marcarPedidas() {
  const pedidas = new Set((e?.fila ?? []).filter((m) => m.dono === e.eu).map((m) => m.id));
  for (const b of document.querySelectorAll("[data-video]")) {
    const ja = pedidas.has(b.dataset.video);
    if (!ocupados.has(b)) b.disabled = ja;
    b.textContent = ja ? "Na fila" : "Cantar";
  }
}

function desenharResumo() {
  $("resumo").hidden = !e.fim;
  $("palco").hidden = e.fim && !e.atual;
  if (!e.fim) return;
  $("resumoTexto").textContent = e.cantadas === 0 ? "Ninguém cantou desta vez."
    : e.cantadas === 1 ? "1 música cantada." : `${e.cantadas} músicas cantadas.`;
  $("mandarResumo").hidden = !e.cantadas;
  pintar("resumoLista", e.historico, () => e.historico.map((h) => el("li", {},
    el("div", {}, el("p", { className: "corta", textContent: h.titulo }), el("p", { className: "suave", textContent: h.nome })),
    h.nota === null ? null : el("b", { textContent: nota(h.nota) }))));
}

/** Abre um diálogo e devolve o valor do botão escolhido; Esc e "Voltar" devolvem vazio. */
function perguntar(d) {
  d.returnValue = "";
  d.showModal();
  return new Promise((ok) => d.addEventListener("close", () => ok(d.returnValue), { once: true }));
}
async function certeza(titulo, texto, sim) {
  $("dCertezaTitulo").textContent = titulo;
  $("dCertezaTexto").textContent = texto;
  $("dCertezaSim").textContent = sim;
  return (await perguntar($("dCerteza"))) === "ok";
}
const rotuloPar = (m) => (m.par ? `Desfazer dueto com ${nomeDe(m.par)}` : m.convite ? `Esperando ${nomeDe(m.convite)}…` : "Chamar para dueto");
async function escolherPar(m) {
  if (m.par || m.convite) {
    const nome = nomeDe(m.par ?? m.convite);
    if (await certeza(m.par ? `Cantar sem ${nome}?` : `Cancelar o convite para ${nome}?`, "Você continua na fila com esta música.", m.par ? "Cantar sem par" : "Cancelar convite")) enviar({ t: "convidar", chave: m.chave, id: null });
    return;
  }
  $("dParLista").replaceChildren(...e.pessoas.filter((p) => p.presente && p.id !== e.eu).map((p) => el("button", { value: p.id, textContent: p.nome })));
  const id = await perguntar($("dPar"));
  if (id && enviar({ t: "convidar", chave: m.chave, id })) aviso(`Convite enviado para ${nomeDe(id)}.`);
}

let conviteVisto = 0;
function desenharConvite() {
  const m = [e.atual, ...e.fila].find((x) => x?.convite === e.eu);
  $("convite").hidden = !m;
  if (!m) { conviteVisto = 0; return; }
  if (conviteVisto === m.chave) return;
  conviteVisto = m.chave;
  $("conviteTexto").textContent = `${nomeDe(m.dono)} chamou você para um dueto: ${m.titulo}`;
  for (const [id, sim] of [["conviteSim", true], ["conviteNao", false]]) $(id).onclick = () => enviar({ t: "responder", chave: m.chave, sim });
  vibrar(200);
}
async function opcoes(p) {
  $("dPessoaTitulo").textContent = p.nome;
  const acao = await perguntar($("dPessoa"));
  if (acao === "passarComando" && enviar({ t: acao, id: p.id })) aviso(`${p.nome} comanda a festa agora.`);
  if (acao === "tirar" && (await certeza(`Tirar ${p.nome} da festa?`, "As músicas dessa pessoa saem da fila e ela não consegue voltar.", "Tirar"))) enviar({ t: acao, id: p.id });
}

function irPara(aba) {
  const abas = [...document.querySelectorAll("[data-aba]")];
  const de = abas.findIndex((b) => b.ariaCurrent), para = abas.findIndex((b) => b.dataset.aba === aba);
  document.body.style.setProperty("--lado", Math.sign(para - Math.max(0, de))); // a seção entra pelo lado em que está
  for (const b of abas) {
    const ativa = b.dataset.aba === aba;
    if (ativa) b.parentElement.style.setProperty("--aba", abas.indexOf(b));
    b.ariaCurrent = ativa ? "page" : null;
    $(`aba${b.dataset.aba}`).classList.toggle("ativa", ativa);
  }
  sessionStorage.setItem("oktavo.aba", aba);
  scrollTo(0, 0);
}

/** Pinta a parte cheia das barras de volume. */
function encher() { for (const id of ["volVoz", "volMusica"]) $(id).style.setProperty("--v", `${$(id).value}%`); }

function desenharMinhaVez() {
  const i = e.fila.findIndex(canto);
  const antes = i + (e.atual ? 1 : 0);
  $("minhaVez").hidden = i < 0 || canto(e.atual);
  if (i < 0) return;
  $("minhaVez").textContent = antes <= 1 ? `Você canta depois desta: ${e.fila[i].titulo}` : `Faltam ${antes} músicas para a sua vez: ${e.fila[i].titulo}`;
}

/** Depois de cantar, a pessoa ganha um cartaz com o nome, a música e a nota. */
let cartazDe = "";
async function desenharCartaz() {
  const h = e.historico.findLast((x) => x.quem?.includes(e.eu) && x.nota !== null);
  $("cartaz").hidden = !h || canto(e.atual);
  $("cartaz").classList.toggle("recente", h === e.historico.at(-1)); // acabou de cantar: vem antes do palco
  const chave = JSON.stringify(h ?? null);
  if (!h || cartazDe === chave) return;
  cartazDe = chave;
  $("cartazTexto").textContent = `${h.titulo}, nota ${nota(h.nota)}`;
  try { await (await import("./cartaz.js")).cartazPalco($("cartazTela"), h); }
  catch (erro) { cartazDe = ""; $("cartaz").hidden = true; console.warn("cartaz:", erro); }
}
async function mandarCartaz(tela, nome) {
  const imagem = await new Promise((ok) => tela.toBlob(ok, "image/png"));
  const files = [new File([imagem], `oktavo-${nome}.png`, { type: "image/png" })];
  try {
    if (navigator.canShare?.({ files })) return await navigator.share({ files });
    const url = URL.createObjectURL(imagem);
    el("a", { href: url, download: files[0].name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    aviso("Cartaz salvo neste aparelho.");
  } catch (erro) { if (erro.name !== "AbortError") aviso("Não consegui compartilhar o cartaz."); }
}

/** A tela do celular vira uma luz para quem canta. Quem manda é o estado da festa. */
function apagarOuAcender() {
  const acesa = e.fase === "cantando" && e.luzes.includes(e.eu);
  if (acesa === !$("lanterna").hidden) return;
  $("lanterna").style.setProperty("--gel", corDo(e.pessoas.find((p) => p.id === e.eu)?.selo ?? 0));
  $("lanterna").hidden = !acesa;
  $("base").classList.toggle("some", acesa);
  if (acesa) $("lanterna").focus({ preventScroll: true });
  else $("acender").checkVisibility() && $("acender").focus({ preventScroll: true });
}

// A foto fica neste aparelho e vai para a sala só depois de entrar.
let minhaFoto = localStorage.getItem("oktavo.foto"), fotoPendente = Boolean(minhaFoto), mandandoFoto = false;
function mostrarRosto() {
  for (const c of [$("seloPorta"), $("rostoDialogo")]) c.replaceChildren(selo(meuSelo, 0, 0, minhaFoto));
  document.querySelectorAll(".porFoto").forEach((b) => (b.textContent = minhaFoto ? "Trocar a foto" : "Usar uma foto"));
  document.querySelectorAll(".tirarFoto").forEach((b) => (b.hidden = !minhaFoto));
}
/** Recorta no centro e reduz: 320 px bastam para a TV e sobem num instante. */
async function reduzirFoto(arquivo) {
  const url = URL.createObjectURL(arquivo), img = new Image();
  try {
    img.src = url;
    await img.decode();
    const l = Math.min(img.naturalWidth, img.naturalHeight), t = el("canvas", { width: 320, height: 320 }), c = t.getContext("2d");
    c.fillStyle = "#ffe9e1"; c.fillRect(0, 0, 320, 320);
    c.drawImage(img, (img.naturalWidth - l) / 2, (img.naturalHeight - l) / 2.6, l, l, 0, 0, 320, 320); // rosto costuma ficar acima do meio
    let q = 0.85, saida;
    do saida = t.toDataURL("image/jpeg", q); while (saida.length > 72_000 && (q -= 0.15) > 0.2);
    return saida;
  } finally { URL.revokeObjectURL(url); }
}
$("arquivoFoto").onchange = async ({ target }) => {
  const [arquivo] = target.files;
  target.value = "";
  if (!arquivo) return;
  try { minhaFoto = await reduzirFoto(arquivo); fotoPendente = true; mostrarRosto(); }
  catch { aviso("Não consegui abrir essa foto. Tente outra."); }
};
document.querySelectorAll(".porFoto").forEach((b) => (b.onclick = () => $("arquivoFoto").click()));
document.querySelectorAll(".tirarFoto").forEach((b) => (b.onclick = () => { minhaFoto = null; fotoPendente = true; mostrarRosto(); }));
function lembrarFoto() {
  try { minhaFoto ? localStorage.setItem("oktavo.foto", minhaFoto) : localStorage.removeItem("oktavo.foto"); } catch { /* sem espaço: vale só agora */ }
}
async function mandarFoto() {
  if (!fotoPendente || mandandoFoto || !e) return;
  fotoPendente = false;
  const tem = String(e.pessoas.find((p) => p.id === e.eu)?.rosto).includes("|");
  if (!minhaFoto && !tem) return;
  mandandoFoto = true;
  try {
    const corpo = minhaFoto && Uint8Array.from(atob(minhaFoto.split(",")[1]), (x) => x.charCodeAt(0));
    const r = await fetch(`/foto/${codigo}`, { method: minhaFoto ? "PUT" : "DELETE", headers: { "x-chave": token }, body: corpo || undefined });
    if (!r.ok) throw new Error(await r.text());
  } catch { aviso("A foto não subiu. Seu emblema aparece no lugar."); }
  mandandoFoto = false;
}

/** Escolha do emblema, na entrada e no diálogo de nome. */
function marcarSelo(i) {
  meuSelo = i;
  for (const b of document.querySelectorAll(".emblemas button")) b.ariaPressed = String(Number(b.dataset.selo) === i);
  mostrarRosto();
}
for (const caixa of [$("emblemas"), $("emblemasDialogo")]) SELOS.forEach(([nome], i) => {
  const b = el("button", { type: "button", ariaLabel: nome, onclick: () => marcarSelo(i) }, selo(i));
  b.dataset.selo = i;
  caixa.append(b);
});
marcarSelo(meuSelo);

/** Ideias por tema, para quem trava na hora de escolher. */
let tema = 0, sorteio = 0;
function desenharIdeias() {
  [...$("temas").children].forEach((b, i) => (b.ariaPressed = String(i === tema)));
  const lista = TEMAS[tema][1];
  $("ideias").replaceChildren(...[0, 1, 2, 3].map((k) => lista[(sorteio + k) % lista.length]).map(([titulo, artista], k) => {
    const b = el("button", { onclick: () => { $("q").value = `${titulo} ${artista}`; rotularBusca(); $("busca").requestSubmit(); $("q").scrollIntoView({ block: "center" }); } },
      el("b", { textContent: titulo }), el("span", { textContent: artista }));
    b.style.setProperty("--n", k);
    return el("li", {}, b);
  }));
}
TEMAS.forEach(([nome], i) => $("temas").append(el("button", { textContent: nome, onclick: () => { tema = i; sorteio = 0; desenharIdeias(); } })));
$("sortear").onclick = () => { sorteio += 4; desenharIdeias(); };
desenharIdeias();

/** As músicas que a pessoa já pediu ficam neste aparelho, para repetir com um toque. */
const TESTE = "aqz-KE-bpKQ";
let minhas = JSON.parse(localStorage.getItem("oktavo.minhas") ?? "[]");
function lembrar() {
  const novas = [e.atual, ...e.fila].filter((m) => m && m.dono === e.eu && m.id !== TESTE && !minhas.some((v) => v.id === m.id));
  if (!novas.length) return;
  minhas = [...novas.map(({ id, titulo, canal }) => ({ id, titulo, canal })), ...minhas].slice(0, 30);
  localStorage.setItem("oktavo.minhas", JSON.stringify(minhas));
  desenharMinhas();
}
function desenharMinhas() {
  $("blocoMinhas").hidden = !minhas.length;
  $("minhas").replaceChildren(...minhas.map(itemVideo));
  if (e) marcarPedidas();
}

const ehLink = (t) => /youtu\.?be/i.test(t);
function rotularBusca() { $("buscar").textContent = ehLink($("q").value) ? "Pôr na fila" : "Buscar"; }

/** Ações que cortam a apresentação pedem um segundo toque. */
function confirmar(botao, pergunta, acao) {
  const normal = botao.textContent;
  let armado;
  const voltar = () => { clearTimeout(armado); armado = null; botao.textContent = normal; };
  botao.onclick = () => {
    if (armado) { voltar(); return acao(); }
    botao.textContent = pergunta;
    armado = setTimeout(voltar, 3000);
  };
}

function mostrarResultados(lista) {
  $("resultados").replaceChildren(...(lista.length ? lista.map(itemVideo) : [el("li", { textContent: "Nada encontrado. Tente só o nome da música." })]));
}

for (let n = 1; n <= 5; n++) $("notas").append(el("button", { textContent: n, ariaLabel: `Nota ${n}`, onclick: () => enviar({ t: "votar", nota: n }) }));
for (const [tipo, [nome]] of Object.entries(REACOES)) {
  const b = el("button", { onclick: () => {
    if (!enviar({ t: "reagir", tipo })) return;
    b.classList.remove("foi");
    void b.offsetWidth; // reinicia a animação do toque
    b.classList.add("foi");
  } }, icone(tipo), nome);
  $("reacoes").append(b);
}

setInterval(() => {
  const n = calor.nivel();
  const luzes = e?.luzes?.length ?? 0;
  $("clima").textContent = luzes ? (luzes === 1 ? "Uma luz acesa para você" : `${luzes} luzes acesas para você`) : n > 0.65 ? "A plateia pegou fogo" : n > 0.25 ? "Estão gostando" : "Chame a plateia";
}, 1000);

$("comecar").onclick = async () => {
  if (canto(e.atual) && !mic.ligado() && navigator.mediaDevices && !(await ligarMic())) return;
  enviar({ t: "comecar" });
};
$("chamarPar").onclick = () => escolherPar(e.atual);
$("acender").onclick = () => { if (enviar({ t: "luz", acesa: true })) vibrar(30); };
$("lanterna").onclick = () => enviar({ t: "luz", acesa: false });
$("semMic").onclick = () => enviar({ t: "comecar" });
$("pausar").onclick = () => enviar({ t: "pausar", valor: !e.pausado });
confirmar($("pular"), "Pular mesmo?", () => enviar({ t: "pular" }));
$("busca").onsubmit = (ev) => {
  ev.preventDefault();
  const texto = $("q").value.trim();
  if (!texto) return;
  $("noYoutube").hidden = true;
  if (ehLink(texto)) { if (enviar({ t: "adicionar", link: texto })) ocupar($("buscar")); return; }
  if (e.buscaLigada) { if (enviar({ t: "buscar", q: texto })) ocupar($("buscar")); return; }
  // Sem chave de busca no servidor: leva a procura pronta para o YouTube e recebe o link na volta.
  $("abrirYoutube").href = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${texto} karaoke`)}`;
  $("abrirYoutube").textContent = `Procurar “${texto}” no YouTube`;
  $("noYoutube").hidden = false;
};
$("q").oninput = rotularBusca;
$("colar").onclick = async () => {
  let texto = "";
  try { texto = await navigator.clipboard.readText(); } catch { return aviso("Cole o link no campo aí em cima."); }
  if (!ehLink(texto)) return aviso("O que está copiado não é um link do YouTube.");
  if (enviar({ t: "adicionar", link: texto })) ocupar($("colar"));
};
for (const b of document.querySelectorAll("[data-aba]")) b.onclick = () => irPara(b.dataset.aba);
$("irMusicas").onclick = () => irPara("Musicas");
irPara(sessionStorage.getItem("oktavo.aba") ?? "Palco");
desenharMinhas();
setInterval(() => {
  const s = Math.max(0, Math.ceil((fimEm - Date.now()) / 1000));
  const contando = e && ["chamada", "votacao"].includes(e.fase);
  $("prazo").hidden = !contando;
  if (contando) $("prazo").textContent = e.fase === "chamada" ? `Começa sozinho em ${s} s` : `${s} s para votar`;
}, 250);
// Vídeo fixo para validar som e microfone sem procurar música (Big Buck Bunny, licença livre).
$("videoTeste").onclick = () => { if (enviar({ t: "adicionar", link: TESTE })) ocupar($("videoTeste")); };
$("porta").onsubmit = (ev) => {
  ev.preventDefault();
  const nome = $("nome").value.trim();
  if (!nome) return;
  if (!$("onde").hidden) tela = document.querySelector("[name=onde]:checked").value === "tv" ? "tv" : null;
  entrar(nome);
};

let ultimoVolume = 0, volumeFinal;
for (const [id, qual] of [["volVoz", "voz"], ["volMusica", "musica"]]) {
  $(id).oninput = () => {
    mexeuEm = Date.now();
    encher();
    const mandar = () => { ultimoVolume = Date.now(); enviar({ t: "volume", [qual]: Number($(id).value) }); };
    clearTimeout(volumeFinal);
    if (Date.now() - ultimoVolume > 120) mandar();
    else volumeFinal = setTimeout(mandar, 120); // o último valor sempre chega
  };
}
fita($("ondas"), () => [{ id: "eu", nivel: mic.nivel(), cor: document.body.classList.contains("no-palco") ? "#a51d3c" : corDo(meuSelo) }]);
let mudoDesde = 0;
setInterval(() => {
  if (!mic.ligado()) { mudoDesde = 0; return; }
  if (!mic.surdo()) mudoDesde = 0;
  else mudoDesde ||= Date.now();
  dizer(mudoDesde && Date.now() - mudoDesde > 4000
    ? "O microfone abriu, mas não está captando nada. Feche outros apps que o usem." : mic.situacao());
}, 100);
async function ligarMic() {
  if (abrindo) return false;
  abrindo = true;
  desenhar();
  const demora = setTimeout(() => aviso("Responda ao pedido de permissão do microfone."), 4000);
  try {
    await mic.ligar({ tocaAqui: tela === null });
    if (canto(e.atual)) mic.publicar();
  } catch (erro) { 
    if (erro.name !== "NotAllowedError") aviso("Não consegui abrir o microfone.");
    // No iPhone a recusa vale até recarregar, e recarregar não tira ninguém do palco.
    else aviso("GestureEvent" in window ? "Microfone recusado. Recarregue a página e toque em Permitir." : "Microfone bloqueado. Toque no ícone ao lado do endereço e permita.", 8000);
   }
  clearTimeout(demora);
  abrindo = false;
  if (!e) { mic.desligar(); return false; }
  desenhar();
  return mic.ligado();
}
$("mic").onclick = () => (mic.ligado() ? mic.desligar() : ligarMic());
$("vozNaTv").onchange = () => e?.ouvintes && mic.ouvintes(e.ouvintes.filter((o) => !o.minha || $("vozNaTv").checked));
$("travou").onclick = () => palco?.destravar();
$("trocar").onclick = () => {
  mic.desligar();
  const nova = tela === null ? "tv" : null;
  if (!enviar({ t: "tela", tela: nova })) return;
  tela = nova;
  lembrarFesta();
  ajustarTela();
  desenhar();
};
$("mudarNome").onclick = async () => {
  $("novoNome").value = localStorage.getItem("oktavo.nome") ?? "";
  const anterior = meuSelo, fotoAntes = minhaFoto, pendenteAntes = fotoPendente;
  marcarSelo(e.pessoas.find((p) => p.id === e.eu)?.selo ?? meuSelo);
  const nome = (await perguntar($("dNome"))) === "ok" && $("novoNome").value.trim();
  if (!nome || !enviar({ t: "nome", nome, selo: meuSelo })) { minhaFoto = fotoAntes; fotoPendente = pendenteAntes; return marcarSelo(anterior); }
  lembrarFoto();
  mandarFoto();
  localStorage.setItem("oktavo.nome", nome);
  localStorage.setItem("oktavo.selo", meuSelo);
};
$("sair").onclick = async () => {
  if (!(await certeza("Sair da festa?", "Suas músicas saem da fila.", "Sair"))) return;
  saindo = enviar({ t: "sair" });
};
$("encerrar").onclick = async () => {
  if (await certeza("Encerrar a festa?", "A fila é esvaziada e o resumo aparece para todos. Um novo pedido reabre a festa.", "Encerrar") && enviar({ t: "encerrarFesta" })) irPara("Palco");
};
$("mandarResumo").onclick = async () => {
  const tela = el("canvas", { width: 1080, height: 1350 });
  const { cartazFesta } = await import("./cartaz.js");
  await cartazFesta(tela, e);
  mandarCartaz(tela, "festa");
};
$("mandarCartaz").onclick = () => mandarCartaz($("cartazTela"), "palco");
$("convidar").onclick = async () => {
  const url = `${location.origin}/s/${codigo}`;
  try {
    if (navigator.share) await navigator.share({ title: "Oktavo", text: "Vem cantar com a gente", url });
    else { await navigator.clipboard.writeText(url); aviso("Link copiado."); }
  } catch (erro) { if (erro.name !== "AbortError") aviso(`Mande este link: ${url}`); }
};
window.oktavo = () => ({ ...palco?.medidas(), pares: mic.estados() }); // diagnóstico pelo console

$("nome").value = localStorage.getItem("oktavo.nome") ?? "";
// Quem já entrou nesta sala volta direto, no lugar em que estava. Um QR lido agora vale mais que o lugar antigo.
const antes = festa.ler("festa"), recarregou = sessionStorage.getItem("oktavo.sala") === codigo;
$("onde").hidden = tela !== null;
if (antes?.codigo === codigo && (recarregou || tela === null)) tela = antes.tela;
if (antes?.codigo === codigo && $("nome").value) { $("porta").hidden = true; entrar($("nome").value); }
else $("porta").hidden = false;
addEventListener("pagehide", () => {
  if (!e) return;
  lembrarFesta();
  if (mic.ligado() && canto(e.atual)) sessionStorage.setItem("oktavo.mic", e.atual.chave); else sessionStorage.removeItem("oktavo.mic");
});
aoTocar(() => { mic.acordar(); if (!$("travou").hidden) palco?.destravar(); });
sessaoDeSom("playback");
document.documentElement.dataset.pronto = "1"; // base.js avisa se isto não acontecer
