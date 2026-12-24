import { expect, test } from "bun:test";
import { createFeedbackDetector } from "./feedback-detector";
import { JitterQueue } from "./jitter-queue";
import { blockSamples, PacketDecoder, PacketEncoder } from "./packet";
import { VoiceTreatment } from "./treatment";

const RATE = 48000;
/** Fake voice: 200 Hz with a harmonic. */
const voice = (i: number, v: number) => v * (0.6 * Math.sin((i * 2 * Math.PI * 200) / RATE) + 0.4 * Math.sin((i * 2 * Math.PI * 400) / RATE));
function run(t: VoiceTreatment, s: number, v: number) {
  let peak = 0, jump = 0, before = 0;
  const n = s * RATE;
  for (let i = 0; i < n; i++) {
    const y = t.process(voice(i, v));
    if (i > n / 2) { peak = Math.max(peak, Math.abs(y)); jump = Math.max(jump, Math.abs(y - before)); }
    before = y;
  }
  return { peak, jump };
}

test("a quiet voice rises and a loud one does not clip", () => {
  expect(run(new VoiceTreatment(RATE), 3, 0.02).peak).toBeGreaterThan(0.12);
  const loud = run(new VoiceTreatment(RATE), 3, 1);
  expect(loud.peak).toBeLessThan(0.99);
  const t = new VoiceTreatment(RATE);
  t.volume = 2;
  expect(run(t, 3, 1).peak).toBeLessThan(0.99);
});

test("music leaking into the microphone is not boosted when the person stops singing", () => {
  const t = new VoiceTreatment(RATE);
  const singing = run(t, 3, 0.2).peak;
  const leak = run(t, 10, 0.015).peak; // only the leak, for 10 s
  expect(20 * Math.log10(singing / leak)).toBeGreaterThan(28); // came in 22 dB below, leaves even lower
});

test("the first syllable after silence is neither swallowed nor clicks", () => {
  const t = new VoiceTreatment(RATE);
  run(t, 2, 0.2);
  run(t, 2, 0);
  let peak = 0;
  for (let i = 0; i < 0.02 * RATE; i++) peak = Math.max(peak, Math.abs(t.process(voice(i, 0.2))));
  expect(peak).toBeGreaterThan(0.2);
  expect(run(t, 1, 0.2).jump).toBeLessThan(0.1);
});

test("detector: a steady howl is cut, a voice and a moving note are not", () => {
  const spectrum = (peaks: [number, number][]) => { const e = new Float32Array(1024).fill(-100); for (const [i, db] of peaks) e[i] = db; return e; };
  const detect = (f: (n: number) => Float32Array) => { const d = createFeedbackDetector(); for (let n = 0; n < 30; n++) { const i = d(f(n)); if (i >= 0) return i; } return -1; };
  expect(detect(() => spectrum([[90, -15], [180, -50]]))).toBe(90);
  expect(detect(() => spectrum([[20, -15], [40, -22], [60, -28]]))).toBe(-1);
  expect(detect((n) => spectrum([[40 + (n % 6), -15]]))).toBe(-1);
  expect(detect(() => spectrum([[90, -70]]))).toBe(-1);
});

/** Plays 20 s of raw voice arriving in 10 ms chunks, with network delay and a slightly different phone clock. */
function playQueue(delayOf: (i: number) => number, drops: (i: number) => boolean, drift = 1) {
  const f = new JitterQueue(RATE), arrivals: { at: number; seq: number }[] = [];
  for (let i = 0; i < 2000; i++) if (!drops(i)) arrivals.push({ at: i * 10 * drift + delayOf(i), seq: i });
  arrivals.sort((a, b) => a.at - b.at);
  const block = new Float32Array(128), samples = new Int16Array(480).fill(8000), fills: number[] = [];
  let k = 0, midway = 0;
  for (let t = 0; t < 19_500; t += 128 / 48) {
    while (k < arrivals.length && arrivals[k]!.at <= t) f.push(arrivals[k++]!.seq, samples, RATE);
    f.pull(block);
    if (!block.every(Number.isFinite)) throw new Error("invalid sound");
    if (t < 10_000) midway = f.misses; else fills.push((f.filled / RATE) * 1000);
  }
  return { mean: fills.reduce((a, b) => a + b, 0) / fills.length, missesAtEnd: f.misses - midway };
}
const noLoss = () => false;
test("queue: a good network barely waits", () => {
  const r = playQueue((i) => (i * 7) % 3, noLoss);
  expect(r.mean).toBeLessThan(25);
  expect(r.missesAtEnd).toBe(0);
});
test("queue: Wi-Fi jitter up to 25 ms, with losses, settles without growing", () => {
  const r = playQueue((i) => (i * 7919) % 26, (i) => i % 50 === 0);
  expect(r.mean).toBeLessThan(60);
  expect(r.missesAtEnd).toBeLessThan(8);
});
test("queue: a faster phone clock and a 300 ms stall do not pile up delay", () => {
  const r = playQueue((i) => (i > 300 && i < 330 ? (330 - i) * 10 : 2), noLoss, 0.9998);
  expect(r.mean).toBeLessThan(30);
});
test("queue: a TV pulling 43 ms at once does not keep missing", () => {
  const f = new JitterQueue(RATE, 0.0427 * RATE), samples = new Int16Array(480).fill(8000), block = new Float32Array(128);
  let k = 0, midway = 0;
  for (let n = 0; n < 400; n++) {
    const t = (n * 2048) / 48;
    while (k * 10 + ((k * 7) % 4) <= t) f.push(k++, samples, RATE);
    for (let i = 0; i < 16; i++) f.pull(block);
    if (n === 200) midway = f.misses;
  }
  expect(f.misses - midway).toBe(0);
  expect((f.filled / RATE) * 1000).toBeLessThan(40);
});

