import { $, conectar, corDo, el, festa, fita, isTv, manterAcesa, nota, petalas, pintar, porSelos, selo, voar, aoTocar } from "./comum.js";
import { criarPalco } from "./palco.js";

// Com ?sala=CODIGO esta é a tela de outra casa: mostra a festa, mas não comanda.
const convidada = new URLSearchParams(location.search).get("sala")?.toUpperCase();
let canal, e, palco, fimEm = 0;
fita($("calor"), () => (e?.vozes ?? []).map((v) => ({ id: v.cid, cor: corDo(v.selo), nivel: palco.nivelDe(v.cid) })));
const todos = (sel, f) => document.querySelectorAll(sel).forEach(f);

if (isTv) $("travou").textContent = "Aperte OK para ligar o som";

async function minhaSala() {
  if (convidada) {
    const pedida = new URLSearchParams(location.search).get("tela"); // link que já escolhe a tela
    let tela = /^c-\w{4,12}$/.test(pedida ?? "") ? pedida : sessionStorage.getItem("oktavo.tela");
    if (!tela) sessionStorage.setItem("oktavo.tela", (tela = `c-${crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, "0")}`));
    return { t: "palco", codigo: convidada, tela };
  }
  let sala = JSON.parse(sessionStorage.getItem("oktavo.tv") ?? "null") ?? festa.ler("tv");
  if (!sala) {
    const r = await fetch("/api/salas", { method: "POST" });
    if (!r.ok) throw new Error("sala");
    sala = await r.json();
  }
  sessionStorage.setItem("oktavo.tv", JSON.stringify(sala));
  festa.guardar("tv", sala);
  return { t: "tv", ...sala };
}

function falha(texto) {
  $("abertura").hidden = false;
  $("falha").textContent = texto;
  $("abrir").disabled = false;
}

async function abrir() {
  $("abrir").disabled = true;
  $("falha").textContent = "";
  try {
    const sala = await minhaSala();
    const r = await fetch(`/api/qr/${sala.codigo}?t=${sala.tela ?? "tv"}`);
    if (!r.ok) return falha("Esse código não é válido.");
    const { svg, link } = await r.json();
    todos(".qr", (n) => (n.innerHTML = svg)); // SVG gerado pelo nosso servidor
    todos(".sigla", (n) => (n.textContent = sala.codigo));
    $("endereco").textContent = new URL(link).host;
    palco ??= await criarPalco($("video"), {
      enviar: (m) => canal?.enviar(m),
      agora: () => canal?.agora() ?? Date.now(),
      certo: () => canal?.certo() ?? false,
      aoTravar: (sim) => {
        const b = $("travou");
        if (b.hidden !== sim) return;
        b.hidden = !sim;
        if (sim && isTv) b.focus(); // o OK do controle cai direto no botão
      },
      aoEsperar: (sim) => { if ($("espere").hidden === sim) $("espere").hidden = !sim; },
    });
    manterAcesa();
    canal = conectar(() => sala, receber);
  } catch {
    falha("Não deu para abrir o palco. Confira a internet e tente de novo.");
  }
}

/** A nota sobe do zero até o valor, para a sala torcer junto. */
function contarAte(n, valor) {
  const ini = performance.now(), dura = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1500;
  const passo = (h) => {
    const x = dura ? Math.min(1, Math.max(0, h - ini - 400) / dura) : 1;
    n.textContent = nota(valor * (1 - (1 - x) ** 3));
    if (x < 1) requestAnimationFrame(passo);
  };
  passo(ini);
}

/** Escreve o nome letra por letra, para ele subir ao palco em sequência. */
function letras(n, texto) {
  if (n.ariaLabel === texto) return;
  n.ariaLabel = texto;
  let i = 0;
  n.replaceChildren(...texto.split(" ").flatMap((p, k) => [k ? " " : "", el("span", {}, ...[...p].map((x) => {
    const l = el("i", { textContent: x });
    l.style.setProperty("--n", i++);
    return l;
  }))]));
}

