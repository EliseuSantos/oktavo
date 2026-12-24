// Everyone at the same point of the video, whenever they joined. Run: bun tests/sync.ts
import type { Page } from "playwright-core";
import { environment } from "./support";

const SHOTS = process.env.SHOTS ?? "/tmp/oktavo-sync";
type Device = { load: number; seek: number; clock?: number };
// Different devices: fast, slow and with the wrong time.
const DEVICES: Record<string, Device> = {
  "TV": { load: 500, seek: 200 },
  "Slow TV": { load: 2600, seek: 700 },
  "Late TV": { load: 1500, seek: 500, clock: 7000 },
  "Paused TV": { load: 900, seek: 300, clock: -4000 },
  "Ana": { load: 1800, seek: 500 },
  "Bia": { load: 2200, seek: 600, clock: 90_000 },
};
/** True time, even on a device with a wrong clock, minus the video position: the same on all when in sync. */
const point = (p: Page) => p.evaluate(() => {
  const y = (window as any).__player;
  return { zero: performance.timeOrigin + performance.now() - y.getCurrentTime() * 1000, position: y.getCurrentTime() as number, playing: y.getPlayerState() === 1, rate: y.rate as number };
});
const difference = async (a: Page, b: Page) => { const [x, y] = await Promise.all([point(a), point(b)]); return { ms: Math.round(y.zero - x.zero), ok: x.playing && y.playing && y.rate === 1 && x.rate === 1 }; };
/** How long until it is within 60 ms and stays there. */
async function align(a: Page, b: Page, limit = 14_000) {
  const t0 = Date.now();
  let since = 0, d = { ms: NaN, ok: false };
  while (Date.now() - t0 < limit) {
    d = await difference(a, b);
    if (d.ok && Math.abs(d.ms) < 60) { since ||= Date.now(); if (Date.now() - since > 1200) return { seconds: (since - t0) / 1000, ms: d.ms }; }
    else since = 0;
    await Bun.sleep(80);
  }
  return { seconds: Infinity, ms: d.ms };
}

const base = (name: string, port: number) => environment(name, port, SHOTS, (ctx, who) => ctx.addInitScript((a) => {
  Object.assign(window, { __delays: a, __duration: 240 });
  const right = Date.now.bind(Date);
  Date.now = () => right() + (a?.clock ?? 0);
}, DEVICES[who]!));
type T = Awaited<ReturnType<typeof environment>>;
async function screen(t: T, name: string, code: string) {
  const p = await t.page(name, { width: 960, height: 540 }, false);
  await p.goto(`${t.base}/tv?room=${code}`);
  await p.click("#open");
  await p.locator("#opening").waitFor({ state: "hidden" });
  return p;
}
async function sing(t: T, p: Page) {
  await t.request(p, "YE7VzlLtp-4");
  await t.tab(p, "Stage");
  await Bun.sleep(3500); // the countdown gives everyone time to prepare the video
  await p.click("#noMic");
}

