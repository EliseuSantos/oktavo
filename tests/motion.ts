// Smoothness of the curtain and scene changes on the TV, with a 4× slower processor. Run: bun tests/motion.ts
import { environment } from "./support";
const t = await environment("motion", 4381, process.env.SHOTS ?? "/tmp/oktavo-motion");
await t.run(async () => {
  const { p: tv, code } = await t.tv({ width: 1280, height: 720 });
  const ana = await t.person("Ana", code);
  await (await tv.context().newCDPSession(tv)).send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const measure = async (name: string, act: () => Promise<unknown>, shot = false) => {
    const q = tv.evaluate(() => new Promise<number[]>((ok) => { const d: number[] = []; let a = performance.now(); const f = (h: number) => { d.push(h - a); a = h; d.reduce((x, y) => x + y, 0) < 2200 ? requestAnimationFrame(f) : ok(d.slice(1)); }; requestAnimationFrame(f); }));
    await act();
    if (shot) for (const n of [1, 2, 3]) { await Bun.sleep(220); await t.shot(tv, `curtain-${n}`); }
    const d = (await q).sort((a, b) => a - b), p95 = d[Math.floor(d.length * 0.95)]!;
    t.ok(p95 < 34, `${name}: 95% of frames within ${p95.toFixed(0)} ms (${d.length} frames)`);
  };
  await measure("curtain closes", () => t.request(ana, "YE7VzlLtp-4"));
  await t.tab(ana, "Stage");
  await Bun.sleep(1500);
  await measure("curtain opens", () => ana.click("#start"));
  await t.toEnd(tv);
  await ana.click("#skip").catch(() => {});
  await t.request(ana, "R6MlUcmOul8").catch(() => {});
  await tv.waitForFunction(() => document.body.dataset.phase === "calling");
  await Bun.sleep(1500);
  await t.tab(ana, "Stage");
  await measure("opening frames", () => ana.locator("#start").click(), true).catch(() => {});
});
