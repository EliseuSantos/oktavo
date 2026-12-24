// Measures the voice end to end: a pulse in the phone's microphone until it leaves the TV. Run: bun tests/sound.ts
import type { BrowserContext, Page } from "playwright-core";
import { environment, HEARD } from "./support";
import Turn from "node-turn";

const SHOTS = process.env.SHOTS ?? "/tmp/oktavo-sound";
const BUNNY = "YE7VzlLtp-4", TURN_PORT = 4478;

/** Listens to the page's sound output and writes down when each pulse was heard. */
const listen = (ctx: BrowserContext) => ctx.addInitScript(() => {
  const w = window as any;
  w.__heard = [];
  const code = `registerProcessor("listener", class extends AudioWorkletProcessor {
    quiet = 0;
    process([e]) {
      const c = e[0]; if (!c) return true;
      for (let i = 0; i < c.length; i++) {
        if (Math.abs(c[i]) > 0.03) { if (this.quiet > sampleRate * 0.15) this.port.postMessage(currentTime + i / sampleRate); this.quiet = 0; }
        else this.quiet++;
      }
      return true;
    }
  })`;
  const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  const seen = new WeakSet();
  const connect = AudioNode.prototype.connect as any;
  (AudioNode.prototype as any).connect = function (target: any, ...r: any[]) {
    if (target instanceof AudioDestinationNode && !seen.has(this)) {
      seen.add(this);
      const c = this.context as AudioContext;
      c.audioWorklet.addModule(url).then(() => {
        const n = new AudioWorkletNode(c, "listener");
        n.port.onmessage = ({ data }) => {
          const s = c.getOutputTimestamp();
          const at = performance.timeOrigin + s.performanceTime! + (data - s.contextTime!) * 1000;
          w.__heard.push({ at, position: w.__player?.getCurrentTime() - (performance.timeOrigin + performance.now() - at) / 1000 - c.outputLatency }); // the music goes through the same sound output
        };
        connect.call(this, n);
      });
    }
    return connect.call(this, target, ...r);
  };
});

/** No direct path possible: forces the voice through the relay. */
const relayOnly = (ctx: BrowserContext) => ctx.addInitScript(() => {
  const R = window.RTCPeerConnection;
  (window as any).RTCPeerConnection = class extends R { constructor(c: any) { super({ ...c, iceTransportPolicy: "relay" }); } };
});

const median = (v: number[]) => v.toSorted((a, b) => a - b)[Math.floor(v.length / 2)]!;
async function pulses(phone: Page, screens: Page[], leader: Page, n = 15) {
  await phone.evaluate(() => { (window as any).__tone.gain.value = 0; });
  await Bun.sleep(700);
  for (const t of screens) await t.evaluate(() => { (window as any).__heard.length = 0; });
  const sent: { at: number; position: number }[] = [];
  for (let i = 0; i < n; i++) {
    const at = await phone.evaluate(() => (window as any).__pulse());
    const position = await leader.evaluate((at) => (window as any).__player.getCurrentTime() + (at - performance.timeOrigin - performance.now()) / 1000, at);
    sent.push({ at, position });
    await Bun.sleep(400);
  }
  await Bun.sleep(500);
  await phone.evaluate(() => { (window as any).__tone.gain.value = 0.05; });
  return Promise.all(screens.map(async (t) => {
    const heard = await t.evaluate(() => (window as any).__heard as { at: number; position: number }[]);
    const pairs = sent.flatMap((e) => { const o = heard.find((x) => x.at > e.at - 5 && x.at < e.at + 390); return o ? [{ delay: o.at - e.at, error: (o.position - e.position) * 1000 }] : []; });
    return {
      arrived: `${pairs.length}/${n}`, rate: pairs.length / n,
      delay: Math.round(median(pairs.map((p) => p.delay))), worst: Math.round(Math.max(...pairs.map((p) => p.delay))),
      musicError: Math.round(median(pairs.map((p) => p.error))),
    };
  }));
}
const show = (name: string, m: any) => console.log(`    ${name}:`, JSON.stringify(m));

