// Browser test support: its own server, a headless Chrome, simulated microphone and player.
import { mkdirSync, rmSync } from "node:fs";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import { startServer } from "./server";

/** A player with YouTube's interface but a predictable clock: 60 s of "music". */
export const PLAYER = `(() => {
  class Player {
    constructor(target, { events }) {
      this.events = events; this.duration = 60; this.position = 0; this.since = 0; this.rate = 1; this.state = -1;
      const node = document.createElement("div"); node.style.cssText = "position:absolute;inset:0;background:#24506a"; target.replaceWith(node); this.node = node;
      window.__player = this;
      this.clock = setInterval(() => { if (this.state === 1 && this.getCurrentTime() >= this.duration) this.go(0); }, 50);
      setTimeout(() => this.events.onReady?.({ target: this }), 20);
    }
    go(state) { this.position = this.getCurrentTime(); this.since = performance.now(); this.state = state; this.events.onStateChange?.({ data: state }); }
    // Loading and seeking take time, as in the real player; __delays adjusts it per device.
    after(ms) { clearTimeout(this.pending); this.go(3); this.pending = setTimeout(() => this.go(1), ms); }
    getCurrentTime() { return Math.min(this.duration, this.position + (this.state === 1 ? (performance.now() - this.since) / 1000 * this.rate : 0)); }
    getDuration() { return this.duration; } getPlayerState() { return this.state; } setVolume(v) { this.volume = v; } mute() { this.muted = true; } unMute() { this.muted = false; }
    loadVideoById({ startSeconds = 0 }) { this.duration = window.__duration ?? 60; this.state = 3; this.position = startSeconds; this.rate = 1; this.after(window.__delays?.load ?? 150); }
    playVideo() { if (this.state !== 1) this.after(20); } pauseVideo() { clearTimeout(this.pending); this.go(2); } stopVideo() { clearTimeout(this.pending); this.go(5); }
    // Ad: the player says it is playing, but the music neither moves nor accepts seeking.
    ad(ms) { this.position = this.getCurrentTime(); this.rate = 0; this.advert = true; setTimeout(() => { this.advert = false; this.since = performance.now(); this.rate = 1; }, ms); }
    seekTo(s) { if (this.advert) return; const wasPlaying = this.state === 1; this.state = wasPlaying ? 3 : this.state; this.position = s; if (wasPlaying) this.after(window.__delays?.seek ?? 20); }
    setPlaybackRate(v) { if (this.advert) return; this.position = this.getCurrentTime(); this.since = performance.now(); this.rate = v; }
    stall(ms) { this.after(ms); }
    destroy() { clearInterval(this.clock); this.node.remove(); }
  }
  window.YT = { Player, PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } };
  window.onYouTubeIframeAPIReady?.();
})();`;

type Size = { width: number; height: number };
export const HEARD = /A TV está te ouvindo/;