const failures: string[] = [];
const check = (t: T, what: string, r: { seconds: number; ms: number }, max: number) => {
  const good = r.seconds <= max;
  console.log(`${good ? "ok " : "BAD"} [${what}] aligned in ${r.seconds.toFixed(1)} s (goal ${max}), final difference ${r.ms} ms`);
  if (!good) failures.push(what);
};
const scenarios: Record<string, () => Promise<void>> = {
  async arrivals() {
    const t = await base("sync-arrivals", 4386);
    await t.run(async () => {
      const { p: tv, code } = await t.tv({ width: 960, height: 540 });
      const slow = await screen(t, "Slow TV", code);
      const ana = await t.person("Ana", code);
      await sing(t, ana);
      check(t, "starting together, with a slow screen", await align(tv, slow), 2);
      const late = await screen(t, "Late TV", code);
      check(t, "joined midway, with the wrong time", await align(tv, late), 5);
      const bia = await t.person("Bia", code, undefined, true);
      const entered = performance.now();
      await bia.waitForFunction(() => (window as any).__player); // its stage opens by itself, after the person is in
      console.log(`    the player shows up ${Math.round(performance.now() - entered)} ms after entering`);
      check(t, "phone joined midway, with the wrong time", await align(tv, bia), 6);
      await slow.evaluate(() => (window as any).__player.stall(3000));
      await Bun.sleep(3100);
      check(t, "came back after stalling 3 s", await align(tv, slow), 4);
      await bia.evaluate(() => (window as any).__player.pauseVideo()); // the phone locked and stopped the video
      await Bun.sleep(2000);
      check(t, "phone came back after stopping the video", await align(tv, bia), 5);
    });
  },
  async ad() {
    const t = await base("sync-ad", 4382);
    await t.run(async () => {
      const { p: tv, code } = await t.tv({ width: 960, height: 540 });
      const again = await screen(t, "Slow TV", code), ana = await t.person("Ana", code);
      await sing(t, ana);
      await align(tv, again);
      const z0 = (await point(tv)).zero;
      await again.evaluate(() => (window as any).__player.ad(5000));
      await Bun.sleep(5000);
      check(t, "ad on another screen", await align(tv, again), 4);
      const jump = Math.round((await point(tv)).zero - z0);
      t.ok(Math.abs(jump) < 100, `the singer is not interrupted by other people's ads (${jump} ms)`);
      await tv.evaluate(() => (window as any).__player.ad(5000));
      await again.locator("#waiting").waitFor();
      await Bun.sleep(1500);
      const [a, b] = [await point(tv), await point(again)];
      t.ok(!b.playing && Math.abs(a.position - b.position) < 0.3, `ad on the singer's screen: the others wait (${a.position.toFixed(2)} e ${b.position.toFixed(2)})`);
      await tv.waitForFunction(() => !(window as any).__player.advert);
      check(t, "after the singer's ad", await align(tv, again), 4);
      t.ok(!(await again.locator("#waiting").isVisible()), "the waiting notice goes away");
    });
  },
  async stuck() {
    const t = await base("sync-stuck", 4387);
    await t.run(async () => {
      const { p: tv, code } = await t.tv({ width: 960, height: 540 });
      const ana = await t.person("Ana", code, undefined, true), again = await screen(t, "Other TV", code);
      await sing(t, ana);
      await align(ana, tv);
      await ana.evaluate(() => (window as any).__player.ad(40_000)); // the singer's video no longer moves
      await tv.locator("#waiting").waitFor();
      const stoppedAt = (await point(tv)).position;
      t.ok(true, "the party waits for the singer's video");
      await tv.waitForFunction((x) => (window as any).__player.getCurrentTime() > x + 1, stoppedAt, { timeout: 32_000 });
      t.ok(!(await tv.locator("#waiting").isVisible()), "past the limit, the party carries on without it");
      check(t, "the other screens carry on together", await align(tv, again), 4);
      await ana.waitForFunction(() => !(window as any).__player.advert, undefined, { timeout: 25_000 });
      check(t, "the singer's video returns and catches up", await align(tv, ana), 6);
    });
  },
  async pause() {
    const t = await base("sync-pause", 4385);
    await t.run(async () => {
      const { p: tv, code } = await t.tv({ width: 960, height: 540 });
      const ana = await t.person("Ana", code);
      await sing(t, ana);
      await tv.waitForFunction(() => (window as any).__player.getCurrentTime() > 4);
      await ana.click("#pause");
      await tv.waitForFunction(() => (window as any).__player.getPlayerState() === 2);
      const duringPause = await screen(t, "Paused TV", code);
      await Bun.sleep(2500);
      const [a, b] = [await point(tv), await point(duringPause)];
      const right = !b.playing && Math.abs(a.position - b.position) < 0.3;
      console.log(`${right ? "ok " : "BAD"} [joined during the pause] stopped: ${!b.playing}, positions ${a.position.toFixed(2)} e ${b.position.toFixed(2)}`);
      if (!right) failures.push("pause");
      await ana.click("#pause");
      check(t, "resuming after the pause", await align(tv, duringPause), 3);
      // Ana starts watching on her own phone, which becomes the reference: the party must not jump.
      const before = await point(tv);
      await ana.evaluate(() => document.getElementById("switch")!.click());
      await ana.waitForFunction(() => (window as any).__player);
      const r = await align(tv, ana);
      const jump = Math.round((await point(tv)).zero - before.zero);
      check(t, "the singer switched screens", r, 6);
      console.log(`${Math.abs(jump) < 150 ? "ok " : "BAD"} [the TV did not jump] ${jump} ms`);
      if (Math.abs(jump) >= 150) failures.push("jump");
      check(t, "the other home stayed together", await align(ana, duringPause), 2);
      // Every screen closes and one returns: the song waits where it stopped.
      const where = (await point(tv)).position;
      await Promise.all([tv.goto("about:blank"), duringPause.close(), ana.close()]);
      await Bun.sleep(5000);
      const back = await screen(t, "TV", code);
      await back.waitForFunction(() => (window as any).__player?.getPlayerState() === 1);
      const there = (await point(back)).position;
      console.log(`${Math.abs(there - where) < 2.5 ? "ok " : "BAD"} [nobody watching] stopped at ${where.toFixed(1)} s, returned at ${there.toFixed(1)} s`);
      if (Math.abs(there - where) >= 2.5) failures.push("everyone left");
    });
  },
};
const chosen = process.argv[2] ? [process.argv[2]] : Object.keys(scenarios);
await Promise.all(chosen.map((q) => scenarios[q]!()));
if (failures.length) { console.log("Off target:", failures.join("; ")); process.exitCode = 1; }