const quieto = matchMedia("(prefers-reduced-motion: reduce)");
/** O emblema sai de onde estava, na sala ou na fila, e voa até o centro do palco. */
function voarPara(destino, origem) {
  if (!origem?.width || !destino || quieto.matches) return;
  const d = destino.getBoundingClientRect(), k = origem.width / d.width;
  const x = origem.left + origem.width / 2 - d.left - d.width / 2, y = origem.top + origem.height / 2 - d.top - d.height / 2;
  destino.animate([
    { transform: `translate(${x}px, ${y}px) scale(${k})`, easing: "cubic-bezier(.5,0,.2,1)" },
    { transform: `translate(${x * 0.12}px, ${y * 0.12 - d.height * 0.5}px) scale(1.12) rotate(${x < 0 ? 14 : -14}deg)`, offset: 0.72, easing: "cubic-bezier(.3,0,.3,1)" },
    { transform: "none" },
  ], { duration: 1150, fill: "backwards" });
}

/** Uma luz por celular aceso na plateia. Cada uma balança no próprio ritmo. */
function desenharLuzes() {
  const caixa = $("luzes"), acesas = new Set(e.luzes);
  for (const n of [...caixa.children]) if (!acesas.has(n.dataset.id) && !n.classList.contains("apaga")) { n.classList.add("apaga"); setTimeout(() => n.remove(), 700); }
  const ja = new Set([...caixa.children].filter((n) => !n.classList.contains("apaga")).map((n) => n.dataset.id));
  for (const id of e.luzes) {
    if (ja.has(id) || caixa.children.length > 40) continue;
    const n = el("i"), h = parseInt(id, 16) || 0; // o lugar vem da pessoa: a luz dela volta sempre no mesmo ponto
    n.dataset.id = id;
    n.style.cssText = `left:${6 + (h % 881) / 10}%;--gel:${corDo(e.pessoas.find((p) => p.id === id)?.selo ?? 0)};--alto:${(h >>> 9) % 9}vh;--ritmo:${2.2 + ((h >>> 5) % 12) / 10}s`;
    caixa.append(n);
  }
}

let revelando;
/** A nota ganha a tela inteira por alguns segundos antes de a festa seguir. */
function revelar(novo, antes) {
  if (!antes || !novo || novo.nota === null || JSON.stringify(novo) === JSON.stringify(antes.resultado)) return;
  $("revelaNome").textContent = novo.nome;
  porSelos($("revelaSelos"), novo.selos ?? []);
  contarAte($("revelaNota"), novo.nota);
  if (novo.nota >= 3.5) setTimeout(() => petalas($("revela"), novo.nota >= 4.5 ? 110 : 40), 1500); // caem quando a nota termina de subir
  $("revelaFrase").textContent = novo.nota >= 4.5 ? "Arrasou!" : novo.nota >= 3.5 ? "Mandou bem!" : novo.nota >= 2.5 ? "Foi com coragem." : "O que vale é cantar.";
  $("revela").hidden = false;
  clearTimeout(revelando);
  revelando = setTimeout(() => { $("revela").hidden = true; desenhar(); }, 5000); // só então o próximo entra em cena
}

function receber(m) {
  palco.receber(m);
  if (m.t === "caiu") $("caiu").hidden = false;
  if (m.t === "oi") $("caiu").hidden = true;
  if (m.t === "estado") { if (!convidada && !e) $("nova").hidden = true; revelar(m.resultado, e); e = m; fimEm = Date.now() + m.restaMs; desenhar(); }
  else if (m.t === "reacao") voar($("cena"), m);
  else if (m.t === "erro") { canal.parar(); falha(m.msg); }
  else if (m.t === "semSala") {
    canal.parar();
    if (convidada) return falha("Essa sala não existe mais. Confira o código.");
    sessionStorage.removeItem("oktavo.tv");
    festa.largar("tv");
    location.reload();
  }
}

