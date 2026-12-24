// The singer's microphone: one direct connection to every screen of the party.
// The screen in the same room gets 10 ms packets through a data channel; distant ones get Opus.
import type { ClientMessage, Hearing, IceServer, ServerMessage, SignalData } from "../../../../shared/protocol";
import { setAudioSession } from "../platform";
import type { CaptureMessage } from "./capture.worklet";
import captureUrl from "./capture.worklet.ts?worker&url";

type Listener = { cid: string; mine: boolean };
type Peer = { pc: RTCPeerConnection; attempt: number; near: boolean; channel?: RTCDataChannel; sender?: RTCRtpSender; queued: RTCIceCandidateInit[]; answered: boolean; skipped: boolean };
type Feedback = Hearing & { at: number; heardAt: number };
export type Microphone = ReturnType<typeof createMicrophone>;

const RETRY_DELAY = 10_000;
/** More than this waiting to leave means a congested network: losing a packet beats delaying every one. */
const MAX_BUFFERED = 3000, PRESSURE = 400;
const AUDIBLE = 0.004;
/** Loudest moments of a voice below this (the scale goes to 1) mean the phone is far from the mouth. */
const FAINT = 0.035;
/** Tuned for singing instead of a phone call. In-band FEC stays off: under loss it pushes Opus into its speech mode. */
const forSinging = (sdp: string) =>
  sdp.replace(/(a=fmtp:\d+ [^\r\n]*minptime=10[^\r\n]*)/, (line) => `${line.replace(/;?useinbandfec=1/, "")};useinbandfec=0;usedtx=0;maxaveragebitrate=96000;cbr=0\r\na=ptime:10`);

/** Fetched before the first touch: the microphone opens without waiting for the network. */
export const prepareMicrophone = () => { fetch(captureUrl).catch(() => {}); };

