export const $ = (id) => document.getElementById(id);

/** Cria elementos sempre com textContent: nomes e títulos vêm de outras pessoas. */
export function el(tag, props = {}, ...filhos) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...filhos.filter((f) => f != null));
  return n;
}

/** A festa em que este aparelho está. Sobrevive a recarregar, fechar a aba e voltar pelo início; vale por 6 horas. */
export const festa = {
  ler(qual) {
    const f = JSON.parse(localStorage.getItem(`oktavo.${qual}`) ?? "null");
    return f && Date.now() - f.em < 6 * 3600_000 ? f : null;
  },
  guardar(qual, dados) { localStorage.setItem(`oktavo.${qual}`, JSON.stringify({ ...dados, em: Date.now() })); },
  largar(qual) { localStorage.removeItem(`oktavo.${qual}`); },
};

/** Chama ao fim de cada toque, ou a cada tecla. No iPhone só o fim do toque libera o som. */
export function aoTocar(fn) { for (const t of ["pointerup", "touchend", "click", "keydown"]) addEventListener(t, fn, { capture: true, passive: true }); }

/** iPhone: "playback" faz a voz tocar mesmo com o botão de silencioso; "play-and-record" é o que deixa abrir o microfone. */
export function sessaoDeSom(tipo) { try { if (navigator.audioSession) navigator.audioSession.type = tipo; } catch { /* sem suporte */ } }

export const nota = (n) => n.toFixed(1).replace(".", ",");

/** Smart TVs share one slow thread between the page, YouTube and the voice packets. */
export const isTv = /Web0S|webOS|Tizen|SMART-TV|SmartTV|BRAVIA|Android TV|GoogleTV|AFT/i.test(navigator.userAgent);

/** Calor da plateia: cada reação esquenta, o silêncio esfria. */
export function medidor() {
  let calor = 0;
  setInterval(() => (calor = Math.max(0, calor - 0.02)), 160);
  return { esquentar: () => (calor = Math.min(1, calor + 0.18)), nivel: () => calor, zerar: () => (calor = 0) };
}

