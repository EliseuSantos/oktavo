// Cartazes para compartilhar, desenhados no próprio celular. Nada é enviado ao servidor.
import { corDo, lerRosto, nota, seloSvg } from "./comum.js";

const L = 1080, A = 1350;
const TITULO = (px) => `italic 600 ${px}px "Bodoni Moda", Didot, Georgia, serif`, TEXTO = (px, p = 500) => `${p} ${px}px "Familjen Grotesk", system-ui, sans-serif`;
const fontes = () => Promise.all([TITULO(100), TEXTO(40), TEXTO(40, 700)].map((f) => document.fonts.load(f)));

async function imagemDoSelo(r) {
  const { i, foto } = lerRosto(r);
  if (foto) try {
    const f = new Image(); f.src = foto; await f.decode();
    const t = Object.assign(document.createElement("canvas"), { width: 480, height: 480 }), c = t.getContext("2d");
    c.fillStyle = corDo(r); c.arc(240, 240, 240, 0, 7); c.fill(); c.beginPath(); c.arc(240, 240, 222, 0, 7); c.clip(); c.drawImage(f, 18, 18, 444, 444);
    return t;
  } catch { /* sem a foto, vai o emblema */ }
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(seloSvg(i).replace("<svg ", '<svg width="480" height="480" '))}`;
  await img.decode();
  return img;
}

/** Quebra em até `max` linhas; se ainda sobrar, a última termina em reticências. */
function linhas(c, texto, larg, max) {
  const saida = [""];
  for (let p of texto.split(" ")) {
    const junto = saida.at(-1) ? `${saida.at(-1)} ${p}` : p;
    if (c.measureText(junto).width <= larg) { saida[saida.length - 1] = junto; continue; }
    if (saida.at(-1)) saida.push("");
    while (c.measureText(p).width > larg) { let n = p.length; while (n > 1 && c.measureText(p.slice(0, n)).width > larg) n--; saida[saida.length - 1] = p.slice(0, n); saida.push(""); p = p.slice(n); }
    saida[saida.length - 1] = p;
  }
  if (saida.length <= max) return saida;
  let fim = saida[max - 1];
  while (c.measureText(`${fim}…`).width > larg) fim = fim.slice(0, -1);
  return [...saida.slice(0, max - 1), `${fim.trimEnd()}…`];
}
/** A maior letra em que o texto cabe em `max` linhas. */
function caber(c, texto, larg, max, de, ate) {
  for (let px = de; px >= ate; px -= 6) { c.font = TITULO(px); const l = linhas(c, texto, larg, 9); if (l.length <= max && !(texto.split(" ").length < l.length)) return { px, l }; }
  c.font = TITULO(ate);
  return { px: ate, l: linhas(c, texto, larg, max) };
}

/** Palco com cortina, bambolina e foco, do topo até `alt`. */
function palco(c, alt, piso = true) {
  const g = c.createLinearGradient(0, 0, 0, alt);
  g.addColorStop(0, "#1f0710"); g.addColorStop(1, "#5a1428");
  c.fillStyle = g; c.fillRect(0, 0, L, alt);
  const f = c.createLinearGradient(0, 0, 0, alt);
  f.addColorStop(0, "#ffe9e188"); f.addColorStop(1, "#ffe9e11a");
  c.fillStyle = f; c.beginPath(); c.moveTo(L / 2 - 40, 0); c.lineTo(L / 2 + 40, 0); c.lineTo(L / 2 + 330, alt); c.lineTo(L / 2 - 330, alt); c.fill();
  if (piso) { c.fillStyle = "#ffe9e12e"; c.beginPath(); c.ellipse(L / 2, alt - 26, 320, 46, 0, 0, 7); c.fill(); }
  for (const lado of [0, 1]) for (let i = 0; i < 4; i++) {
    const w = 52, x = lado ? L - (i + 1) * w : i * w, p = c.createLinearGradient(x, 0, x + w, 0);
    for (const [k, cor] of [[0, "#5e0f24"], [0.3, "#8d1833"], [0.5, "#b3264a"], [0.75, "#8d1833"], [1, "#5e0f24"]]) p.addColorStop(k, cor);
    c.fillStyle = p; c.fillRect(x, 0, w + 1, alt);
  }
  for (let i = 0; i < 9; i++) {
    c.beginPath(); c.ellipse((i + 0.5) * 120, 0, 62, 92, 0, 0, Math.PI); c.fillStyle = "#edbcb7"; c.fill();
    c.beginPath(); c.ellipse((i + 0.5) * 120, 0, 62, 82, 0, 0, Math.PI); c.fillStyle = "#8d1833"; c.fill();
  }
}
function rodape(c) {
  c.textAlign = "left"; c.font = TITULO(58); c.fillStyle = "#a51d3c"; c.fillText("Oktavo", 80, A - 74);
  c.textAlign = "right"; c.font = TEXTO(34); c.fillStyle = "#743042";
  c.fillText(new Date().toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }), L - 80, A - 78);
}

export async function cartazPalco(tela, h) {
  const [selos] = await Promise.all([Promise.all((h.selos ?? []).map(imagemDoSelo)), fontes()]);
  const c = tela.getContext("2d"), corte = 610;
  c.fillStyle = "#ffe9e1"; c.fillRect(0, 0, L, A);
  palco(c, corte);
  const d = selos.length > 1 ? 270 : 330;
  selos.forEach((s, i) => c.drawImage(s, L / 2 - d / 2 + (i - (selos.length - 1) / 2) * (d + 24), corte - d - 78, d, d));
  c.textAlign = "center"; c.fillStyle = "#a51d3c";
  const nome = caber(c, h.nome, L - 160, h.nome.length > 14 ? 2 : 1, 190, 72);
  let y = corte + 50 + nome.px * 0.78;
  for (const l of nome.l) { c.fillText(l, L / 2, y); y += nome.px * 0.95; }
  c.font = TEXTO(44); c.fillStyle = "#360b1a";
  y += 8 - nome.px * 0.95 + nome.px * 0.32 + 44;
  for (const l of linhas(c, h.titulo, L - 220, 2)) { c.fillText(l, L / 2, y); y += 56; }
  // a nota ocupa o que sobra entre a música e o rodapé
  const px = Math.min(300, A - 170 - y);
  c.font = TITULO(px); c.fillStyle = "#360b1a"; c.fillText(nota(h.nota), L / 2, y + (A - 160 - y) / 2 + px * 0.3);
  rodape(c);
}

export async function cartazFesta(tela, e) {
  const lista = e.historico.toSorted((a, b) => (b.nota ?? 0) - (a.nota ?? 0)).slice(0, 6);
  const [selos] = await Promise.all([Promise.all(lista.map((h) => imagemDoSelo(h.selos?.[0] ?? 0))), fontes()]);
  const c = tela.getContext("2d"), corte = 400;
  c.fillStyle = "#ffe9e1"; c.fillRect(0, 0, L, A);
  palco(c, corte, false);
  c.textAlign = "center"; c.fillStyle = "#ffe9e1"; c.font = TITULO(150); c.fillText("Que festa!", L / 2, 270);
  c.font = TEXTO(42, 700); c.fillText(e.cantadas === 1 ? "1 música cantada" : `${e.cantadas} músicas cantadas`, L / 2, 344);
  lista.forEach((h, i) => {
    const y = corte + 42 + i * 128;
    c.drawImage(selos[i], 80, y, 92, 92);
    c.textAlign = "left"; c.fillStyle = "#a51d3c"; c.font = TITULO(54); c.fillText(linhas(c, h.nome, 640, 1)[0], 200, y + 44);
    c.fillStyle = "#360b1a"; c.font = TEXTO(32); c.fillText(linhas(c, h.titulo, 640, 1)[0], 200, y + 86);
    if (h.nota !== null) { c.textAlign = "right"; c.font = TITULO(72); c.fillText(nota(h.nota), L - 80, y + 70); }
  });
  rodape(c);
}
