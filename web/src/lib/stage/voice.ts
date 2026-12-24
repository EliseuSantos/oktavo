// One voice arriving at this screen: WebRTC in, treatment, speakers out.
import type { IceServer, SignalData, Route } from "../../../../shared/protocol";
import { createFeedbackDetector } from "../audio/feedback-detector";
import type { QueueReport, VoiceReport } from "../audio/playback.worklet";
import { isTv } from "../platform";

export type Voice = ReturnType<typeof openVoice>;
type Counters = { delay: number; emitted: number; received: number; lost: number };

const RAW_TIMEOUT = 400;
/** `?pulse=1`: also reads a steady test stream over TCP and reports its holes, to compare with the voice's. */
const pulse = { holes: [] as number[], chunks: 0 };
if (/[?&]pulse=1/.test(location.search)) {
  void (async () => {
    for (;;) {
      try {
        const reader = (await fetch("/api/pulse")).body!.getReader();
        for (let last = 0; ; ) {
          if ((await reader.read()).done) break;
          const now = performance.now();
          if (last && now - last > 100 && pulse.holes.length < 40) pulse.holes.push(Math.round(now - last));
          last = now; pulse.chunks++;
        }
      } catch { /* the next round tries again */ }
      await new Promise((r) => setTimeout(r, 500));
    }
  })();
}
/** `?queue=tight` gives delay away as soon as it can, as the queue did before it learned about bursts: for comparing by ear. */
const QUEUE_MEMORY = /[?&]queue=tight/.test(location.search) ? 1 : undefined;
/** Asks the phone for 10 ms packets instead of 20: in the same room every millisecond counts. */
const shortPackets = (sdp: string) => sdp.replace(/a=(max)?ptime:\d+\r\n/g, "").replace(/(m=audio [\s\S]*?)(?=\r\nm=|\r\n$)/, "$1\r\na=ptime:10");
/** Sample count, then p50, p95, p99 and max. */
const quantiles = (list: number[]) => {
  list.sort((a, b) => a - b);
  return [list.length, ...[0.5, 0.95, 0.99, 1].map((q) => Math.round(list[Math.min(list.length - 1, Math.floor(q * list.length))] ?? 0))];
};

/** Automatic volume, gate and limiter on the audio thread, plus notches that cut feedback howls. */
function createTreatment(ctx: AudioContext) {
  const input = ctx.createGain();
  const node = new AudioWorkletNode(ctx, "voice", { outputChannelCount: [1], channelCount: 1, channelCountMode: "explicit" });
  const notches = Array.from({ length: 3 }, () => {
    const f = ctx.createBiquadFilter();
    f.type = "peaking"; f.gain.value = 0; f.Q.value = 12;
    return f;
  });
  const last = notches.reduce<AudioNode>((a, f) => a.connect(f), input);
  last.connect(node).connect(ctx.destination);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0;
  last.connect(analyser);
  const spectrum = new Float32Array(analyser.frequencyBinCount), detect = createFeedbackDetector();
  let level = 0, gain = 1, next = 0, maxGain = 12, cuts = 0, volume = 1;
  let latest: VoiceReport | null = null, loudestIn = 0, loudestOut = 0, lowestGate = 1;
  node.port.onmessage = ({ data }: MessageEvent<VoiceReport>) => {
    level = Math.max(data.peak, level * 0.7); gain = data.gain; latest = data;
    if (data.peak > loudestIn) loudestIn = data.peak;
    if (data.out > loudestOut) loudestOut = data.out;
    if (data.gate < lowestGate) lowestGate = data.gate;
  };
  const timer = setInterval(() => {
    if (level < 0.003) return;
    analyser.getFloatFrequencyData(spectrum);
    const bin = detect(spectrum);
    if (bin >= 0) {
      const f = notches[next++ % notches.length]!, t = ctx.currentTime;
      f.frequency.value = (bin * ctx.sampleRate) / analyser.fftSize;
      f.gain.cancelScheduledValues(t);
      f.gain.setTargetAtTime(-30, t, 0.02);
      f.gain.setTargetAtTime(0, t + 20, 2); // gives the frequency back after a while
      maxGain = Math.max(2, maxGain * 0.6);
      cuts++;
    } else if (maxGain < 12) maxGain = Math.min(12, maxGain + 0.01);
    else return;
    node.port.postMessage({ maxGain });
  }, 60);
  return {
    input,
    setVolume(v: number) { node.port.postMessage({ volume: (volume = v / 50) }); },
    /** What the treatment did since the last call, for the diagnostics a screen sends while someone sings. */
    diagnose() {
      const r3 = (x: number) => Math.round(x * 1000) / 1000;
      const d = { in: r3(loudestIn), out: r3(loudestOut), gain: r3(gain), gate: r3(lowestGate), ref: r3(latest?.reference ?? 0), limit: latest && isFinite(latest.limit) ? r3(latest.limit) : null, back: r3(latest?.returning ?? 0), lagMs: latest?.lagMs ?? 0, maxGain: r3(maxGain), cuts, vol: r3(volume) };
      loudestIn = loudestOut = 0; lowestGate = 1;
      return d;
    },
    level: () => level, gain: () => gain, cuts: () => cuts,
    dispose() { clearInterval(timer); node.port.postMessage(null); node.disconnect(); input.disconnect(); },
  };
}