// Reações desenhadas para o Oktavo. São textos fixos daqui, nunca de outras pessoas.
export const REACOES = {
  fogo: ["Fogo", '<path fill="#ff5a47" d="M25 3c2 9 14 14 14 27a15 15 0 0 1-30 0c0-7 4-11 7-16 1 4 3 6 5 6 2-5 1-11 4-17z"/><path fill="#ffe9e1" d="M24 25c1 5 7 7 7 13a7 7 0 0 1-14 0c0-5 5-8 7-13z"/>'],
  amei: ["Amei", '<path fill="#ff9f95" d="M24 43C10 33 4 26 4 17a10.500 10.500 0 0 1 20-4.500A10.500 10.500 0 0 1 44 17c0 9-6 16-20 26z"/><path fill="none" stroke="#ffe9e1" stroke-width="4" stroke-linecap="round" d="M11 18a5 5 0 0 1 5-6"/>'],
  arrasou: ["Arrasou", '<path fill="#ffe9e1" stroke="#ffe9e1" stroke-width="4" stroke-linejoin="round" d="M24 6l5.500 11.500 12.500 1.700-9.200 8.700 2.300 12.500L24 34.300l-11.100 6.100 2.300-12.500L6 19.200l12.500-1.700z"/><path fill="#edbcb7" d="M24 4v30.300l11.100 6.100-2.300-12.500 9.200-8.700-12.500-1.700z"/>'],
  ri: ["Ri", '<circle cx="24" cy="24" r="20" fill="#ffe9e1"/><path fill="none" stroke="#360b1a" stroke-width="3.500" stroke-linecap="round" d="M11 19q4.500-5.500 9 0M28 19q4.500-5.500 9 0"/><path fill="#360b1a" d="M12 25h24a12 12 0 0 1-24 0z"/><path fill="#ff5a47" d="M17 34.700a8 5.500 0 0 1 14 0 12 12 0 0 1-14 0z"/>'],
  bis: ["Bis", '<path fill="none" stroke="#ff9f95" stroke-width="6" stroke-linecap="round" d="M36 12A17 17 0 1 0 41 25"/><path fill="#ff9f95" d="M42 3v16H26z"/><path fill="#ff5a47" stroke="#ff5a47" stroke-width="3" stroke-linejoin="round" d="M20 18l11 6.500L20 31z"/>'],
};
export function icone(tipo) {
  const n = el("span", { className: "icone" });
  n.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${REACOES[tipo][1]}</svg>`;
  return n;
}

// Emblemas: cada pessoa escolhe um. A cor é a gelatina do refletor dela, usada na voz e na luz da plateia.
const [AMBAR, ROSA, LILAS, ANIL, AGUA, CREME] = ["#ffb45c", "#ff9fb0", "#c9a7ff", "#9db8ff", "#8fdccb", "#ffe9e1"];
export const SELOS = [
  ["Lua", AMBAR, '<path d="M30 11a14 14 0 1 0 7 19 11.500 11.500 0 0 1-7-19z"/>'],
  ["Leque", ROSA, '<path d="M24 37 8 21a22.600 22.600 0 0 1 32 0z"/><path class="v" d="M24 37 15 16M24 37V14M24 37l9-21"/>'],
  ["Raio", LILAS, '<path d="M28 8 13 27h9l-3 13 16-20h-9z"/>'],
  ["Disco", ANIL, '<circle cx="24" cy="24" r="19"/><path class="v" d="M24 11.500A12.500 12.500 0 0 1 36.500 24M24 36.500A12.500 12.500 0 0 1 11.500 24M24 7.500A16.500 16.500 0 0 1 40.500 24M24 40.500A16.500 16.500 0 0 1 7.500 24"/><circle class="f" cx="24" cy="24" r="7"/><circle cx="24" cy="24" r="1.800"/>'],
  ["Flor", AGUA, '<g><circle cx="24" cy="15" r="6.500"/><circle cx="32.600" cy="21.200" r="6.500"/><circle cx="29.300" cy="31.300" r="6.500"/><circle cx="18.700" cy="31.300" r="6.500"/><circle cx="15.400" cy="21.200" r="6.500"/></g><circle class="f" cx="24" cy="24" r="4.200"/>'],
  ["Cartola", CREME, '<path d="M15 10h18l-2 20h8v5H9v-5h8z"/><path class="v" d="M17 25h14"/>'],
  ["Coroa", AMBAR, '<path d="M9 35V16l8.500 7L24 11l6.500 12 8.500-7v19z"/><path class="v" d="M9 30.500h30"/>'],
  ["Máscara", ROSA, '<path d="M8 15c6-2 11-2 16 1.500C29 13 34 13 40 15c0 11-4 18-10.500 18-3.500 0-4-3.500-5.500-3.500S22 33 18.500 33C12 33 8 26 8 15z"/><path class="f" d="M13 21.500q4.500-3 8 1-4.500 2.800-8-1zM35 21.500q-4.500-3-8 1 4.500 2.800 8-1z"/>'],
  ["Gato", LILAS, '<path d="M10 10l9 6q5-1.400 10 0l9-6v16a14 12 0 0 1-28 0z"/><path class="f" d="M16 24q3-3 6 0-3 3-6 0zM26 24q3-3 6 0-3 3-6 0z"/>'],
  ["Taça", ANIL, '<path d="M9 11h30L26 27v8h6v4H16v-4h6v-8z"/><path class="v" d="M16 16h16"/>'],
  ["Cereja", AGUA, '<circle cx="16" cy="32" r="7"/><circle cx="32" cy="31" r="7"/><path d="M29 9c4-2 9-1 12 3-4 3-9 2-12-3z"/><path class="t" d="M16 26C17 18 21 12 29 9c0 6 1 11 3 16"/>'],
  ["Sol", CREME, '<circle cx="24" cy="24" r="7.500"/><path class="t" d="M24 8v4M24 36v4M8 24h4M36 24h4M12.700 12.700l2.800 2.800M32.500 32.500l2.800 2.800M35.300 12.700l-2.800 2.800M15.500 32.500l-2.800 2.800"/>'],
];
/** O servidor manda o número do emblema ou, com foto, "emblema|sala/pessoa?versão". */
export function lerRosto(r) { const [i, foto] = String(r ?? 0).split("|"); return { i: Number(i), foto: foto ? `/foto/${foto}` : null }; }
export const corDo = (r) => (SELOS[lerRosto(r).i] ?? SELOS[0])[1];
/** O desenho do emblema em SVG. As classes internas viram atributos, para servir também de imagem no cartaz. */
export function seloSvg(i) {
  const [, cor, traco] = SELOS[i] ?? SELOS[0];
  const pronto = traco.replaceAll('class="f"', `fill="${cor}"`).replaceAll('class="v"', `fill="none" stroke="${cor}" stroke-width="2.200"`)
    .replaceAll('class="t"', 'fill="none" stroke="#2a0510" stroke-width="3" stroke-linecap="round"');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="${cor}"/><g fill="#2a0510" transform="translate(4.300 4.300) scale(.82)">${pronto}</g></svg>`;
}
export function selo(r, _, __, foto = lerRosto(r).foto) {
  const n = el("span", { className: "selo" });
  n.innerHTML = seloSvg(lerRosto(r).i); // desenho fixo daqui
  // O emblema fica por baixo: se a foto falhar, é ele que aparece.
  if (foto) { n.style.setProperty("--gel", corDo(r)); n.append(el("img", { src: foto, alt: "", onerror: (ev) => ev.target.remove() })); }
  return n;
}
/** Troca os emblemas de uma caixa só quando mudam. */
export function porSelos(caixa, lista) {
  const chave = lista.join();
  if (caixa.dataset.selos === chave) return;
  caixa.dataset.selos = chave;
  caixa.replaceChildren(...lista.map(selo));
}

