// Clipe de karaokê próprio, desenhado no lugar do YouTube durante a gravação. Letra e desenho originais.
(() => {
  const M = window.__musica, B = 60 / M.bpm, L = 1280, A = 720;
  const mistura = (a, b, k) => a.map((x, i) => Math.round(x + (b[i] - x) * k));
  const suave = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  function cenario(c, t) {
    const ceu = c.createLinearGradient(0, 0, 0, 450);
    ceu.addColorStop(0, "#0d1f3d"); ceu.addColorStop(.55, "#3f4a7d"); ceu.addColorStop(.85, "#c97a78"); ceu.addColorStop(1, "#f3b48c");
    c.fillStyle = ceu; c.fillRect(0, 0, L, 450);
    for (let i = 0; i < 60; i++) { // estrelas
      c.globalAlpha = (.25 + .35 * Math.sin(t * 1.3 + i * 2.1) ** 2) * (1 - (i * 37 % 260) / 300);
      c.fillStyle = "#fff"; c.fillRect(i * 211 % L, i * 37 % 260, 2.4, 2.4);
    }
    c.globalAlpha = 1;
    const y = 372 + t * 1.6; c.fillStyle = "#ffe0b0"; c.beginPath(); c.arc(900, y, 74, 0, 7); c.fill();
    c.fillStyle = "#2b2f5c"; c.beginPath(); c.moveTo(0, 450); // serra
    for (let x = 0; x <= L; x += 20) c.lineTo(x, 418 - 42 * Math.sin(x / 190) ** 2 - 26 * Math.sin(x / 71 + 1) ** 2 * (x < 620 ? 1.6 : .35)); c.lineTo(L, 450); c.fill();
    const mar = c.createLinearGradient(0, 450, 0, A); mar.addColorStop(0, "#8f5f77"); mar.addColorStop(.25, "#3a3f70"); mar.addColorStop(1, "#0d1a38");
    c.fillStyle = mar; c.fillRect(0, 450, L, A - 450);
    c.fillStyle = "#ffdcae";
    for (let i = 0; i < 26; i++) { const p = i / 26, w = (120 - 70 * p) * (.5 + .5 * Math.sin(t * 1.7 + i * 1.9)) + 16; c.globalAlpha = .55 * (1 - p); c.fillRect(900 - w / 2 + Math.sin(t + i) * 12 * p * 3, 456 + p * p * 210, w, 3 + p * 3); }
    c.globalAlpha = 1;
    const bx = 250 + t * 5, by = 520 + Math.sin(t * 1.1) * 4; c.fillStyle = "#121833"; // veleiro
    c.beginPath(); c.moveTo(bx - 46, by); c.lineTo(bx + 46, by); c.lineTo(bx + 30, by + 17); c.lineTo(bx - 32, by + 17); c.fill();
    c.beginPath(); c.moveTo(bx, by - 98); c.lineTo(bx + 42, by - 8); c.lineTo(bx, by - 8); c.moveTo(bx - 5, by - 80); c.lineTo(bx - 34, by - 8); c.lineTo(bx - 5, by - 8); c.fill();
  }
  // Variante sem letra: lua, galhos e um pássaro negro; nada de texto além do crédito.
  function noite(c, t) {
    const g = c.createLinearGradient(0, 0, 0, A); g.addColorStop(0, "#070b16"); g.addColorStop(.6, "#1c2c47"); g.addColorStop(1, "#3d5470"); c.fillStyle = g; c.fillRect(0, 0, L, A);
    for (let i = 0; i < 90; i++) { c.globalAlpha = .2 + .5 * Math.sin(t * .9 + i * 2.3) ** 2; c.fillStyle = "#fff"; c.fillRect(i * 233 % L, i * 61 % 420, 2.2, 2.2); }
    c.globalAlpha = 1; const h = c.createRadialGradient(840, 230, 120, 840, 230, 420); h.addColorStop(0, "#e9eef555"); h.addColorStop(1, "#e9eef500"); c.fillStyle = h; c.fillRect(0, 0, L, A);
    c.fillStyle = "#eef1ee"; c.beginPath(); c.arc(840, 230, 142, 0, 7); c.fill();
    c.fillStyle = "#d3dadd"; for (const [x, y, r] of [[-48, -40, 30], [36, 22, 40], [-26, 62, 20], [70, -58, 16]]) { c.beginPath(); c.arc(840 + x, 230 + y, r, 0, 7); c.fill(); }
    for (let n = 0; n < 3; n++) { c.fillStyle = ["#31465f", "#1f3048", "#101a2b"][n]; c.beginPath(); c.moveTo(0, A); for (let x = 0; x <= L; x += 16) c.lineTo(x, 470 + n * 62 - (44 - n * 8) * Math.sin(x / (210 - n * 40) + n * 2 + t * .012 * (n + 1)) - 16 * Math.sin(x / 57 + n)); c.lineTo(L, A); c.fill(); }
    c.strokeStyle = "#05080f"; c.lineCap = "round"; // galho no canto
    const ramo = (x, y, a, k, w) => { if (w < 1.4) return; const x2 = x + Math.cos(a) * k, y2 = y + Math.sin(a) * k; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke(); ramo(x2, y2, a - .34 + .012 * Math.sin(t + w), k * .78, w * .68); ramo(x2, y2, a + .42, k * .66, w * .6); };
    ramo(-30, 330, -.22, 150, 20);
    const p = (t + 2.2) / 31, x = -140 + p * 1600, y = 345 - 170 * Math.sin(p * Math.PI) + 14 * Math.sin(t * 1.5), q = Math.sin(t * .8), bate = Math.max(0, Math.min(1, (.55 - q) * 4)), b = .5 * (1 - bate) + bate * (.12 + .82 * Math.sin(t * 7.5));
    c.save(); c.translate(x, y); c.rotate(-.24 * Math.cos(p * Math.PI)); c.scale(1.5, 1.5); c.fillStyle = "#020308"; // pássaro
    const asa = (px, k, tras) => { // da base às penas da ponta; b > 0 é asa erguida
      const X = (d) => px - d * (tras ? .1 : .34) + (tras ? 14 : 0), Y = (d) => -6 - b * d * k + d * d * .0016 * b;
      c.beginPath(); c.moveTo(px + 17, -5); c.quadraticCurveTo(X(40) + 26, Y(46) - 3, X(100) + 9, Y(100));
      for (let n = 0; n < 5; n++) { const d = 104 - n * 13; c.lineTo(X(d) - 9 - n * 3.2, Y(d) + 2 + n * 2); c.lineTo(X(d - 7) - 3 - n * 3, Y(d - 7) + 2 + n * 2); }
      c.quadraticCurveTo(px - 30, Y(20) + 6, px - 19, 3); c.fill();
    };
    asa(12, .82, true);
    c.beginPath(); c.moveTo(62, -5); c.lineTo(49, -9.500); c.quadraticCurveTo(40, -17, 29, -11); c.quadraticCurveTo(4, -13, -28, -3); // bico, cabeça, dorso
    c.lineTo(-70, -7); c.lineTo(-66, -1); c.lineTo(-72, 4); c.lineTo(-65, 7); c.lineTo(-30, 5); c.quadraticCurveTo(4, 13, 30, 3); c.quadraticCurveTo(43, 0, 49, -4); c.fill();
    asa(8, 1, false);
    c.restore();
  }
  function linha(c, l, t, y, corpo, alfa) {
    c.font = `800 ${corpo}px "Avenir Next", "Familjen Grotesk", sans-serif`; c.textBaseline = "alphabetic"; c.lineJoin = "round";
    const texto = l.silabas.map((s) => s[0]).join(""), total = c.measureText(texto).width; let x = (L - total) / 2, antes = "";
    c.globalAlpha = alfa; c.strokeStyle = "#0b1430"; c.lineWidth = corpo / 5; c.strokeText(texto, x, y);
    c.fillStyle = "#fff"; c.fillText(texto, x, y);
    let ate = 0;
    for (const [s, ini, dur] of l.silabas) {
      const a = c.measureText(antes).width, b = c.measureText(antes + s).width; antes += s;
      const k = (t - l.em - ini * B) / (Math.min(dur, 1) * B); if (k > 0) ate = a + (b - a) * Math.min(1, k);
    }
    if (ate) { c.save(); c.beginPath(); c.rect(x, y - corpo * 1.1, ate, corpo * 1.5); c.clip(); c.fillStyle = "#ffc53d"; c.fillText(texto, x, y); c.restore(); }
    c.globalAlpha = 1;
  }
  function desenhar(c, t) {
    const ave = M.clipe === "passaro"; ave ? noite(c, t) : cenario(c, t);
    const abre = suave(t / .5) * (1 - suave((t - 3.2) / .5));
    if (abre > 0) {
      c.globalAlpha = abre; c.textAlign = "center"; c.fillStyle = "#fff"; c.font = `800 104px "Avenir Next", sans-serif`; c.fillText(ave ? M.titulo : "Acende a luz", ave ? 400 : L / 2, 250);
      c.font = `600 38px "Avenir Next", sans-serif`; c.fillText(ave ? M.canal : "Versão karaokê", ave ? 400 : L / 2, 312); c.textAlign = "left"; c.globalAlpha = 1;
    }
    if (ave) { // sem letra: só o crédito, no canto
      c.globalAlpha = suave((t - 3.8) / .6); c.fillStyle = "#fff"; c.font = `800 40px "Avenir Next", sans-serif`; c.fillText(M.titulo, 200, 580); c.font = `600 25px "Avenir Next", sans-serif`; c.fillText(M.canal, 200, 616); c.globalAlpha = 1; return;
    }
    const i = M.linhas.findLastIndex((l) => t >= l.em - 1.2); if (i < 0) return;
    const l = M.linhas[i], prox = M.linhas[i + 1], k = suave((t - l.em + 1.2) / .4), some = i === M.linhas.length - 1 ? 1 - suave((t - 28) / .6) : 1;
    linha(c, l, t, 566 + 36 * (1 - k), 74, k * some);
    if (prox) linha(c, prox, 0, 630, 38, .72 * k);
    for (let n = 0; n < 3; n++) { const falta = l.em - t; if (i || falta <= n * B) continue; c.fillStyle = "#ffc53d"; c.beginPath(); c.arc(L / 2 - 44 + (2 - n) * 44, 470, 13, 0, 7); c.fill(); }
  }
  window.__desenharClipe = desenhar;
  if (!window.YT) return;
  window.YT.Player = class extends window.YT.Player {
    constructor(alvo, op) {
      super(alvo, op); this.no.style.background = "#0d1f3d";
      const t = document.createElement("canvas"); t.width = L; t.height = A; t.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover"; this.no.append(t);
      const c = t.getContext("2d"), f = () => { if (this.no.isConnected || !this.visto) requestAnimationFrame(f); this.visto = this.no.isConnected; if (this.getDuration()) desenhar(c, this.getCurrentTime()); }; f();
    }
  };
})();
