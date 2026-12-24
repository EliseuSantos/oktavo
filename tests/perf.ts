// Where the time goes, on a CPU slowed down to look like a TV or an old phone. Run: bun tests/perf.ts [load|song|queue]
import type { CDPSession, Page } from "playwright-core";
import { JitterQueue } from "../web/src/lib/audio/jitter-queue";
import { environment, HEARD } from "./support";

const SHOTS = process.env.SHOTS ?? "/tmp/oktavo-perf", ROUNDS = 7, SONG_S = 12;
const LG = "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/87.0.4280.88 Safari/537.36 WebAppManager";
const median = (v: number[]) => v.toSorted((a, b) => a - b)[v.length >> 1]!;
const round = (n: number) => Math.round(n * 10) / 10;

const counters = async (cdp: CDPSession) => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value])) as Record<string, number>;

/** Time from the address to the first usable button, on a home connection. */
async function load() {
  const t = await environment("perf-load", 4470, SHOTS);
  await t.run(async () => {
    const { code } = (await (await fetch(`${t.base}/api/rooms`, { method: "POST" })).json()) as { code: string };
    for (const [name, path, ready] of [["home", "/", "form"], ["phone", `/s/${code}?t=tv`, "#door .badge-picker button"], ["tv", "/tv", "#open"]] as const) {
      const open: number[] = [], runs: { ms: number; kb: number; requests: number; script: number }[] = [];
      for (let i = 0; i < ROUNDS; i++) {
        const p = await t.page(name, { width: 390, height: 844 }, false), cdp = await p.context().newCDPSession(p);
        await Promise.all([cdp.send("Network.enable"), cdp.send("Performance.enable"), cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 })]);
        await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 40, downloadThroughput: 1_500_000, uploadThroughput: 1_500_000 });
        let bytes = 0, requests = 0;
        cdp.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; requests++; });
        // Timed inside the page: the test's own polling would count otherwise.
        await p.addInitScript((selector) => {
          const look = () => { if (document.querySelector(selector)) requestAnimationFrame(() => { (window as any).__ready = performance.now(); }); else requestAnimationFrame(look); };
          look();
        }, ready);
        await p.goto(t.base + path, { waitUntil: "commit" });
        await p.waitForFunction(() => (window as any).__ready);
        const ms = await p.evaluate(() => (window as any).__ready as number);
        await Bun.sleep(400);
        runs.push({ ms, kb: bytes / 1024, requests, script: (await counters(cdp)).ScriptDuration! * 1000 });
        if (name === "tv") {
          await Bun.sleep(1000); // the time someone takes to reach the button
          open.push(await p.evaluate(() => new Promise<number>((done) => {
            const started = performance.now(), look = () => (document.querySelector("#idle .code") ? done(performance.now() - started) : requestAnimationFrame(look));
            document.querySelector<HTMLElement>("#open")!.click();
            look();
          })));
        }
        await p.context().close();
      }
      const of = (k: keyof (typeof runs)[number]) => round(median(runs.map((r) => r[k])));
      console.log(`    ${name}: ready in ${of("ms")} ms, ${of("kb")} KB, ${of("requests")} requests, ${of("script")} ms of script${open.length ? `; from the touch to the room, ${round(median(open))} ms` : ""}`);
    }
  });
}