let faixa = 0;
/** A reação sobe na tela com o nome de quem mandou. */
export function voar(caixa, { tipo, nome, selo: s }) {
  if (!REACOES[tipo] || caixa.querySelectorAll(".voa").length > 24) return;
  const n = el("span", { className: "voa", ariaHidden: "true", onanimationend: () => n.remove() }, icone(tipo), el("b", { textContent: nome }));
  // Sobem pelos lados, alternando, para não cobrir a letra no meio da tela.
  const f = faixa++ % 4;
  n.style[f % 2 ? "right" : "left"] = `${f < 2 ? 1.5 : 4}%`;
  n.style.setProperty("--gel", corDo(s));
  caixa.append(n);
}

/** Fita de voz: uma faixa de cor por microfone, que ondula com o som. `ler` devolve [{ id, nivel, cor }]. */
export function fita(tela, ler) {
  const c = tela.getContext("2d"), historias = new Map(), quieto = matchMedia("(prefers-reduced-motion: reduce)");
  const N = 28;
  let amostra = 0, fase = 0, antes = 0;
  const passo = (h) => {
    requestAnimationFrame(passo);
    const larg = tela.clientWidth, alt = tela.clientHeight;
    if (isTv && h - antes < 60) return; // about 15 fps is enough across the room
    const dt = Math.min(80, h - antes);
    antes = h;
    if (!larg || document.hidden) return;
    const vozes = ler(), dpr = isTv ? 1 : Math.min(2, devicePixelRatio), steps = isTv ? 24 : 60;
    if (tela.width !== Math.round(larg * dpr) || tela.height !== Math.round(alt * dpr)) { tela.width = Math.round(larg * dpr); tela.height = Math.round(alt * dpr); }
    if (!quieto.matches) fase += dt / 1000;
    const nova = h - amostra > 40;
    if (nova) amostra = h;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, larg, alt);
    vozes.forEach(({ id, nivel, cor }, v) => {
      const hist = historias.get(id) ?? historias.set(id, new Float32Array(N)).get(id);
      if (nova) {
        const db = 20 * Math.log10(Math.max(nivel, 1e-5)), alvo = Math.max(0, Math.min(1, (db + 55) / 45)); // escala de ouvido: fala baixa também aparece
        hist.copyWithin(1, 0);
        hist[0] = hist[1] + (alvo - hist[1]) * 0.6;
      }
      const forca = (u) => { const p = Math.abs(u) * (N - 1), i = Math.floor(p), a = hist[i], b = hist[Math.min(N - 1, i + 1)]; return (0.03 + 0.97 * (a + (b - a) * (p - i))) * (1 - u * u) ** 1.2; };
      c.fillStyle = cor;
      for (const [k, w, giro, opaca] of [[5.2, 3.1, 0, 0.95], [7.7, -2.3, 2.1, 0.5], [3.6, 1.7, 4.2, 0.28]]) {
        const y = (u, d, m) => alt / 2 + Math.sin(u * k + fase * w + giro + v * 1.6 + d) * forca(u) * alt * 0.46 * m;
        c.globalAlpha = opaca;
        c.beginPath();
        for (let i = 0; i <= steps; i++) { const u = (i * 2) / steps - 1; c.lineTo(((u + 1) / 2) * larg, y(u, 0, 1) - 0.8); }
        for (let i = steps; i >= 0; i--) { const u = (i * 2) / steps - 1; c.lineTo(((u + 1) / 2) * larg, y(u, 0.9, 0.55) + 0.8); }
        c.fill();
      }
    });
    c.globalAlpha = 1;
    for (const id of historias.keys()) if (!vozes.some((x) => x.id === id)) historias.delete(id);
  };
  requestAnimationFrame(passo);
}