export function createMicrophone({ send, onChange }: { send: (m: ClientMessage) => unknown; onChange: () => void }) {
  const peers = new Map<string, Peer>();
  let stream: MediaStream | null = null, context: AudioContext | null = null, capture: AudioWorkletNode | null = null;
  let ice: IceServer[] | null = null, listeners: Listener[] = [];
  let live = false, level = 0, attempts = 0, openedAt = 0, cutAt = 0;
  let feedback: Feedback | null = null, wakeLock: WakeLockSentinel | null = null;
  let loudestHeard = 0, hearingSince = 0;
  let loudest = 0, sent = 0, skipped = 0, diagnostics: ReturnType<typeof setInterval> | undefined, playsOnPhone = false;

  const metering = () => context?.state === "running";
  const unreached = () => listeners.some((l) => peers.get(l.cid)?.pc.connectionState !== "connected");
  const signal = (to: string, data: SignalData) => send({ t: "signal", to, data });

  // ---------- capture ----------

  async function startCapture(ctx: AudioContext, source: MediaStream) {
    await ctx.audioWorklet.addModule(captureUrl);
    if (source !== stream) return;
    const node = new AudioWorkletNode(ctx, "capture");
    node.port.onmessage = ({ data }: MessageEvent<CaptureMessage>) => {
      if (source !== stream) return;
      if ("peak" in data) { level = Math.max(data.peak, level * 0.8); if (data.peak > loudest) loudest = data.peak; return; }
      for (const peer of peers.values()) sendPacket(peer, data.packet);
    };
    capture = node;
    updateRoute();
    ctx.createMediaStreamSource(source).connect(node).connect(ctx.destination); // the output is silence
    void ctx.resume();
  }

  /** Under pressure sends every other packet: the copy each one carries covers the one left out, at half the traffic. */
  function sendPacket(peer: Peer, packet: ArrayBuffer) {
    const { channel } = peer;
    if (channel?.readyState !== "open") return;
    const waiting = channel.bufferedAmount;
    if (waiting > MAX_BUFFERED || (waiting > PRESSURE && !peer.skipped)) { peer.skipped = true; skipped++; return; }
    peer.skipped = false;
    sent++;
    channel.send(packet);
  }

  /** Raw packets flow only while a nearby screen takes them, and then Opus to that screen is wasted airtime. */
  function updateRoute() {
    let raw = false;
    for (const peer of peers.values()) {
      const { sender, channel } = peer, open = channel?.readyState === "open" && capture !== null;
      raw ||= open;
      const track = open ? null : (stream?.getAudioTracks()[0] ?? null);
      if (sender && sender.track !== track) sender.replaceTrack(track).catch(() => {});
    }
    capture?.port.postMessage({ raw });
  }

  /** Microphone plus encoding, in ms: the part of the delay the screen cannot measure. */
  const captureMs = () => {
    const settings = stream?.getAudioTracks()[0]?.getSettings() as (MediaTrackSettings & { latency?: number }) | undefined;
    return Math.round((settings?.latency ?? 0.02) * 1000) + 25;
  };

  // ---------- connections ----------

  function closePeer(cid: string) {
    const peer = peers.get(cid);
    peers.delete(cid);
    peer?.pc.close();
  }

  async function openPeer({ cid, mine }: Listener) {
    closePeer(cid);
    if (!stream || !ice) return;
    const pc = new RTCPeerConnection({ iceServers: ice });
    const peer: Peer = { pc, attempt: ++attempts, near: mine, queued: [], answered: false, skipped: false };
    peers.set(cid, peer);
    const current = () => peers.get(cid) === peer;
    if (mine) {
      peer.channel = pc.createDataChannel("voice", { ordered: false, maxRetransmits: 0 });
      peer.channel.onopen = peer.channel.onclose = () => { if (current()) updateRoute(); };
    }
    pc.onicecandidate = ({ candidate }) => { if (candidate) signal(cid, { n: peer.attempt, fromMic: true, candidate: candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      onChange();
      if (pc.connectionState !== "failed" || !current()) return;
      const listener = listeners.find((l) => l.cid === cid);
      setTimeout(() => { if (listener && stream && current()) void openPeer(listener).catch(warn); }, RETRY_DELAY);
    };
    const track = stream.getAudioTracks()[0]!, sender = pc.addTrack(track, stream), parameters = sender.getParameters();
    peer.sender = sender;
    for (const e of parameters.encodings ?? []) { e.priority = "high"; e.networkPriority = "high"; }
    if (parameters.encodings?.length) sender.setParameters(parameters).catch(() => {});
    await pc.setLocalDescription();
    if (current()) signal(cid, { n: peer.attempt, fromMic: true, offer: pc.localDescription!.toJSON(), captureMs: captureMs(), near: mine });
  }

  function reconcile() {
    if (!live || !ice) return;
    const wanted = new Map(listeners.map((l) => [l.cid, l]));
    for (const [cid, peer] of peers) if (wanted.get(cid)?.mine !== peer.near) closePeer(cid); // gone, or the person changed rooms
    for (const [cid, listener] of wanted) if (!peers.has(cid)) void openPeer(listener).catch(warn);
    onChange();
  }

  // ---------- lifecycle ----------

  function stop() {
    if (!stream) return;
    for (const track of stream.getTracks()) track.stop();
    stream = null;
    listeners = [];
    for (const cid of [...peers.keys()]) closePeer(cid);
    context?.close().catch(() => {});
    context = capture = feedback = null;
    loudestHeard = hearingSince = 0;
    level = 0;
    wakeLock?.release().catch(() => {});
    wakeLock = null;
    if (live) send({ t: "mic", on: false });
    live = false;
    clearInterval(diagnostics);
    setAudioSession("playback");
    onChange();
  }

  /** Back from another app or a call: the microphone resumes where it was. iOS calls that state "interrupted". */
  function wake() {
    if (context && context.state !== "running" && context.state !== "closed") context.resume().catch(() => {});
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });

  /** Every 2 s while singing: what this phone picks up and sends, so a report of delay or low voice can be explained. */
  function diagnose() {
    if (!live || !stream) return;
    const s = stream.getAudioTracks()[0]?.getSettings() as (MediaTrackSettings & { latency?: number }) | undefined;
    send({
      t: "report", info: {
        what: "mic", peak: Math.round(loudest * 1000) / 1000, sent, skipped, playsHere: playsOnPhone,
        peers: Array.from(peers.values(), (p) => `${p.near ? "near" : "far"}:${p.pc.connectionState}:${p.channel?.readyState ?? "-"}:${p.channel?.bufferedAmount ?? 0}`),
        ec: s?.echoCancellation, agc: s?.autoGainControl, ns: s?.noiseSuppression, rate: context?.sampleRate, lat: s?.latency, base: context ? Math.round(context.baseLatency * 1000) : null,
        ctx: context?.state, agent: navigator.userAgent.slice(-60),
      },
    });
    loudest = sent = skipped = 0;
  }

  function status(): string {
    if (!stream) return "";
    const now = Date.now();
    if (!metering() && now - openedAt > 1000 && (!live || !feedback || now - feedback.heardAt > 3000)) return "Toque na tela para ligar sua voz.";
    if (!live) return "Microfone pronto. Ninguém ouve até a sua vez.";
    if (!listeners.length) return "Nenhuma tela recebendo sua voz.";
    if (!feedback || now - feedback.at > 2000 || unreachedMine()) return now - openedAt > 12_000 && unreached() ? "Ainda não achei a TV. Use o mesmo Wi-Fi dela." : "Ligando sua voz à TV…";
    if (!feedback.playing) return "A TV recebe sua voz, mas está com o som travado. Toque na tela dela.";
    if (now - feedback.heardAt > 3000) return "Ligado à TV. Fale perto do celular.";
    if (now - cutAt < 6000) return "A TV está te ouvindo. Cortamos um apito: afaste o celular da TV.";
    // A weak voice forces the TV to amplify more, and that is what makes it howl: closer to the mouth fixes both.
    if (now - hearingSince > 5000 && loudestHeard < FAINT) return "A TV está te ouvindo baixo. Segure o celular perto da boca, como um microfone.";
    // Says where the voice travels and how late it arrives, so a slow TV can be told from a slow network.
    const way = feedback.route === "home" ? "direto pelo Wi-Fi" : feedback.route === "relay" ? "pelo servidor" : feedback.route === "direct" ? "direto, pela internet" : "";
    const detail = way && feedback.delay ? ` Vai ${way}, em ${Math.round(feedback.delay / 10) * 10} ms.` : "";
    if (feedback.loss > 5 || feedback.delay > 300) return `A TV está te ouvindo, mas a rede está oscilando.${detail}`;
    return `A TV está te ouvindo. Ligação ${feedback.delay && feedback.delay < 120 ? "ótima" : "boa"}.${detail}`;
  }
  const unreachedMine = () => listeners.some((l) => l.mine && peers.get(l.cid)?.pc.connectionState !== "connected");

  return {
    status, stop, wake,
    isOpen: () => stream !== null,
    isLive: () => live,
    /** With the meter asleep on this device, what the TV hears counts. */
    level: () => (metering() ? level : feedback && Date.now() - feedback.at < 1000 ? feedback.level : 0),
    /** Open but picking up nothing: another app may be holding the microphone. */
    isDeaf: () => metering() && level < 0.002,
    connectionStates: () => Array.from(peers.values(), (p) => p.pc.connectionState),

    async open({ playsHere }: { playsHere: boolean }) {
      setAudioSession("play-and-record");
      playsOnPhone = playsHere;
      const ctx = new AudioContext({ latencyHint: 0 }); // born inside the touch, as the iPhone requires
      void ctx.resume();
      // The phone's own voice processing favours the mouth next to it over the room: measured on a TV, the raw
      // microphone picked up the singer only 2 to 8 times louder than their own voice coming back from the speaker,
      // which left no room to amplify without a howl. With the music playing on this device, noise suppression stays
      // off so that it does not fight the echo canceller over the music.
      const constraints: MediaTrackConstraints & { latency: ConstrainDouble } =
        { echoCancellation: true, noiseSuppression: !playsHere, autoGainControl: true, channelCount: 1, latency: { ideal: 0 } };
      let opened: MediaStream;
      try { opened = await navigator.mediaDevices.getUserMedia({ audio: constraints }); }
      catch (error) { void ctx.close(); setAudioSession("playback"); throw error; }
      stream = opened;
      const track = opened.getAudioTracks()[0]!;
      track.contentHint = "music"; // singing, not a conversation: no speech gating
      track.onended = stop;
      context = ctx;
      openedAt = Date.now();
      startCapture(ctx, opened).catch(warn);
      navigator.wakeLock?.request("screen").then((lock) => { if (stream) wakeLock = lock; else void lock.release(); }, () => {});
      onChange();
    },
    goLive() {
      if (!stream || live) return;
      live = true;
      send({ t: "mic", on: true });
      clearInterval(diagnostics);
      diagnostics = setInterval(diagnose, 2000);
      onChange();
    },
    /** After a drop this is a new connection for the room: everything is set up again. */
    reconnected(servers: IceServer[]) {
      ice = servers;
      for (const cid of [...peers.keys()]) closePeer(cid);
      if (live) send({ t: "mic", on: true });
    },
    setListeners(list: Listener[]) { listeners = list; reconcile(); },
    heard(m: Extract<ServerMessage, { t: "hearing" }>) {
      if (!m.mine && listeners.some((l) => l.mine)) return; // the screen in front of the person is the one that matters
      const now = Date.now();
      if (feedback && m.cuts > feedback.cuts) cutAt = now;
      feedback = { ...m, at: now, heardAt: m.level > AUDIBLE ? now : (feedback?.heardAt ?? 0) };
      if (m.level > AUDIBLE) { loudestHeard = Math.max(m.level, loudestHeard * 0.97); if (!hearingSince) hearingSince = now; }
    },
    async receive(from: string, data: SignalData) {
      if (data.fromMic) return; // the duet partner's voice arriving at this device
      const peer = peers.get(from);
      if (!peer || data.n !== peer.attempt) return; // answer to an old attempt
      if (data.answer) {
        await peer.pc.setRemoteDescription({ type: "answer", sdp: forSinging(data.answer.sdp ?? "") });
        peer.answered = true;
        for (const c of peer.queued) await peer.pc.addIceCandidate(c).catch(() => {});
      } else if (data.candidate) {
        if (peer.answered) await peer.pc.addIceCandidate(data.candidate).catch(() => {});
        else peer.queued.push(data.candidate);
      }
    },
  };
}
const warn = (error: unknown) => console.warn("microphone:", error);