type VoiceOptions = {
  ctx: AudioContext; host: HTMLElement; ice: Promise<IceServer[]>;
  signal: (data: SignalData) => void; report: (info: object) => void; onBlocked: (blocked: boolean) => void;
};

export function openVoice({ ctx, host, ice, signal, report, onBlocked }: VoiceOptions) {
  const treatment = createTreatment(ctx);
  const audio = host.appendChild(Object.assign(document.createElement("audio"), { autoplay: true, muted: true }));
  let pc: RTCPeerConnection | null = null, source: MediaStreamAudioSourceNode | null = null;
  let queued: RTCIceCandidateInit[] = [], ready = false, session = 0;
  let captureMs = 40, delay = 0, loss = 0, before: Counters | null = null, path = "", measures = 0;
  let route: Route | null = null;
  // Raw voice from the same room skips the browser's call buffer, which on a TV holds over 200 ms.
  let raw: AudioWorkletNode | null = null, rawAt = 0, queue: QueueReport | null = null, queueBefore: QueueReport | null = null;
  const gaps: number[] = [], stalls: number[] = [], holes: number[] = [];
  let holeAt = 0;
  let beatAt = 0;
  const heartbeat = isTv ? setInterval(() => {
    const t = performance.now();
    if (beatAt && stalls.length < 3000) stalls.push(t - beatAt - 20);
    beatAt = t;
  }, 20) : undefined;

  const usingRaw = () => raw !== null && Date.now() - rawAt < RAW_TIMEOUT;
  const connected = () => pc?.connectionState === "connected";

  function startRaw() {
    raw = new AudioWorkletNode(ctx, "queue", { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { burst: ctx.baseLatency > 0.012 ? ctx.baseLatency : 0, memory: QUEUE_MEMORY } });
    raw.port.onmessage = ({ data }: MessageEvent<QueueReport>) => { queue = data; };
    source?.disconnect();
    raw.connect(treatment.input);
    return raw;
  }
  function stopRaw() {
    if (!raw) return;
    raw.port.postMessage(null);
    raw.disconnect();
    raw = queue = queueBefore = null;
    source?.connect(treatment.input);
  }

  function disconnect() {
    stopRaw();
    pc?.close();
    source?.disconnect();
    pc = source = audio.srcObject = before = null;
    queued = [];
    ready = false;
    delay = loss = 0;
  }

  async function accept(data: SignalData) {
    disconnect();
    const mine = ++session, iceServers = await ice;
    if (mine !== session) return;
    const peer = (pc = new RTCPeerConnection({ iceServers }));
    const current = () => pc === peer;
    captureMs = Number(data.captureMs) || 40;
    peer.onicecandidate = ({ candidate }) => { if (candidate) signal({ n: data.n, candidate: candidate.toJSON() }); };
    peer.ondatachannel = ({ channel }) => {
      channel.binaryType = "arraybuffer";
      channel.onmessage = ({ data: packet }: MessageEvent<ArrayBuffer>) => {
        if (!current()) return;
        const now = Date.now();
        if (rawAt && gaps.length < 3000) gaps.push(now - rawAt);
        if (rawAt && now - rawAt > 100) { if (holes.length < 40) holes.push(now - holeAt, now - rawAt); holeAt = now; }
        rawAt = now;
        (raw ?? startRaw()).port.postMessage(packet, [packet]);
      };
      channel.onclose = () => { if (current()) stopRaw(); };
    };
    peer.ontrack = ({ track, streams, receiver }) => {
      // Same room: delay hurts. Far away: the music waits for the voice, and some slack protects the quality.
      const tunable = receiver as RTCRtpReceiver & { jitterBufferTarget?: number | null; playoutDelayHint?: number };
      try {
        if ("jitterBufferTarget" in tunable) tunable.jitterBufferTarget = data.near ? 0 : 60;
        else if ("playoutDelayHint" in tunable) (tunable as { playoutDelayHint: number }).playoutDelayHint = data.near ? 0 : 0.06; // TVs and old Chromes
      } catch { /* this browser has no such control */ }
      const stream = streams[0] ?? new MediaStream([track]);
      audio.srcObject = stream;
      audio.play().catch(() => {}); // muted: only keeps the stream flowing; the sound leaves through the treatment
      source?.disconnect();
      source = ctx.createMediaStreamSource(stream);
      if (!raw) source.connect(treatment.input);
      if (ctx.state !== "running") ctx.resume().then(() => onBlocked(false), () => {});
      setTimeout(() => { if (ctx.state !== "running") onBlocked(true); }, 500);
    };
    await peer.setRemoteDescription(data.offer as RTCSessionDescriptionInit);
    await peer.setLocalDescription();
    if (!current()) return;
    const answer = peer.localDescription!.toJSON() as { type: "answer"; sdp: string };
    signal({ n: data.n, answer: data.near ? { type: "answer", sdp: shortPackets(answer.sdp) } : answer });
    ready = true;
    for (const c of queued) await peer.addIceCandidate(c).catch(() => {});
  }

  return {
    connected,
    arriving: connected,
    delay: () => delay,
    route: () => route,
    loss: () => loss,
    playing: () => ctx.state === "running",
    level: treatment.level, gain: treatment.gain, cuts: treatment.cuts, setVolume: treatment.setVolume,
    state: () => pc?.connectionState ?? null,
    usingRaw,
    async receive(data: SignalData) {
      if (data.offer) return accept(data);
      if (!data.candidate) return;
      if (ready && pc) await pc.addIceCandidate(data.candidate).catch(() => {});
      else queued.push(data.candidate);
    },
    /** Once a second: how late the voice is and how much of it gets lost, over the last interval only. */
    async measure() {
      const peer = pc;
      if (!peer) return;
      let network = 0;
      const now: Counters = { delay: 0, emitted: 0, received: 0, lost: 0 };
      const stats = await peer.getStats();
      if (pc !== peer) return;
      stats.forEach((s) => {
        if (s.type === "candidate-pair" && s.nominated && s.currentRoundTripTime) {
          network = (s.currentRoundTripTime / 2) * 1000;
          // host and prflx mean the voice does not even leave the home network.
          const pair = [stats.get(s.localCandidateId)?.candidateType, stats.get(s.remoteCandidateId)?.candidateType].join("/");
          if (pair !== path) {
            path = pair;
            route = pair.includes("relay") ? "relay" : pair.includes("srflx") ? "direct" : "home";
            report({ what: "voice", path, oneWay: Math.round(network) });
          }
        }
        if (s.type === "inbound-rtp") Object.assign(now, { delay: s.jitterBufferDelay ?? 0, emitted: s.jitterBufferEmittedCount ?? 0, received: s.packetsReceived ?? 0, lost: s.packetsLost ?? 0 });
      });
      let received: number, lost: number, buffer = 0;
      if (raw && queue) {
        received = queue.received - (queueBefore?.received ?? 0);
        lost = queue.lost - (queueBefore?.lost ?? 0);
        buffer = queue.queueMs;
        queueBefore = queue;
        delay = captureMs - 15 + network + buffer; // no encoding: 10 ms of packet instead of 25
      } else {
        const emitted = now.emitted - (before?.emitted ?? 0);
        received = now.received - (before?.received ?? 0);
        lost = now.lost - (before?.lost ?? 0);
        if (emitted > 0) { buffer = ((now.delay - (before?.delay ?? 0)) / emitted) * 1000; delay = captureMs + network + buffer; }
      }
      before = now;
      if (received + lost > 0) loss = loss * 0.6 + 0.4 * Math.max(0, lost / (received + lost));
      if (received > 0 && ++measures % 2 === 0) {
        const g = quantiles(gaps.slice(-200)), st = quantiles(stalls.slice(-100));
        report({
          what: "live", tight: QUEUE_MEMORY === 1, holes: holes.splice(0), tcp: pulse.holes.splice(0), tcpChunks: pulse.chunks, path, raw: usingRaw(), delay: Math.round(delay), net: Math.round(network), q: Math.round(buffer), guard: Math.round(queue?.guardMs ?? 0), misses: queue?.misses ?? 0,
          recv: received, lost, gapMax: g[4], stallMax: st[4], cap: captureMs, base: Math.round(ctx.baseLatency * 1000), outLat: Math.round(((ctx as AudioContext & { outputLatency?: number }).outputLatency ?? -0.001) * 1000), rate: ctx.sampleRate,
          ...treatment.diagnose(),
        });
      }
      if (received > 0 && (measures === 8 || measures === 20)) {
        report({
          what: "delay", path, raw: usingRaw(), delay: Math.round(delay), buffer: Math.round(buffer), guard: Math.round(queue?.guardMs ?? 0), misses: queue?.misses ?? 0,
          gaps: quantiles(gaps.splice(0)), stalls: quantiles(stalls.splice(0)), captureMs, network: Math.round(network), base: Math.round(ctx.baseLatency * 1000), rate: ctx.sampleRate,
        });
      }
    },
    dispose() { session++; clearInterval(heartbeat); disconnect(); treatment.dispose(); audio.remove(); },
  };
}