let deOnde; // onde o emblema do próximo estava quando foi chamado
function desenhar() {
  const { fase, atual } = e;
  if (fase === "cantando") $("revela").hidden = true; // a nota anterior nunca cobre a música
  const notaNaTela = fase === "chamada" && !$("revela").hidden;
  const chamou = fase === "chamada" && $("chamada").dataset.chave !== String(atual.chave);
  const lugar = (s) => { const n = document.querySelector(s); return n?.checkVisibility() ? n.getBoundingClientRect() : null; };
  if (chamou) deOnde = lugar(`#f-${atual.chave} .selo`) ?? lugar(`#g-${atual.dono} .selo`) ?? deOnde;
  const origem = chamou && !notaNaTela && deOnde;
  if (!notaNaTela) { $("chamada").dataset.chave = fase === "chamada" ? atual.chave : ""; deOnde = null; }
  $("abertura").hidden = true;
  if (!notaNaTela) document.body.dataset.fase = e.fim && fase === "espera" ? "fim" : fase; // move a cortina
  for (const f of ["espera", "chamada", "votacao"]) $(f).hidden = f !== fase || notaNaTela || (e.fim && f === "espera");
  $("resumo").hidden = !e.fim;
  $("barra").hidden = fase === "espera";
  $("calor").hidden = !e.mics.length;
  $("pausar").hidden = convidada || fase !== "cantando";
  $("acerto").hidden = fase !== "cantando" || e.mestre || !e.mics.length;
  $("agora").hidden = fase !== "cantando";
  $("agoraNome").textContent = atual?.nome ?? "";
  $("noAr").textContent = e.mics.length > 1 ? "Dois microfones no ar" : e.mics.length ? "Microfone no ar" : "Microfone fechado";
  $("pausar").textContent = e.pausado ? "Continuar" : "Pausar";
  $("pular").hidden = convidada || !atual;

  const presentes = e.pessoas.filter((p) => p.presente);
  $("convite").textContent = presentes.length ? "Escolham a próxima" : "Entre pelo celular";
  $("dicaSala").hidden = presentes.length > 0;
  $("presentes").hidden = !presentes.length;
  const vistos = presentes.slice(0, 12).map((p) => ({ k: p.id, nome: p.nome, s: p.rosto }));
  if (presentes.length > 12) vistos.push({ k: "mais", nome: `+${presentes.length - 12}` });
  pintar("presentes", vistos, () => vistos.map((p) => el("li", { id: `g-${p.k}` }, p.s === undefined ? null : selo(p.s), el("span", { className: "corta", textContent: p.nome }))));
  const ranking = e.pessoas.filter((p) => p.media !== null).sort((a, b) => b.media - a.media).slice(0, 3);
  $("resumoTexto").textContent = e.cantadas === 0 ? "Ninguém cantou desta vez." : e.cantadas === 1 ? "1 música cantada" : `${e.cantadas} músicas cantadas`;
  pintar("podio", ranking, () => ranking.map((p) => el("li", {}, el("b", { textContent: nota(p.media) }), selo(p.rosto), el("span", { className: "corta", textContent: p.nome }))));
  pintar("placar", ranking, () => ranking.map((p) => el("li", {}, el("b", { textContent: nota(p.media) }), el("span", { textContent: p.nome }))));

  letras($("cantor"), atual?.nome ?? "");
  porSelos($("selosPalco"), atual?.selos ?? []);
  porSelos($("agoraSelos"), fase === "cantando" ? atual.selos : []);
  desenharLuzes();
  $("musica").textContent = atual?.titulo ?? "";
  const convidado = atual?.convite && e.pessoas.find((p) => p.id === atual.convite)?.nome;
  $("instrucao").textContent = convidado ? `${convidado}, aceite o convite no seu celular` : atual?.par ? "Liguem os dois microfones" : "Pegue o celular e ligue o microfone";
  $("votando").textContent = atual ? `${atual.nome} · ${atual.titulo}` : "";
  $("votos").textContent = `${e.votos} de ${e.eleitores} votaram`;
  const bulbos = $("lampadas"), quantas = Math.min(e.eleitores, 20);
  while (bulbos.children.length > quantas) bulbos.lastChild.remove();
  while (bulbos.children.length < quantas) bulbos.append(el("i"));
  [...bulbos.children].forEach((b, i) => b.classList.toggle("acesa", i < Math.round((e.votos / e.eleitores) * quantas)));

  $("tituloFila").hidden = !e.fila.length;
  const proximas = e.fila.slice(0, fase === "cantando" ? 1 : 2); // cantando, o espaço é da voz
  pintar("fila", proximas, () => (proximas.length ? proximas.map((m) => el("li", { id: `f-${m.chave}` }, ...m.selos.map(selo),
    el("div", {}, el("b", { className: "corta", textContent: m.nome }), el("p", { className: "corta suave", textContent: m.titulo }))))
    : [el("li", { className: "suave", textContent: "Peça a próxima no celular" })]));
  if (origem) voarPara($("selosPalco").firstChild, origem);
}