/** Pétalas jogadas no palco: a plateia aplaude quem arrasou. */
export function petalas(caixa, quantas) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const tela = el("canvas", { className: "petalas", ariaHidden: "true" });
  caixa.prepend(tela);
  const L = (tela.width = caixa.clientWidth), A = (tela.height = caixa.clientHeight), c = tela.getContext("2d"), cores = ["#a51d3c", "#ff5a47", "#e88f92", "#c22b4a"];
  const p = Array.from({ length: quantas }, (_, i) => ({ x: Math.random() * L, y: -A * (0.05 + Math.random() * 0.9), v: A * (0.2 + Math.random() * 0.16), r: A * (0.011 + Math.random() * 0.014), g: Math.random() * 7, s: 1 + Math.random() * 2, cor: cores[i % 4] }));
  let antes = performance.now();
  const passo = (h) => {
    if (!tela.isConnected || caixa.hidden) return tela.remove();
    const dt = Math.min(0.05, (h - antes) / 1000);
    antes = h;
    c.clearRect(0, 0, L, A);
    let vivas = 0;
    for (const f of p) {
      f.y += f.v * dt; f.g += f.s * dt;
      if (f.y > A + 40) continue;
      vivas++;
      c.setTransform(Math.cos(f.g), Math.sin(f.g), -Math.sin(f.g) * Math.cos(f.g * 1.3), Math.cos(f.g) * Math.cos(f.g * 1.3), f.x + Math.sin(f.g * 0.9) * f.r * 4, f.y);
      c.fillStyle = f.cor;
      c.beginPath(); c.moveTo(0, -f.r); c.bezierCurveTo(f.r * 1.5, -f.r * 0.9, f.r, f.r * 1.1, 0, f.r * 1.2); c.bezierCurveTo(-f.r, f.r * 1.1, -f.r * 1.5, -f.r * 0.9, 0, -f.r); c.fill();
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    vivas ? requestAnimationFrame(passo) : tela.remove();
  };
  requestAnimationFrame(passo);
}

