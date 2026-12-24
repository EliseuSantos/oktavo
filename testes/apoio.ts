// Apoio dos testes em navegador: servidor próprio, Chrome sem janela, microfone e player simulados.
import { mkdirSync, rmSync } from "node:fs";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

/** Player com a mesma interface do YouTube, mas com relógio previsível: 60 s de "música". */
export const PLAYER = `(() => {
  class Player {
    constructor(alvo, { events }) {
      this.ev = events; this.dur = 60; this.pos = 0; this.t = 0; this.vel = 1; this.estado = -1;
      const f = document.createElement("div"); f.style.cssText = "position:absolute;inset:0;background:#24506a"; alvo.replaceWith(f); this.no = f;
      window.__player = this;
      this.relogio = setInterval(() => { if (this.estado === 1 && this.getCurrentTime() >= this.dur) this.ir(0); }, 50);
      setTimeout(() => this.ev.onReady?.({ target: this }), 20);
    }
    ir(estado) { this.pos = this.getCurrentTime(); this.t = performance.now(); this.estado = estado; this.ev.onStateChange?.({ data: estado }); }
    // Carregar e saltar demoram, como no player de verdade; __demora ajusta por aparelho.
    depois(ms) { clearTimeout(this.espera); this.ir(3); this.espera = setTimeout(() => this.ir(1), ms); }
    getCurrentTime() { return Math.min(this.dur, this.pos + (this.estado === 1 ? (performance.now() - this.t) / 1000 * this.vel : 0)); }
    getDuration() { return this.dur; } getPlayerState() { return this.estado; } setVolume(v) { this.volume = v; } mute() { this.mudo = true; } unMute() { this.mudo = false; }
    loadVideoById({ startSeconds = 0 }) { this.dur = window.__dur ?? 60; this.estado = 3; this.pos = startSeconds; this.vel = 1; this.depois(window.__demora?.carga ?? 150); }
    playVideo() { if (this.estado !== 1) this.depois(20); } pauseVideo() { clearTimeout(this.espera); this.ir(2); } stopVideo() { clearTimeout(this.espera); this.ir(5); }
    // Anúncio: o player diz que toca, mas a música não anda nem aceita salto.
    anuncio(ms) { this.pos = this.getCurrentTime(); this.vel = 0; this.propaganda = true; setTimeout(() => { this.propaganda = false; this.t = performance.now(); this.vel = 1; }, ms); }
    seekTo(s) { if (this.propaganda) return; const tocava = this.estado === 1; this.estado = tocava ? 3 : this.estado; this.pos = s; if (tocava) this.depois(window.__demora?.salto ?? 20); }
    setPlaybackRate(v) { if (this.propaganda) return; this.pos = this.getCurrentTime(); this.t = performance.now(); this.vel = v; }
    travar(ms) { this.depois(ms); }
    destroy() { clearInterval(this.relogio); this.no.remove(); }
  }
  window.YT = { Player, PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } };
  window.onYouTubeIframeAPIReady?.();
})();`;