setInterval(() => {
  const s = Math.max(0, Math.ceil((fimEm - Date.now()) / 1000));
  todos(".contagem", (n) => {
    if (n.textContent === String(s)) return;
    n.textContent = s;
    n.classList.remove("bate");
    if (s > 5 || !n.classList.contains("gigante")) return; // só os últimos segundos batem
    void n.offsetWidth;
    n.classList.add("bate");
  });
}, 250);

setInterval(() => {
  const falta = palco?.falta() ?? Infinity;
  const mostrar = e?.fase === "cantando" && falta < 20;
  $("andamento").style.transform = `scaleX(${e?.fase === "cantando" ? palco.andamento() : 0})`;
  $("aseguir").hidden = !mostrar;
  if (mostrar) $("aseguir").textContent = e.fila[0] ? `A seguir: ${e.fila[0].nome}` : "Última da fila. Quem canta depois?";
}, 500);
let parou;
const acordar = () => {
  document.body.classList.remove("parado");
  clearTimeout(parou);
  parou = setTimeout(() => document.body.classList.add("parado"), 4000);
};
addEventListener("pointermove", acordar);
addEventListener("pointerdown", acordar);
addEventListener("keydown", acordar);
$("cheia").hidden = !document.fullscreenEnabled;
$("cheia").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
document.onfullscreenchange = () => ($("cheia").textContent = document.fullscreenElement ? "Sair da tela cheia" : "Tela cheia");

$("abrir").onclick = abrir;
// Voltou depois de fechar a tela: oferece a mesma festa. Só recarregou: volta direto para o palco.
const deAntes = !convidada && festa.ler("tv");
if (deAntes) {
  $("abrir").textContent = `Voltar para a festa ${deAntes.codigo}`;
  $("nova").hidden = false;
  $("nova").onclick = () => { sessionStorage.removeItem("oktavo.tv"); festa.largar("tv"); $("nova").hidden = true; abrir(); };
}
if ((isTv && convidada) || sessionStorage.getItem(convidada ? "oktavo.tela" : "oktavo.tv")) abrir(); // numa TV, menos um clique de controle
if (isTv) {
  $("abrir").focus();
  // Sem nada selecionado, o OK do controle vale para o botão principal que estiver na tela.
  addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter" || document.activeElement?.closest("button, input, a")?.offsetParent) return;
    const b = [$("travou"), $("abrir")].find((x) => x.offsetParent && !x.disabled);
    if (b) { ev.preventDefault(); b.click(); }
  });
}
// Qualquer toque ou tecla do controle serve para ligar o som.
const ligarSom = () => !$("travou").hidden && palco?.destravar();
aoTocar(ligarSom);
$("atrasar").onclick = () => palco.ajustar(50);
$("adiantar").onclick = () => palco.ajustar(-50);
window.oktavo = () => palco?.medidas(); // diagnóstico pelo console
$("pausar").onclick = () => canal.enviar({ t: "pausar", valor: !e.pausado });
$("pular").onclick = () => canal.enviar({ t: "pular" });
document.documentElement.dataset.pronto = "1"; // base.js avisa se isto não acontecer
