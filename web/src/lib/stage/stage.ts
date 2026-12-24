// A screen of the party: plays the video, follows the leading screen and receives the voices.
import type { ClientMessage, Clock, IceServer, RoomState } from "../../../../shared/protocol";
import playbackUrl from "../audio/playback.worklet.ts?worker&url";
import type { Incoming } from "../connection";
import { openVoice, type Voice } from "./voice";
import { loadYouTube, PlayerState, type YouTubePlayer } from "./youtube";

export type Stage = Awaited<ReturnType<typeof createStage>>;
type StageOptions = {
  send: (m: ClientMessage) => unknown; now: () => number; synced: () => boolean;
  /** The browser refused to play sound: the screen must ask for a touch. */
  onBlocked: (blocked: boolean) => void;
  /** The singer's video is stuck in an ad or offline: the other screens wait. */
  onWaiting: (waiting: boolean) => void;
};

const OFFSET_KEY = "oktavo.offset";
const COARSE = 0.25; // seconds of difference that call for a pause or a jump
const FINE = 0.035; // difference nobody notices

/** Downloads what a stage needs, so that opening one does not wait for the network. */
export function prepareStage() {
  loadYouTube().catch(() => {}); // opening the stage tries again and tells the person
  fetch(playbackUrl).catch(() => {});
}

