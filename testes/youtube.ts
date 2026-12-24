// Sincronia com o player de verdade do YouTube (precisa de internet). Rodar: bun run youtube
// No endereço publicado: ENDERECO=https://oktavo.eliseu.dev bun run youtube
import { chromium, type Page } from "playwright-core";
const PORTA = 4384, publico = process.env.ENDERECO, base = publico ?? `http://localhost:${PORTA}`, dados = `${process.env.FOTOS ?? "/tmp"}/oktavo-youtube`;
const servidor = publico ? null : Bun.spawn([process.execPath, "src/server.ts"], { env: { ...process.env, PORT: String(PORTA), DADOS: dados }, stdout: "ignore" });
for (let i = 0; i < 80; i++) { if (await fetch(base).then((r) => r.ok, () => false)) break; await Bun.sleep(50); }
const chrome = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
const nova = async (url: string) => { const p = await (await chrome.newContext({ viewport: { width: 960, height: 540 } })).newPage(); await p.goto(base + url); return p; };
const med = (p: Page) => p.evaluate(() => (window as any).oktavo?.());
const cheia = async (p: Page, sala = "") => { if (sala) await p.goto(`${base}/tv?sala=${sala}`); await p.click("#abrir"); await p.locator("#abertura").waitFor({ state: "hidden" }); return p; };
/** Diferença entre duas telas lidas no mesmo instante, mediana de 15 leituras. */
async function dif(a: Page, b: Page) {
  const v: number[] = [];
  const zero = (p: Page) => p.evaluate(() => performance.timeOrigin + performance.now() - (window as any).oktavo().pos * 1000);
  for (let i = 0; i < 15; i++) { const [x, y] = await Promise.all([zero(a), zero(b)]); v.push(y - x); await Bun.sleep(100); }
  return Math.round(v.sort((x, y) => x - y)[7]!);
}
try {
  const tv = await cheia(await nova("/tv"));
  const codigo = (await tv.locator("#espera .sigla").textContent())!;
  const casa = await cheia(await nova(`/tv?sala=${codigo}`));
  const ana = await nova(`/s/${codigo}?t=tv`);
  await ana.setViewportSize({ width: 390, height: 844 });
  await ana.fill("#nome", "Ana"); await ana.click("#porta button"); await ana.click("[data-aba=Musicas]");
  await ana.fill("#q", process.env.VIDEO ?? "https://youtu.be/aqz-KE-bpKQ"); await ana.click("#buscar"); await Bun.sleep(5000);
  await ana.click("[data-aba=Palco]"); await ana.click("#semMic");
  await tv.waitForFunction(() => (window as any).oktavo().pos > 1, null, { timeout: 15_000 });
  await Bun.sleep(3000);
  console.log("início junto:", await dif(tv, casa), "ms");
  const tarde = await cheia(await nova(`/tv?sala=${codigo}`)), t0 = Date.now();
  while (Date.now() - t0 < 15_000) { const m = await med(tarde); if (m?.desvio !== null && Math.abs(m.desvio) < 60) break; await Bun.sleep(100); }
  console.log("entrou no meio: alinhou em", (Date.now() - t0) / 1000, "s;", await dif(tv, tarde), "ms");
  await ana.click("#pausar", { force: true }); await Bun.sleep(2500);
  console.log("pausa:", (await med(tv)).pos.toFixed(2), (await med(casa)).pos.toFixed(2), (await med(tarde)).pos.toFixed(2));
  await ana.click("#pausar", { force: true }); await Bun.sleep(5000);
  console.log("retomada:", await dif(tv, casa), "ms e", await dif(tv, tarde), "ms");
} catch (e) {
  console.log("FALHOU", String(e).slice(0, 300));
  for (const c of chrome.contexts()) for (const p of c.pages()) console.log(await p.evaluate(() => [document.title, JSON.stringify((window as any).oktavo?.()), document.querySelector("iframe")?.src?.slice(0, 80)]).catch(() => "?"));
  await chrome.contexts()[0]?.pages()[0]?.screenshot({ path: `${process.env.FOTOS ?? "/tmp"}/yt-falha.png` });
  process.exitCode = 1;
} finally { await chrome.close(); servidor?.kill(); }
