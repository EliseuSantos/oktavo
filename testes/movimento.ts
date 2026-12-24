// Fluidez da cortina e das trocas de tela na TV, com o processador 4× mais lento. Rodar: bun run movimento
import { ambiente } from "./apoio";
const t = await ambiente("movimento", 4381, process.env.FOTOS ?? "/tmp/oktavo-movimento");
await t.rodar(async () => {
  const { p: tv, codigo } = await t.tv({ width: 1280, height: 720 });
  const ana = await t.pessoa("Ana", codigo);
  await (await tv.context().newCDPSession(tv)).send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const medir = async (nome: string, agir: () => Promise<unknown>, foto = false) => {
    const q = tv.evaluate(() => new Promise<number[]>((ok) => { const d: number[] = []; let a = performance.now(); const f = (h: number) => { d.push(h - a); a = h; d.reduce((x, y) => x + y, 0) < 2200 ? requestAnimationFrame(f) : ok(d.slice(1)); }; requestAnimationFrame(f); }));
    await agir();
    if (foto) for (const n of [1, 2, 3]) { await Bun.sleep(220); await t.foto(tv, `cortina-${n}`); }
    const d = (await q).sort((a, b) => a - b), p95 = d[Math.floor(d.length * 0.95)]!;
    t.ok(p95 < 34, `${nome}: 95% dos quadros em até ${p95.toFixed(0)} ms (${d.length} quadros)`);
  };
  await medir("cortina fecha", () => t.pedir(ana, "YE7VzlLtp-4"));
  await t.aba(ana, "Palco");
  await Bun.sleep(1500);
  await medir("cortina abre", () => ana.click("#comecar"));
  await t.irAoFim(tv);
  await ana.click("#pular").catch(() => {});
  await t.pedir(ana, "R6MlUcmOul8").catch(() => {});
  await tv.waitForFunction(() => document.body.dataset.fase === "chamada");
  await Bun.sleep(1500);
  await t.aba(ana, "Palco");
  await medir("quadros da abertura", () => ana.locator("#comecar").click(), true).catch(() => {});
});