export async function environment(name: string, port: number, root: string, onContext?: (ctx: BrowserContext, who: string) => Promise<unknown>, vars: Record<string, string> = {}) {
  const shots = `${root}/${name}`;
  rmSync(shots, { recursive: true, force: true });
  mkdirSync(shots, { recursive: true });
  const errors: string[] = [];
  let steps = 0, server: Awaited<ReturnType<typeof startServer>>;
  const start = async () => { server = await startServer(port, `${shots}/data`, { DIAGNOSTICS_KEY: "test-key", ...vars }); };
  await start();
  const base = `http://localhost:${port}`;
  const chrome = await chromium.launch({ channel: "chrome", headless: process.env.SHOW !== "1", args: [process.env.BLOCK_SOUND ? "--autoplay-policy=document-user-activation-required" : "--autoplay-policy=no-user-gesture-required"] });

  async function page(who: string, viewport: Size, phone: boolean) {
    const ctx = await chrome.newContext({ viewport, hasTouch: phone, isMobile: phone, bypassCSP: Boolean(onContext) });
    ctx.setDefaultTimeout(12_000);
    await ctx.route("https://www.youtube.com/iframe_api", (r) => r.fulfill({ contentType: "text/javascript", body: PLAYER }));
    // A tone made in the page plays the microphone: no system permission needed.
    await ctx.addInitScript(() => {
      if (!navigator.mediaDevices) return;
      navigator.mediaDevices.getUserMedia = async () => {
        const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(), d = a.createMediaStreamDestination();
        o.type = "sawtooth"; // rich in harmonics, like a voice; a pure tone would look like feedback
        g.gain.value = 0.05;
        o.connect(g).connect(d);
        o.start();
        await a.resume();
        // A short pulse with a known time, to measure how long the voice takes.
        Object.assign(window, { __tone: g, __osc: o, __pulse() {
          const t = a.currentTime + 0.05, p = a.createOscillator(), v = a.createGain();
          p.type = "sawtooth"; p.frequency.value = 700;
          v.gain.setValueAtTime(0.3, t); v.gain.setValueAtTime(0, t + 0.03);
          p.connect(v).connect(d); p.start(t); p.stop(t + 0.03);
          return performance.timeOrigin + performance.now() + (t - a.currentTime) * 1000;
        } });
        return d.stream;
      };
    });
    await onContext?.(ctx, who);
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
    p.on("console", (m) => { if (m.type() === "error" && m.location().url.startsWith(base) && !/WebSocket/.test(m.text())) errors.push(`${who}: ${m.text()}`); });
    return p;
  }

  const t = {
    base, errors, start, page,
    stop: () => server.stop(),
    ok(condition: unknown, what: string) { if (!condition) throw new Error(`failed: ${what}`); steps++; console.log(`ok  [${name}] ${what}`); },
    shot: (p: Page, n: string) => p.screenshot({ path: `${shots}/${n}.png` }),
    text: (p: Page, selector: string, x: string | RegExp, timeout = 12_000) => p.locator(selector).filter({ hasText: x }).first().waitFor({ timeout }),
    tab: (p: Page, n: "Stage" | "Songs" | "Queue") => p.click(`[data-tab=${n}]`),
    async tv(viewport: Size = { width: 1920, height: 1080 }) {
      const p = await page("TV", viewport, false);
      await p.goto(`${base}/tv`);
      await p.click("#open");
      await p.locator("#idle").waitFor();
      return { p, code: (await p.locator("#idle .code").textContent())! };
    },
    /** One more screen, in another home. */
    async tvElsewhere(code: string, who = "TV 2", viewport: Size = { width: 1280, height: 720 }) {
      const p = await page(who, viewport, false);
      await p.goto(`${base}/tv?room=${code}`);
      await p.click("#open");
      await p.locator("#opening").waitFor({ state: "hidden" });
      return p;
    },
    async person(n: string, code: string, viewport: Size = { width: 390, height: 844 }, far = false) {
      const p = await page(n, viewport, true);
      await p.goto(`${base}/s/${code}${far ? "" : "?t=tv"}`);
      await p.fill("#name", n);
      await p.click("#door .primary");
      await p.locator("#inside").waitFor();
      return p;
    },
    async request(p: Page, id: string) {
      await t.tab(p, "Songs");
      await p.fill("#q", `https://youtu.be/${id}`);
      await p.click("#search");
      await p.waitForFunction(() => (document.querySelector("#q") as HTMLInputElement).value === "");
    },
    toEnd: (tv: Page) => tv.evaluate(() => { const y = (window as any).__player; y.seekTo(y.getDuration() - 0.5); }),
    async run(f: () => Promise<void>) {
      try {
        await f();
        t.ok(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
        console.log(`    [${name}] ${steps} checks`);
      } catch (e) {
        console.error(`FAILED [${name}]`, String(e).slice(0, 500), errors);
        let i = 0;
        for (const c of chrome.contexts()) for (const p of c.pages()) {
          await t.shot(p, `failure-${i++}`).catch(() => {});
          console.error("   ", await p.evaluate(() => JSON.stringify([document.title, (window as any).oktavo?.()])).catch(() => "?"));
        }
        process.exitCode = 1;
      } finally { await chrome.close(); await server.stop(); }
    },
  };
  return t;
}