export async function createStage(host: HTMLElement, { send, now, synced, onBlocked, onWaiting }: StageOptions) {
  // Born before any await, so that the person's touch counts.
  const ctx = new AudioContext({ latencyHint: 0 });
  void ctx.resume();
  const [YT] = await Promise.all([loadYouTube(), ctx.audioWorklet.addModule(playbackUrl)])
    .catch((error: unknown) => { void ctx.close(); throw error; });

  const voices = new Map<string, Voice>(); // one per open microphone; two in a duet
  let resolveIce!: (servers: IceServer[]) => void;
  let ice = new Promise<IceServer[]>((resolve) => { resolveIce = resolve; });
  let iceKnown = false;

  let state: RoomState | null = null, reference: Clock | null = null;
  let ready = false, playing: number | null = null, loaded: number | null = null, failedEarly = false;
  let muted = false, silenced = false, silencedAt = 0;
  let idleSince = Date.now(), nudgedAt = 0, movedAt = Date.now(), lastPosition = -1;
  let settled = true, leaderSince = 0, wasLeader = false; // a new leader first catches up with the party
  let resumeTimer: ReturnType<typeof setTimeout> | undefined, holding = false, freeAt = 0, jumps = 0;
  let pending: { kind: "load" | "seek"; at: number } | null = null, lastDrift: number | null = null, samples: number[] = [];
  const cost = { load: 1, seek: 0.4 }; // seconds this device takes, learned by use
  let offset = Number(localStorage.getItem(OFFSET_KEY)) || 0;
  let reported = "";

  const soundless = () => ctx.state !== "running";
  const blocked = (is: boolean) => onBlocked(is || muted || soundless());
  setTimeout(() => { if (ctx.state !== "closed" && soundless()) onBlocked(true); }, 600);

  const position = () => player.getCurrentTime?.() ?? 0;
  const duration = () => player.getDuration?.() ?? 0;

  const player: YouTubePlayer = new YT.Player(host.appendChild(document.createElement("div")), {
    width: "100%", height: "100%",
    playerVars: { playsinline: 1, rel: 0, controls: 0, disablekb: 1, origin: location.origin },
    events: {
      onReady() { ready = true; play(); },
      onStateChange({ data }) {
        if (data === PlayerState.PLAYING) {
          blocked(false);
          if (playing !== null && !state?.paused) report("playing", data);
          if (pending) { cost[pending.kind] = Math.min(5, (cost[pending.kind] + (Date.now() - pending.at) / 1000) / 2); pending = null; }
          // Preparing during the countdown, or joined during a pause: ready, but still.
          if (playing === null) { player.pauseVideo(); player.seekTo(0, true); } else if (state?.paused) player.pauseVideo();
        }
        if (data === PlayerState.PLAYING || data === PlayerState.PAUSED) shareClock();
        if (data === PlayerState.ENDED && playing !== null) send({ t: "ended", key: playing });
      },
      onError() { if (playing !== null) send({ t: "failed", key: playing }); else failedEarly = true; },
    },
  });

  // ---------- video ----------

  const leaderPosition = () => (reference ? reference.position + (reference.playing ? (now() - reference.at) / 1000 : 0) : 0);
  const applyVolume = () => { player.setVolume(silenced || playing === null ? 0 : (state?.volumes.music ?? 0)); };
  function silence(is: boolean) { silenced = is; silencedAt = Date.now(); applyVolume(); }
  function cancelHold() { clearTimeout(resumeTimer); holding = false; }
  function mute() { muted = true; player.mute(); }

  function load(song: NonNullable<RoomState["current"]>, startSeconds: number) {
    loaded = song.key;
    failedEarly = false;
    pending = { kind: "load", at: Date.now() };
    if (soundless()) mute();
    player.loadVideoById({ videoId: song.id, startSeconds });
  }

  function play() {
    const s = state;
    if (!ready || !s) return;
    if (s.leader && !wasLeader) { leaderSince = Date.now(); settled = !(playing !== null && reference?.playing); }
    wasLeader = s.leader;
    const song = s.current;
    if (s.phase !== "singing" || !song) {
      playing = lastDrift = null;
      cancelHold();
      blocked(false);
      if (s.phase !== "calling" || !song) { if (loaded !== null) player.stopVideo(); loaded = null; }
      else if (loaded !== song.key) { player.setVolume(0); load(song, 0); }
      return;
    }
    if (playing !== song.key) {
      // Without the room's time there is no telling where the party is.
      if (s.clock?.playing && !synced()) return;
      playing = song.key;
      reference = s.clock;
      samples = [];
      jumps = 0;
      idleSince = leaderSince = movedAt = Date.now();
      settled = !reference?.playing;
      silence(Boolean(reference?.playing)); // whoever joins midway only hears it once in place
      if (loaded !== playing) load(song, reference ? Math.max(0, leaderPosition() + (reference.playing ? cost.load + 0.3 : 0)) : 0);
      else if (failedEarly) send({ t: "failed", key: playing });
      else {
        if (reference && leaderPosition() > 1) player.seekTo(leaderPosition() + (reference.playing ? cost.seek : 0), true);
        if (!s.paused) player.playVideo();
      }
    } else if (s.paused) { cancelHold(); player.pauseVideo(); }
    else if (!holding && !waitForLeader() && player.getPlayerState?.() === PlayerState.PAUSED) player.playVideo();
    applyVolume();
  }

  /** Tells the server why the video does not move: a TV has no console to look at. */
  function report(what: string, playerState?: number) {
    const key = `${what} ${playing} ${muted}`;
    if (reported === key) return;
    reported = key;
    send({
      t: "report", info: {
        what, playerState, muted, playerMuted: player.isMuted?.(), audio: ctx.state, position: position(), loaded: player.getVideoLoadedFraction?.(), cost,
        touched: navigator.userActivation?.hasBeenActive, agent: navigator.userAgent.slice(-60),
      },
    });
  }

  const stuck = () => Date.now() - movedAt > 1000;
  const follows = () => !state?.leader || !settled;
  const waitForLeader = () => Boolean(follows() && reference?.stalled && now() - reference.at < 4000);

  /** The leading screen tells everyone where it is, every second and whenever something changes. */
  function shareClock() {
    if (playing === null || !state?.leader || !settled || !synced()) return;
    reference = {
      key: playing, position: position(), duration: duration(), at: now(),
      playing: player.getPlayerState?.() === PlayerState.PLAYING && !stuck(), stalled: !state.paused && stuck(),
    };
    send({ t: "clock", ...reference });
  }

  /** Follows the leading screen, late enough for the voice to arrive together. */
  function align() {
    const s = state;
    if (!ready || !s) return;
    if (s.phase === "singing" && playing !== s.current?.key) play();
    if (playing === null) return onWaiting(false);
    const playerState = player.getPlayerState?.() ?? PlayerState.UNSTARTED, time = Date.now(), here = position(), waiting = waitForLeader(), wasStuck = stuck();
    if (here !== lastPosition || s.paused || holding || waiting) movedAt = time;
    lastPosition = here;
    if (stuck() !== wasStuck) shareClock();
    onWaiting(waiting && !s.paused);

    if (playerState === PlayerState.PLAYING || s.paused || holding || waiting) idleSince = time;
    else if (time - idleSince > 2500) {
      report("stopped", playerState);
      // The TV refused to start with sound: start silent, so the party does not stare at a cover.
      if (!muted && (playerState === PlayerState.UNSTARTED || playerState === PlayerState.PAUSED || playerState === PlayerState.CUED)) { mute(); player.playVideo(); }
      if (time - idleSince > 4000) blocked(true);
    }
    if (silenced && time - silencedAt > 6000) silence(false);
    if (!settled && s.leader && time - leaderSince > 8000) settled = true;

    if (s.paused || waiting) {
      if (waiting && !s.paused) { nudgedAt = 0; if (playerState === PlayerState.PLAYING) return player.pauseVideo(); }
      // Everybody stops on the same frame.
      const target = waiting || (follows() && reference && !reference.playing) ? reference : null;
      if (target && playerState === PlayerState.PAUSED && time > freeAt && Math.abs(target.position - here) > 0.15) { player.seekTo(target.position, true); freeAt = time + 1500; }
      return;
    }
    // The device stopped the video by itself (locked screen, a call, a touch on the player): resume.
    if (playerState === PlayerState.PAUSED && !holding && time - nudgedAt > 1500) { nudgedAt = time; player.playVideo(); }
    if (!follows() || !reference?.playing || playerState !== PlayerState.PLAYING || holding || stuck() || time < freeAt) { samples = []; return; }

    // Duet in different homes: whoever sings here needs the music on time, without waiting for the other voice.
    let latest = -Infinity;
    if (!s.singerHere && !s.leader) for (const v of voices.values()) if (v.arriving()) latest = Math.max(latest, v.delay());
    const target = leaderPosition() - (latest > -Infinity ? (latest + offset) / 1000 : 0);
    samples.push(target - here);
    if (samples.length < (Math.abs(samples[0]!) > COARSE ? 3 : 9)) return;
    const drift = samples.sort((a, b) => a - b)[samples.length >> 1]!;
    samples = [];
    lastDrift = drift;
    correct(drift, target);
  }

  function correct(drift: number, target: number) {
    const size = Math.abs(drift), time = Date.now();
    if (size < COARSE) {
      if (silenced) silence(false);
      jumps = 0;
      if (state?.leader) settled = true;
    }
    if (drift > 0.7 || drift < -4) {
      // Aims a little ahead: arriving early is solved by waiting, arriving late only by another jump.
      if (++jumps > 1) silence(true);
      pending = { kind: "seek", at: time };
      player.seekTo(Math.max(0, target + cost.seek + 0.25), true);
      freeAt = time + 400 + Math.max(0, jumps - 3) * 3000; // a network that cannot keep up: insist less and less
    } else if (drift < -COARSE) {
      player.pauseVideo();
      holding = true;
      resumeTimer = setTimeout(() => { holding = false; if (playing !== null && !state?.paused) player.playVideo(); }, size * 1000 - 30);
      freeAt = time + size * 1000 + 200;
    } else if (size > FINE) {
      // Small drift: changes the speed for a moment, without the hiccup of a jump.
      const step = size > COARSE ? 0.5 : 0.25, ms = (size / step) * 1000;
      player.setPlaybackRate(drift > 0 ? 1 + step : 1 - step);
      setTimeout(() => player.setPlaybackRate(1), ms);
      freeAt = time + ms + 300;
    }
  }

  // ---------- voices ----------

  /** The voice of that microphone, created the first time something arrives from it. */
  function voiceOf(cid: string) {
    if (!state?.mics.includes(cid)) return null;
    let voice = voices.get(cid);
    if (!voice) {
      voice = openVoice({ ctx, host, ice, signal: (data) => send({ t: "signal", to: cid, data }), report: (info) => send({ t: "report", info }), onBlocked: blocked });
      voice.setVolume(state.volumes.voice);
      voices.set(cid, voice);
    }
    return voice;
  }
  function closeVoices(keep: string[] = []) {
    for (const [cid, voice] of voices) if (!keep.includes(cid)) { voice.dispose(); voices.delete(cid); }
  }

  const timers = [
    setInterval(() => {
      for (const [from, v] of voices) send({ t: "hearing", from, level: v.level(), playing: v.playing(), delay: Math.round(v.delay()), loss: Math.round(v.loss() * 100), cuts: v.cuts(), route: v.route() });
    }, 300),
    setInterval(align, 100),
    setInterval(() => { for (const v of voices.values()) v.measure().catch(() => {}); shareClock(); }, 1000),
  ];

  return {
    receive(m: Incoming) {
      if (m.t === "hello") {
        if (iceKnown) ice = Promise.resolve(m.ice); else { iceKnown = true; resolveIce(m.ice); }
      } else if (m.t === "clock") { if (m.key === playing) reference = m; }
      else if (m.t === "signal") { if (m.data.fromMic) voiceOf(m.from)?.receive(m.data).catch((e: unknown) => console.warn("voice:", e)); }
      else if (m.t === "state") {
        state = m;
        closeVoices(m.mics);
        for (const v of voices.values()) v.setVolume(m.volumes.voice);
        play();
      }
    },
    /** After a touch on the screen browsers release video and sound. */
    unlock() {
      void ctx.resume();
      if (muted) {
        muted = false;
        player.unMute();
        applyVolume();
        for (const ms of [300, 1200, 3500]) setTimeout(() => { if (ready && playing !== null) report(`touch+${ms}`, player.getPlayerState?.()); }, ms);
      }
      for (const a of host.querySelectorAll("audio")) a.play().catch(() => {});
      if (playing !== null && !state?.paused) player.playVideo();
      idleSince = Date.now();
      setTimeout(() => blocked(false), 400); // the button leaves after the touch, so the click does not fall on the video
    },
    remaining: () => (playing !== null && duration() ? duration() - position() : Infinity),
    levelOf: (cid: string) => voices.get(cid)?.level() ?? 0,
    progress: () => { const d = duration(); return d ? Math.min(1, position() / d) : 0; },
    adjust(ms: number) {
      offset = Math.max(-500, Math.min(1000, offset + ms));
      localStorage.setItem(OFFSET_KEY, String(offset));
      return offset;
    },
    /** For the technical panel and the tests. */
    metrics() {
      const all = [...voices.values()], [first] = all;
      return {
        position: position(), offset, leader: state?.leader ?? false, drift: lastDrift === null ? null : Math.round(lastDrift * 1000), voices: all.length, output: ctx.state,
        connection: first?.state() ?? null, raw: first?.usingRaw() ?? false, voiceDelay: first?.delay() ?? 0, level: first?.level() ?? 0, levels: all.map((v) => v.level()),
        gain: first?.gain() ?? 1, loss: first?.loss() ?? 0, cuts: all.reduce((n, v) => n + v.cuts(), 0),
      };
    },
    destroy() {
      cancelHold();
      timers.forEach(clearInterval);
      closeVoices();
      void ctx.close();
      player.destroy();
      host.replaceChildren();
    },
  };
}