/** Impede a tela de apagar enquanto a festa está à vista. */
export function manterAcesa() {
  let trava = null;
  const pedir = async () => {
    if (document.visibilityState !== "visible" || (trava && !trava.released)) return;
    try { trava = await navigator.wakeLock?.request("screen"); } catch { /* bateria fraca ou sem suporte */ }
  };
  document.addEventListener("visibilitychange", pedir);
  pedir();
}

/** Só redesenha quando os dados mudam: preserva foco, rolagem e leitor de tela. */
const pintado = new Map();
export function pintar(id, dados, itens) {
  const chave = JSON.stringify(dados);
  if (pintado.get(id) === chave) return;
  pintado.set(id, chave);
  const caixa = $(id), foco = caixa.contains(document.activeElement) ? document.activeElement.ariaLabel : null;
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const antes = new Map([...caixa.children].filter((n) => n.id).map((n) => [n.id, n.getBoundingClientRect()]));
  caixa.replaceChildren(...itens());
  // Quem já estava desliza para o lugar novo; só quem chegou agora entra em cena.
  for (const n of caixa.children) {
    const a = n.id && antes.get(n.id);
    if (!a) { if (n.id && antes.size && !quieto) n.animate({ opacity: [0, 1], transform: ["translateY(14px)", "none"] }, { duration: 360, easing: "cubic-bezier(.16,1,.3,1)" }); continue; }
    n.style.animation = "none";
    const d = n.getBoundingClientRect(), x = a.left - d.left, y = a.top - d.top;
    if (a.width && d.width && (x || y) && !quieto) n.animate({ transform: [`translate(${x}px, ${y}px)`, "none"] }, { duration: 480, easing: "cubic-bezier(.16,1,.3,1)" });
  }
  if (foco) [...caixa.querySelectorAll("button")].find((b) => b.ariaLabel === foco)?.focus();
}

/** WebSocket que volta sozinho e se reapresenta ao servidor. */
export function conectar(apresentar, aoReceber) {
  let ws, espera = 500, parado = false;
  // Relógio do servidor, estimado pela resposta mais rápida entre as últimas.
  let pings = [], renovar = false;
  const ping = () => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ t: "ping", t0: Date.now() }));
  const pong = ({ t0, s }) => {
    const t1 = Date.now();
    if (renovar) { pings = []; renovar = false; } // o relógio pode ter mudado enquanto o aparelho dormia
    pings = [...pings, { rtt: t1 - t0, dif: s - (t0 + t1) / 2 }].slice(-12);
  };
  setInterval(ping, 5000);
  const acertar = () => { for (let i = 0; i < 5; i++) setTimeout(() => ws && ping(), i * 200); };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { renovar = true; acertar(); } });
  const abrir = () => {
    ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    ws.binaryType = "arraybuffer";
    ws.onopen = () => { espera = 500; ws.send(JSON.stringify(apresentar())); acertar(); };
    ws.onmessage = (e) => {
      if (typeof e.data !== "string") return aoReceber({ t: "som", dados: e.data });
      const m = JSON.parse(e.data);
      m.t === "pong" ? pong(m) : aoReceber(m);
    };
    ws.onclose = () => { if (!parado) aoReceber({ t: "caiu" }); if (!parado) setTimeout(abrir, (espera = Math.min(espera * 2, 8000))); };
  };
  abrir();
  return {
    certo: () => pings.length > 0,
    agora: () => Date.now() + (pings.length ? pings.reduce((a, b) => (b.rtt < a.rtt ? b : a)).dif : 0),
    enviar(m) {
      if (ws.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(m));
      return true;
    },
    enviarSom(pacote) {
      if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 3000) ws.send(pacote);
    },
    parar() { parado = true; ws.close(); },
  };
}