/** Main-thread work per second while someone sings. */
async function song() {
  const t = await environment("perf-song", 4471, SHOTS, async (ctx, who) => {
    if (who === "TV") await ctx.addInitScript((agent) => Object.defineProperty(navigator, "userAgent", { get: () => agent }), LG);
  });
  await t.run(async () => {
    const { p: tv, code } = await t.tv({ width: 1920, height: 1080 });
    const [ana, bia] = [await t.person("Ana", code), await t.person("Bia", code)];
    await t.request(ana, "YE7VzlLtp-4");
    await t.request(bia, "YE7VzlLtp-4");
    await ana.click("#start");
    await t.text(ana, "#micStatus", HEARD);
    await Bun.sleep(3000);
    await Promise.all(([["TV", tv], ["singer", ana], ["audience", bia]] as [string, Page][]).map(async ([name, p]) => {
      const cdp = await p.context().newCDPSession(p);
      await Promise.all([cdp.send("Performance.enable"), cdp.send("Profiler.enable"), cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 })]);
      await p.evaluate(() => {
        const w = window as any;
        w.__late = []; w.__frames = 0;
        let last = performance.now();
        setInterval(() => { const now = performance.now(); w.__late.push(now - last - 10); last = now; }, 10);
      });
      await cdp.send("Profiler.start");
      const before = await counters(cdp), started = performance.now();
      await Bun.sleep(SONG_S * 1000);
      const after = await counters(cdp), seconds = (performance.now() - started) / 1000, { profile } = await cdp.send("Profiler.stop");
      const perSecond = (k: string) => round(((after[k]! - before[k]!) * 1000) / seconds);
      const late = (await p.evaluate(() => (window as any).__late as number[])).sort((a, b) => a - b);
      console.log(`    ${name}: busy ${perSecond("TaskDuration")} ms/s (script ${perSecond("ScriptDuration")}, style ${perSecond("RecalcStyleDuration")}, layout ${perSecond("LayoutDuration")}), timers late p95 ${round(late[Math.floor(late.length * 0.95)]!)} p99 ${round(late[Math.floor(late.length * 0.99)]!)} max ${round(late.at(-1)!)} ms, heap ${round(after.JSHeapUsedSize! / 1e6)} MB`);
      const hits = new Map<string, number>(), nodes = new Map(profile.nodes.map((n) => [n.id, n]));
      profile.samples!.forEach((id, i) => {
        const f = nodes.get(id)!.callFrame, key = `${f.functionName || "?"} ${f.url.split("/").at(-1)}:${f.lineNumber + 1}:${f.columnNumber}`;
        hits.set(key, (hits.get(key) ?? 0) + profile.timeDeltas![i]! / 1000 / seconds);
      });
      if (process.env.TOP) console.log([...hits].filter(([k]) => !k.startsWith("(idle)") && !k.startsWith("(program)")).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `        ${round(v)} ms/s ${k}`).join("\n"));
    }));
  });
}

/** Plays the jitter queue against simulated Wi-Fi, always with the same random numbers. */
function queue() {
  const RATE = 48000, BLOCK = 480, SECONDS = 240;
  type Network = { burst: number; base: number; jitter: (r: () => number, i: number) => number; swaps?: number; drops?: number };
  const networks: Record<string, Network> = {
    "quiet Wi-Fi": { burst: 128, base: 2, jitter: (r) => r() * 4 },
    "busy Wi-Fi": { burst: 128, base: 3, jitter: (r) => (r() < 0.02 ? r() * 45 : r() * 10) },
    "1 packet in 20 out of order": { burst: 128, base: 2, jitter: (r) => r() * 4, swaps: 0.05 },
    "5% of packets lost": { burst: 128, base: 2, jitter: (r) => r() * 4, drops: 0.05 },
    "TV: 43 ms blocks, spikes": { burst: 2048, base: 5, jitter: (r) => (r() < 0.01 ? r() * 90 : r() * 15) },
    "busy screen: delivers every 50 ms": { burst: 128, base: 3, jitter: (_, i) => 50 - ((i % 5) + 1) * 10 },
  };
  for (const [name, { burst, base, jitter, swaps = 0, drops = 0 }] of Object.entries(networks)) {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // A link delivers in order; a few packets take another path and arrive after the next one.
    let link = 0;
    const arrivals: { i: number; at: number }[] = [];
    for (let i = 0; i < SECONDS * 100; i++) {
      link = Math.max(link, (i + 1) * 10 + base + jitter(random, i));
      const dropped = random() < drops, swapped = random() < swaps;
      if (!dropped) arrivals.push({ i, at: swapped ? link + 12 : link });
    }
    arrivals.sort((a, b) => a.at - b.at || a.i - b.i);
    const q = new JitterQueue(RATE, burst > 128 ? burst : 0), samples = new Int16Array(BLOCK).fill(1000), out = new Float32Array(128);
    let next = 0, silent = 0, total = 0;
    const waits: number[] = [];
    for (let played = 0; played < SECONDS * RATE; played += burst) {
      const now = (played / RATE) * 1000;
      while (next < arrivals.length && arrivals[next]!.at <= now) {
        const { i } = arrivals[next++]!;
        if (q.lacks(i - 1)) q.push(i - 1, samples, RATE); // the copy each packet carries
        q.push(i, samples, RATE);
      }
      if (now > 20_000) waits.push((q.filled / RATE) * 1000);
      for (let i = 0; i < burst; i += 128) {
        q.pull(out);
        if (now > 20_000) { total++; if (Math.abs(out[64]!) < 0.015) silent++; }
      }
    }
    console.log(`    ${name}: holds ${round(median(waits))} ms (p95 ${round(waits.sort((a, b) => a - b)[Math.floor(waits.length * 0.95)]!)}), silent ${round((silent / total) * 1000) / 10}%, ${q.misses} misses, ${q.lost} lost in ${SECONDS} s`);
  }
}
const all: Record<string, () => unknown> = { queue, load, song }, chosen = process.argv[2];
if (chosen) await all[chosen]!(); else for (const run of Object.values(all)) await run(); // one at a time: they would disturb each other