const scenarios: Record<string, () => Promise<void>> = {
  async direct() {
    const t = await environment("sound-direct", 4394, SHOTS, listen);
    await t.run(async () => {
      const { p: tv, code } = await t.tv({ width: 1280, height: 720 });
      const tv2 = await t.tvElsewhere(code);
      const ana = await t.person("Ana", code);
      await t.request(ana, BUNNY);
      await ana.click("#start");
      await t.text(ana, "#micStatus", HEARD);
      await ana.waitForFunction(() => (window as any).oktavo().peers.filter((x: string) => x === "connected").length === 2);
      await Bun.sleep(9000); // the video in the other home lines up
      const [here, there] = await pulses(ana, [tv, tv2], tv);
      show("same room", here); show("other home", there);
      t.ok(here!.rate >= 0.95 && here!.delay <= 100, `same room: voice on the TV within 100 ms (${here!.delay} ms)`);
      const cuts = () => tv.evaluate(() => (window as any).oktavo().cuts as number);
      t.ok((await cuts()) === 0, "a normal voice does not trigger the feedback cut");
      await ana.evaluate(() => { const w = window as any; w.__osc.type = "sine"; w.__osc.frequency.value = 2100; w.__tone.gain.value = 0.3; });
      await tv.waitForFunction(() => (window as any).oktavo().cuts > 0);
      await t.text(ana, "#micStatus", /Cortamos um apito/);
      t.ok(true, "a continuous whistle is cut and the phone explains what to do");
      t.ok(there!.rate >= 0.95 && Math.abs(there!.musicError) <= 40, `other home: voice and music within 40 ms (${there!.musicError} ms)`);
    });
  },
  async loss() {
    const t = await environment("sound-loss", 4399, SHOTS, listen);
    await t.run(async () => {
      const { p: tv, code } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.person("Ana", code);
      const cdp = await ana.context().newCDPSession(ana);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: -1, uploadThroughput: -1, packetLoss: 8, packetQueueLength: 100 } as any);
      await t.request(ana, BUNNY);
      await ana.click("#start");
      await t.text(ana, "#micStatus", HEARD);
      await ana.waitForFunction(() => (window as any).oktavo().peers.includes("connected"));
      await Bun.sleep(4000);
      const [here] = await pulses(ana, [tv], tv);
      show("direct, with 8% loss asked of Chrome", { ...here, measuredLoss: await tv.evaluate(() => (window as any).oktavo().loss) });
      t.ok(here!.rate >= 0.9 && here!.delay <= 260, `lossy network: the voice carries on (${here!.arrived}, ${here!.delay} ms)`);
    });
  },
  async relay() {
    const t = await environment("sound-relay", 4395, SHOTS, async (ctx) => {
      await listen(ctx);
      await relayOnly(ctx);
    }, { ICE_SERVERS: JSON.stringify([{ urls: `turn:127.0.0.1:${TURN_PORT}`, username: "test", credential: "test" }]) });
    const turn = new Turn({ listeningPort: TURN_PORT, listeningIps: ["127.0.0.1"], relayIps: ["127.0.0.1"], authMech: "long-term", credentials: { test: "test" } });
    turn.start();
    await t.run(async () => {
      const { p: tv, code } = await t.tv({ width: 1280, height: 720 });
      const tv2 = await t.tvElsewhere(code);
      const ana = await t.person("Ana", code);
      await t.request(ana, BUNNY);
      await ana.click("#start");
      await t.text(ana, "#micStatus", HEARD);
      await Bun.sleep(9000);
      const [here, there] = await pulses(ana, [tv, tv2], tv);
      show("same room, through the relay", here); show("other home, through the relay", there);
      t.ok(here!.rate >= 0.95 && here!.delay <= 180, `relay: voice on the TV within 180 ms (${here!.delay} ms)`);
      t.ok(there!.rate >= 0.95 && Math.abs(there!.musicError) <= 40, `relay: voice and music within 40 ms (${there!.musicError} ms)`);
    });
    turn.stop();
  },
};
const chosen = process.argv[2] ? [process.argv[2]] : Object.keys(scenarios);
await Promise.all(chosen.map((q) => scenarios[q]!()));