export async function ambiente(nome: string, porta: number, raiz: string, aoCriar?: (ctx: BrowserContext, quem: string) => Promise<unknown>) {
  const fotos = `${raiz}/${nome}`, base = `http://localhost:${porta}`;
  rmSync(fotos, { recursive: true, force: true });
  mkdirSync(fotos, { recursive: true });
  const erros: string[] = [];
  let passos = 0, servidor: ReturnType<typeof Bun.spawn>, chrome: Browser;

  async function subir() {
    servidor = Bun.spawn([process.execPath, "src/server.ts"], { env: { ...process.env, PORT: String(porta), DADOS: `${fotos}/dados` }, stdout: "ignore", stderr: "inherit" });
    for (let i = 0; i < 80; i++) { if (await fetch(base).then((r) => r.ok, () => false)) return; await Bun.sleep(50); }
    throw new Error("servidor não subiu");
  }
  await subir();
  chrome = await chromium.launch({ channel: "chrome", headless: process.env.VER !== "1", args: [process.env.SOM_BLOQUEADO ? "--autoplay-policy=document-user-activation-required" : "--autoplay-policy=no-user-gesture-required"] });

  async function pagina(quem: string, viewport: { width: number; height: number }, celular: boolean) {
    const ctx = await chrome.newContext({ viewport, hasTouch: celular, isMobile: celular, bypassCSP: Boolean(aoCriar) });
    ctx.setDefaultTimeout(12_000);
    await ctx.route("https://www.youtube.com/iframe_api", (r) => r.fulfill({ contentType: "text/javascript", body: PLAYER }));
    // Um tom gerado na página faz o papel do microfone: não depende de permissão do sistema.
    await ctx.addInitScript(() => {
      if (!navigator.mediaDevices) return;
      navigator.mediaDevices.getUserMedia = async () => {
        const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(), d = a.createMediaStreamDestination();
        o.type = "sawtooth"; // rico em harmônicos, como a voz; um tom puro pareceria microfonia
        g.gain.value = 0.05;
        o.connect(g).connect(d);
        o.start();
        await a.resume();
        // Pulso curto com hora marcada, para medir quanto a voz demora.
        Object.assign(window, { __tom: g, __osc: o, __pulso() {
          const t = a.currentTime + 0.05, p = a.createOscillator(), v = a.createGain();
          p.type = "sawtooth"; p.frequency.value = 700;
          v.gain.setValueAtTime(0.3, t); v.gain.setValueAtTime(0, t + 0.03);
          p.connect(v).connect(d); p.start(t); p.stop(t + 0.03);
          return performance.timeOrigin + performance.now() + (t - a.currentTime) * 1000;
        } });
        return d.stream;
      };
    });
    await aoCriar?.(ctx, quem);
    const p = await ctx.newPage();
    p.on("pageerror", (e) => erros.push(`${quem}: ${e.message}`));
    p.on("console", (m) => { if (m.type() === "error" && m.location().url.startsWith(base) && !/WebSocket/.test(m.text())) erros.push(`${quem}: ${m.text()}`); });
    return p;
  }

  /** Rede ruim entre o celular e o servidor: atraso que oscila e, quando pedido, uma parada. */
  const rede = { base: 0, oscila: 0, paradaAte: 0 };
  function redeRuim(portaRuim: number) {
    type Lado = { outro?: any; fila: Uint8Array[]; hora: number; pendente: Uint8Array };
    const juntar = (a: Uint8Array, b: Uint8Array) => { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
    const escoar = (s: any) => { const n = s.write(s.data.pendente); s.data.pendente = s.data.pendente.slice(Math.max(0, n)); };
    const passar = (s: any, d: Uint8Array) => {
      const copia = new Uint8Array(d), l: Lado = s.data;
      l.hora = Math.max(l.hora, rede.paradaAte, Date.now() + rede.base + Math.random() * rede.oscila);
      setTimeout(() => { if (!l.outro) return; l.outro.data.pendente = juntar(l.outro.data.pendente, copia); escoar(l.outro); }, l.hora - Date.now());
    };
    const novo = (): Lado => ({ fila: [], hora: 0, pendente: new Uint8Array(0) });
    const ouvinte = Bun.listen<Lado>({
      hostname: "localhost", port: portaRuim,
      socket: {
        async open(s) {
          s.data = novo();
          const o = await Bun.connect<Lado>({ hostname: "localhost", port: porta, data: { ...novo(), outro: s }, socket: { data: passar, drain: escoar, close: () => void s.end() } });
          for (const d of s.data.fila) passar({ data: { ...s.data, outro: o } }, d);
          s.data.outro = o;
        },
        data(s, d) { if (s.data.outro) passar(s, d); else s.data.fila.push(new Uint8Array(d)); },
        drain: escoar, close(s) { s.data.outro?.end(); },
      },
    });
    t.baseCelular = `http://localhost:${portaRuim}`;
    return { rede, fechar: () => ouvinte.stop(true) };
  }

  const t = {
    base, baseCelular: base, redeRuim, erros, subir, pagina,
    derrubar: async () => { servidor.kill("SIGTERM"); await servidor.exited; },
    ok(cond: unknown, oque: string) { if (!cond) throw new Error(`falhou: ${oque}`); passos++; console.log(`ok  [${nome}] ${oque}`); },
    foto: (p: Page, n: string) => p.screenshot({ path: `${fotos}/${n}.png` }),
    texto: (p: Page, sel: string, x: string | RegExp, timeout = 12_000) => p.locator(sel).filter({ hasText: x }).first().waitFor({ timeout }),
    aba: (p: Page, n: string) => p.click(`[data-aba=${n}]`),
    async tv(viewport = { width: 1920, height: 1080 }) {
      const p = await pagina("TV", viewport, false);
      await p.goto(`${base}/tv`);
      await p.click("#abrir");
      await p.locator("#espera").waitFor();
      return { p, codigo: (await p.locator("#espera .sigla").textContent())! };
    },
    async tvDeOutraCasa(codigo: string) {
      const p = await pagina("TV 2", { width: 1280, height: 720 }, false);
      await p.goto(`${base}/tv?sala=${codigo}`);
      await p.click("#abrir");
      await p.locator("#abertura").waitFor({ state: "hidden" });
      return p;
    },
    async pessoa(n: string, codigo: string, viewport = { width: 390, height: 844 }, longe = false) {
      const p = await pagina(n, viewport, true);
      await p.goto(`${t.baseCelular}/s/${codigo}${longe ? "" : "?t=tv"}`);
      await p.fill("#nome", n);
      await p.click("#porta button");
      await p.locator("#dentro").waitFor();
      return p;
    },
    async pedir(p: Page, id: string) {
      await t.aba(p, "Musicas");
      await p.fill("#q", `https://youtu.be/${id}`);
      await p.click("#buscar");
      await p.waitForFunction(() => (document.querySelector("#q") as HTMLInputElement).value === "");
    },
    irAoFim: (tv: Page) => tv.evaluate(() => { const y = (window as any).__player; y.seekTo(y.getDuration() - 0.5); }),
    async rodar(f: () => Promise<void>) {
      try {
        await f();
        t.ok(erros.length === 0, `sem erros de página${erros.length ? `: ${erros.join(" | ")}` : ""}`);
        console.log(`    [${nome}] ${passos} verificações`);
      } catch (e) {
        console.error(`FALHOU [${nome}]`, String(e).slice(0, 500), erros);
        let i = 0;
        for (const c of chrome.contexts()) for (const p of c.pages()) {
          await t.foto(p, `falha-${i++}`).catch(() => {});
          console.error("   ", await p.evaluate(() => JSON.stringify([document.title, (window as any).oktavo?.()])).catch(() => "?"));
        }
        process.exitCode = 1;
      } finally { await chrome.close(); servidor.kill(); }
    },
  };
  return t;
}