test("packets: half the size of raw sound, clean, and a lost one comes back from its copy", () => {
  for (const rate of [48000, 44100]) {
    const n = blockSamples(rate), encoder = new PacketEncoder(rate), decoder = new PacketDecoder(), queue = new JitterQueue(rate);
    let signal = 0, noise = 0;
    for (let k = 0; k < 300; k++) {
      const samples = Int16Array.from({ length: n }, (_, i) => voice(k * n + i, 0.4) * 32767), packet = encoder.encode(samples);
      expect(packet.byteLength).toBeLessThan(n * 2 * 0.55);
      if (k > 5) decoder.block(packet, rate, 0).forEach((y, i) => { signal += samples[i]! ** 2; noise += (y - samples[i]!) ** 2; });
      if (k % 10 === 3) continue; // lost
      const { sequence } = decoder.header(packet);
      if (queue.lacks(sequence - 1)) queue.push(sequence - 1, decoder.block(packet, rate, 1), rate);
      queue.push(sequence, decoder.block(packet, rate, 0), rate);
    }
    expect(10 * Math.log10(signal / noise)).toBeGreaterThan(35);
    expect(queue.lost).toBe(0);
  }
});

test("queue: a block that arrives after the next one still plays in its place", () => {
  const f = new JitterQueue(RATE), out = new Float32Array(128), heard: number[] = [];
  const order = Array.from({ length: 40 }, (_, i) => i).sort((a, b) => a - (a % 8 === 3 ? 1 : 0) * -1.5 - (b - (b % 8 === 3 ? 1 : 0) * -1.5));
  for (const n of order.slice(0, 5)) f.push(n, new Int16Array(480).fill((n + 1) * 500), RATE);
  let next = 5;
  for (let t = 0; t < 35 * 480; t += 128) { while (next < order.length && next * 480 <= t + 5 * 480) { const n = order[next++]!; f.push(n, new Int16Array(480).fill((n + 1) * 500), RATE); } f.pull(out); heard.push(out[64]!); }
  expect(f.lost).toBe(0);
  const settled = heard.slice(10);
  expect(settled.every((x, i) => i === 0 || x >= settled[i - 1]! - 0.001)).toBe(true); // each block is louder than the one before: any swap shows
});

test("queue: with spikes that keep coming back, it stops cutting", () => {
  const spiky = (i: number) => (i % 170 === 0 ? 40 : (i * 7) % 8);
  const r = playQueue(spiky, noLoss);
  expect(r.missesAtEnd).toBeLessThan(3);
});

/** Syllables of a voice whose own sound comes back from the speaker 110 ms later, `path` times as loud. */
function loop(path: number, guarded: boolean, seconds = 12, held = false) {
  const t = new VoiceTreatment(RATE), n = seconds * RATE, out = new Float32Array(n), delay = Math.round(0.11 * RATE);
  if (!guarded) t.guard.hear = () => {};
  let pauses = 0, voiced = 0, inPause = 0, inVoice = 0;
  for (let i = 0; i < n; i++) {
    const s = i / RATE, phrase = held ? s % 7 < 6 : s % 2.4 < 1.7, syllable = held ? 1 : Math.max(0, Math.sin(2 * Math.PI * 3.1 * s)) ** 0.5;
    const back = i > delay ? out[i - delay]! * path : 0;
    out[i] = t.process((phrase ? voice(i, 0.05) * syllable : 0) + back);
    if (s < 5) continue;
    if (phrase) { voiced++; inVoice += out[i]! ** 2; } else if (s % 2.4 > 2) { pauses++; inPause += out[i]! ** 2; } // the pause, after the first return
  }
  const db = (sum: number, count: number) => 10 * Math.log10(sum / Math.max(1, count) + 1e-12);
  return { pause: db(inPause, pauses), voice: db(inVoice, voiced) };
}
test("a phone next to the speaker does not keep ringing in the pauses", () => {
  const before = loop(0.12, false), now = loop(0.12, true);
  expect(now.pause).toBeLessThan(before.pause - 12);
  expect(now.voice - now.pause).toBeGreaterThan(20);
});
test("away from the speaker, and on long notes, the voice comes out exactly as before", () => {
  for (const held of [false, true]) expect(Math.abs(loop(0.004, true, 12, held).voice - loop(0.004, false, 12, held).voice)).toBeLessThan(0.5);
});
