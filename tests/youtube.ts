// Sync with the real YouTube player (needs internet). Run: bun tests/youtube.ts
// Against a published address: ADDRESS=https://… bun tests/youtube.ts
import { chromium, type Page } from "playwright-core";
import { startServer } from "./server";
const PORT = 4384, address = process.env.ADDRESS, base = address ?? `http://localhost:${PORT}`, storage = `${process.env.SHOTS ?? "/tmp"}/oktavo-youtube`;
const server = address ? null : await startServer(PORT, storage);
const chrome = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
const fresh = async (url: string) => { const p = await (await chrome.newContext({ viewport: { width: 960, height: 540 } })).newPage(); await p.goto(base + url); return p; };
const metrics = (p: Page) => p.evaluate(() => (window as any).oktavo?.());
const openScreen = async (p: Page, room = "") => { if (room) await p.goto(`${base}/tv?room=${room}`); await p.click("#open"); await p.locator("#opening").waitFor({ state: "hidden" }); return p; };
/** Difference between two screens read at the same instant, median of 15 readings. */
async function difference(a: Page, b: Page) {
  const v: number[] = [];
  const zero = (p: Page) => p.evaluate(() => performance.timeOrigin + performance.now() - (window as any).oktavo().position * 1000);
  for (let i = 0; i < 15; i++) { const [x, y] = await Promise.all([zero(a), zero(b)]); v.push(y - x); await Bun.sleep(100); }
  return Math.round(v.sort((x, y) => x - y)[7]!);
}
try {
  const tv = await openScreen(await fresh("/tv"));
  const code = (await tv.locator("#idle .code").textContent())!;
  const elsewhere = await openScreen(await fresh(`/tv?room=${code}`));
  const ana = await fresh(`/s/${code}?t=tv`);
  await ana.setViewportSize({ width: 390, height: 844 });
  await ana.fill("#name", "Ana"); await ana.click("#door .primary"); await ana.click("[data-tab=Songs]");
  await ana.fill("#q", process.env.VIDEO ?? "https://youtu.be/aqz-KE-bpKQ"); await ana.click("#search"); await Bun.sleep(5000);
  await ana.click("[data-tab=Stage]"); await ana.click("#noMic");
  await tv.waitForFunction(() => (window as any).oktavo().position > 1, null, { timeout: 15_000 });
  await Bun.sleep(3000);
  console.log("starting together:", await difference(tv, elsewhere), "ms");
  const late = await openScreen(await fresh(`/tv?room=${code}`)), t0 = Date.now();
  while (Date.now() - t0 < 15_000) { const m = await metrics(late); if (m?.drift !== null && Math.abs(m.drift) < 60) break; await Bun.sleep(100); }
  console.log("joined midway: aligned in", (Date.now() - t0) / 1000, "s;", await difference(tv, late), "ms");
  await ana.click("#pause", { force: true }); await Bun.sleep(2500);
  console.log("pause:", (await metrics(tv)).position.toFixed(2), (await metrics(elsewhere)).position.toFixed(2), (await metrics(late)).position.toFixed(2));
  await ana.click("#pause", { force: true }); await Bun.sleep(5000);
  console.log("resumed:", await difference(tv, elsewhere), "ms and", await difference(tv, late), "ms");
} catch (e) {
  console.log("FAILED", String(e).slice(0, 300));
  for (const c of chrome.contexts()) for (const p of c.pages()) console.log(await p.evaluate(() => [document.title, JSON.stringify((window as any).oktavo?.()), document.querySelector("iframe")?.src?.slice(0, 80)]).catch(() => "?"));
  await chrome.contexts()[0]?.pages()[0]?.screenshot({ path: `${process.env.SHOTS ?? "/tmp"}/yt-failure.png` });
  process.exitCode = 1;
} finally { await chrome.close(); await server?.stop(); }
