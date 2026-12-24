// Posters to share, drawn on the phone itself. Nothing is sent to the server.
import type { Face, Performance, RoomState } from "../../../shared/protocol";
import { badgeSvg, colorOf, parseFace } from "../lib/ui/badges";
import { formatScore, songsSung } from "../lib/ui/format";

const W = 1080, H = 1350;
const TITLE = (px: number) => `italic 600 ${px}px "Bodoni Moda", Didot, Georgia, serif`, TEXT = (px: number, p = 500) => `${p} ${px}px "Familjen Grotesk", system-ui, sans-serif`;
const loadFonts = () => Promise.all([TITLE(100), TEXT(40), TEXT(40, 700)].map((f) => document.fonts.load(f)));

async function badgeImage(face: Face): Promise<CanvasImageSource> {
  const { badge, photo } = parseFace(face);
  if (photo) try {
    const f = new Image(); f.src = photo; await f.decode();
    const t = Object.assign(document.createElement("canvas"), { width: 480, height: 480 }), c = t.getContext("2d")!;
    c.fillStyle = colorOf(face); c.arc(240, 240, 240, 0, 7); c.fill(); c.beginPath(); c.arc(240, 240, 222, 0, 7); c.clip(); c.drawImage(f, 18, 18, 444, 444);
    return t;
  } catch { /* without the photo, the badge goes */ }
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(badgeSvg(badge).replace("<svg ", '<svg width="480" height="480" '))}`;
  await img.decode();
  return img;
}

/** Breaks into up to `max` lines; if some is left over, the last one ends in an ellipsis. */
function wrap(c: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const out = [""];
  for (let p of text.split(" ")) {
    const joined = out.at(-1) ? `${out.at(-1)} ${p}` : p;
    if (c.measureText(joined).width <= width) { out[out.length - 1] = joined; continue; }
    if (out.at(-1)) out.push("");
    while (c.measureText(p).width > width) { let n = p.length; while (n > 1 && c.measureText(p.slice(0, n)).width > width) n--; out[out.length - 1] = p.slice(0, n); out.push(""); p = p.slice(n); }
    out[out.length - 1] = p;
  }
  if (out.length <= max) return out;
  let last = out[max - 1]!;
  while (c.measureText(`${last}…`).width > width) last = last.slice(0, -1);
  return [...out.slice(0, max - 1), `${last.trimEnd()}…`];
}
/** The largest type in which the text fits `max` lines. */
function fit(c: CanvasRenderingContext2D, text: string, width: number, max: number, from: number, to: number) {
  for (let px = from; px >= to; px -= 6) { c.font = TITLE(px); const l = wrap(c, text, width, 9); if (l.length <= max && !(text.split(" ").length < l.length)) return { px, l }; }
  c.font = TITLE(to);
  return { px: to, l: wrap(c, text, width, max) };
}

/** Stage with curtain, valance and spotlight, from the top to `height`. */
function drawStage(c: CanvasRenderingContext2D, height: number, floor = true) {
  const g = c.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, "#1f0710"); g.addColorStop(1, "#5a1428");
  c.fillStyle = g; c.fillRect(0, 0, W, height);
  const f = c.createLinearGradient(0, 0, 0, height);
  f.addColorStop(0, "#ffe9e188"); f.addColorStop(1, "#ffe9e11a");
  c.fillStyle = f; c.beginPath(); c.moveTo(W / 2 - 40, 0); c.lineTo(W / 2 + 40, 0); c.lineTo(W / 2 + 330, height); c.lineTo(W / 2 - 330, height); c.fill();
  if (floor) { c.fillStyle = "#ffe9e12e"; c.beginPath(); c.ellipse(W / 2, height - 26, 320, 46, 0, 0, 7); c.fill(); }
  for (const side of [0, 1]) for (let i = 0; i < 4; i++) {
    const w = 52, x = side ? W - (i + 1) * w : i * w, p = c.createLinearGradient(x, 0, x + w, 0);
    for (const [k, color] of [[0, "#5e0f24"], [0.3, "#8d1833"], [0.5, "#b3264a"], [0.75, "#8d1833"], [1, "#5e0f24"]] as const) p.addColorStop(k, color);
    c.fillStyle = p; c.fillRect(x, 0, w + 1, height);
  }
  for (let i = 0; i < 9; i++) {
    c.beginPath(); c.ellipse((i + 0.5) * 120, 0, 62, 92, 0, 0, Math.PI); c.fillStyle = "#edbcb7"; c.fill();
    c.beginPath(); c.ellipse((i + 0.5) * 120, 0, 62, 82, 0, 0, Math.PI); c.fillStyle = "#8d1833"; c.fill();
  }
}
function drawFooter(c: CanvasRenderingContext2D) {
  c.textAlign = "left"; c.font = TITLE(58); c.fillStyle = "#a51d3c"; c.fillText("Oktavo", 80, H - 74);
  c.textAlign = "right"; c.font = TEXT(34); c.fillStyle = "#743042";
  c.fillText(new Date().toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }), W - 80, H - 78);
}

export async function drawPerformance(canvas: HTMLCanvasElement, h: Performance) {
  const [badges] = await Promise.all([Promise.all(h.faces.map(badgeImage)), loadFonts()]);
  const c = canvas.getContext("2d")!, cut = 610;
  c.fillStyle = "#ffe9e1"; c.fillRect(0, 0, W, H);
  drawStage(c, cut);
  const d = badges.length > 1 ? 270 : 330;
  badges.forEach((s, i) => c.drawImage(s, W / 2 - d / 2 + (i - (badges.length - 1) / 2) * (d + 24), cut - d - 78, d, d));
  c.textAlign = "center"; c.fillStyle = "#a51d3c";
  const name = fit(c, h.name, W - 160, h.name.length > 14 ? 2 : 1, 190, 72);
  let y = cut + 50 + name.px * 0.78;
  for (const l of name.l) { c.fillText(l, W / 2, y); y += name.px * 0.95; }
  c.font = TEXT(44); c.fillStyle = "#360b1a";
  y += 8 - name.px * 0.95 + name.px * 0.32 + 44;
  for (const l of wrap(c, h.title, W - 220, 2)) { c.fillText(l, W / 2, y); y += 56; }
  // the score takes what is left between the song and the footer
  const px = Math.min(300, H - 170 - y);
  c.font = TITLE(px); c.fillStyle = "#360b1a"; c.fillText(formatScore(h.score ?? 0), W / 2, y + (H - 160 - y) / 2 + px * 0.3);
  drawFooter(c);
}

export async function drawParty(canvas: HTMLCanvasElement, room: RoomState) {
  const best = room.history.toSorted((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 6);
  const [badges] = await Promise.all([Promise.all(best.map((h) => badgeImage(h.faces?.[0] ?? 0))), loadFonts()]);
  const c = canvas.getContext("2d")!, cut = 400;
  c.fillStyle = "#ffe9e1"; c.fillRect(0, 0, W, H);
  drawStage(c, cut, false);
  c.textAlign = "center"; c.fillStyle = "#ffe9e1"; c.font = TITLE(150); c.fillText("Que festa!", W / 2, 270);
  c.font = TEXT(42, 700); c.fillText(songsSung(room.performed), W / 2, 344);
  best.forEach((h, i) => {
    const y = cut + 42 + i * 128;
    c.drawImage(badges[i]!, 80, y, 92, 92);
    c.textAlign = "left"; c.fillStyle = "#a51d3c"; c.font = TITLE(54); c.fillText(wrap(c, h.name, 640, 1)[0]!, 200, y + 44);
    c.fillStyle = "#360b1a"; c.font = TEXT(32); c.fillText(wrap(c, h.title, 640, 1)[0]!, 200, y + 86);
    if (h.score !== null) { c.textAlign = "right"; c.font = TITLE(72); c.fillText(formatScore(h.score ?? 0), W - 80, y + 70); }
  });
  drawFooter(c);
}
