// Everything the phone knows and does during a party. The components only draw it.
import { getContext, setContext, tick } from "svelte";
import type { ClientMessage, ReactionKind, RoomState, ServerMessage, SongView, Video } from "../../../shared/protocol";
import { createMicrophone } from "../lib/audio/microphone";
import { connect, type Connection, type Incoming } from "../lib/connection";
import { keepAwake } from "../lib/platform";
import { clearSession, readSession, saveSession } from "../lib/session";
import type { Stage } from "../lib/stage/stage";
import { BADGES } from "../lib/ui/badges";
import { Countdown } from "../lib/ui/countdown.svelte";
import { rememberPhoto, savedPhoto, uploadPhoto } from "./photo";
import { Songbook } from "./songbook.svelte";

export type Tab = "Stage" | "Songs" | "Queue";
export const TABS: readonly Tab[] = ["Stage", "Songs", "Queue"];
type View = "door" | "inside" | "gone";
type Reaction = Extract<ServerMessage, { t: "reaction" }>;

const KEYS = { token: "oktavo.token", name: "oktavo.name", badge: "oktavo.badge", tab: "oktavo.tab", room: "oktavo.room", mic: "oktavo.mic" } as const;
const TOAST_MS = 3500, BUSY_MS = 10_000, DEAF_MS = 4000;

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
function deviceToken() {
  let token = localStorage.getItem(KEYS.token);
  if (!token) localStorage.setItem(KEYS.token, (token = hex(crypto.getRandomValues(new Uint8Array(16)))));
  return token;
}
/** Browsers only vibrate after a touch on the page. */
export function vibrate(pattern: number | number[]) { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(pattern); }

export class PhoneParty {
  readonly code = location.pathname.split("/")[2]!.toUpperCase();
  readonly canRecord = Boolean(navigator.mediaDevices);
  readonly songbook = new Songbook();
  readonly countdown = new Countdown();

  room = $state.raw<RoomState | null>(null);
  view = $state<View>("door");
  gone = $state({ title: "Essa sala não existe mais", text: "Confira o código na TV ou leia o QR de novo." });
  /** "tv" or "c-…": standing in front of that screen. null: watching the party on this device. */
  screen = $state<string | null>(null);
  tab = $state<Tab>("Stage");
  /** Which way the next section comes in from. */
  side = $state(0);
  name = $state(localStorage.getItem(KEYS.name) ?? "");
  badge = $state(0);
  photo = $state.raw<string | null>(savedPhoto());
  photoPending = Boolean(savedPhoto());

  offline = $state(false);
  waiting = $state(false);
  blocked = $state(false);
  toast = $state("");
  /** A request is on its way: the button that sent it waits. */
  busy = $state<string | null>(null);
  results = $state.raw<Video[] | null>(null);
  query = $state("");
  /** A suggestion tapped outside the songs tab, for that tab to look up. */
  wanted = $state("");
  progress = $state(0);
  remaining = $state("");

  micOpen = $state(false);
  micOpening = $state(false);
  micStatus = $state("");

  stage: Stage | null = null;
  onReaction: (r: Reaction) => void = () => {};
  #connection: Connection | null = null;
  #token = deviceToken();
  #hello: Extract<Incoming, { t: "hello" }> | null = null;
  #heat = 0;
  /** Reactions received while on stage in this song. */
  applause = 0;
  #myTurnBefore = false;
  #leaving = false;
  #uploading = false;
  #deafSince = 0;
  #toastTimer: ReturnType<typeof setTimeout> | undefined;
  #busyTimer: ReturnType<typeof setTimeout> | undefined;
  readonly mic = createMicrophone({ send: (m) => this.#connection?.send(m), onChange: () => this.#readMic() });

  // ---------- derived ----------

  me = $derived(this.room?.me ?? null);
  self = $derived(this.room?.people.find((p) => p.id === this.me) ?? null);
  song = $derived(this.room?.current ?? null);
  phase = $derived(this.room?.phase ?? "idle");
  here = $derived(this.room?.people.filter((p) => p.present) ?? []);
  isHost = $derived(this.me !== null && this.room?.host === this.me);
  myTurn = $derived(this.sings(this.song));
  onStage = $derived(this.myTurn && this.phase === "singing");
  lit = $derived(this.phase === "singing" && this.me !== null && (this.room?.lights.includes(this.me) ?? false));
  /** The turn has come and the microphone is closed. */
  micMissing = $derived(this.myTurn && !this.micOpen && this.canRecord);

  constructor() {
    const badge = Number(localStorage.getItem(KEYS.badge) ?? Math.floor(Math.random() * BADGES.length));
    this.badge = BADGES[badge] ? badge : 0;
    const tab = sessionStorage.getItem(KEYS.tab) as Tab | null;
    if (tab && TABS.includes(tab)) this.tab = tab;

    // Whoever already joined this room goes straight back to where they were. A QR read just now beats the old place.
    const asked = new URLSearchParams(location.search).get("t"), before = readSession("phone");
    const reloaded = sessionStorage.getItem(KEYS.room) === this.code, same = before?.code === this.code;
    this.screen = before && same && (reloaded || asked === null) ? before.screen : asked;
    this.askWhere = asked === null;
    if (same && this.name) this.enter(this.name);

    $effect(() => {
      const mic = setInterval(() => this.#readMic(), 100), heat = setInterval(() => { this.#heat = Math.max(0, this.#heat - 0.02); }, 160);
      return () => { clearInterval(mic); clearInterval(heat); };
    });
  }
  /** Only a link without a screen asks where the person is. */
  readonly askWhere: boolean;
  /** What a stage on this device needs from the connection. */
  readonly link = {
    send: (m: ClientMessage) => this.#connection?.send(m),
    now: () => this.#connection?.now() ?? Date.now(),
    synced: () => this.#connection?.synced() ?? false,
  };

  // ---------- helpers for the screens ----------

  /** Sings the song: whoever asked for it or the duet partner. */
  sings(song: SongView | null | undefined) { return Boolean(song && this.me && (song.owner === this.me || song.partner === this.me)); }
  nameOf(id: string | null) { return this.room?.people.find((p) => p.id === id)?.name ?? ""; }
  /** "Você", "Você e Bia" or the singer's name. */
  singerName(song: SongView) {
    if (!this.sings(song)) return song.name;
    return song.partner ? `Você e ${this.nameOf(song.partner === this.me ? song.owner : song.partner)}` : "Você";
  }
  duetLabel(song: SongView) {
    return song.partner ? `Desfazer dueto com ${this.nameOf(song.partner)}` : song.invited ? `Esperando ${this.nameOf(song.invited)}…` : "Chamar para dueto";
  }
  /** How excited the audience is, 0 to 1. */
  heat() { return this.#heat; }

  say(text: string, ms = TOAST_MS) {
    this.toast = text;
    clearTimeout(this.#toastTimer);
    this.#toastTimer = setTimeout(() => { this.toast = ""; }, ms);
  }
  send(m: ClientMessage) {
    if (this.#connection?.send(m)) return true;
    this.say("Sem conexão. Tentando voltar…");
    return false;
  }
  /** Sends and holds that button until the answer comes. */
  request(button: string, m: ClientMessage) {
    if (!this.send(m)) return;
    this.busy = button;
    clearTimeout(this.#busyTimer);
    this.#busyTimer = setTimeout(() => this.#free(), BUSY_MS);
  }
  #free() { clearTimeout(this.#busyTimer); this.busy = null; }

  addSong(link: string, button = link) { this.request(button, { t: "add", link }); }
  react(kind: ReactionKind) { return this.send({ t: "react", kind }); }

  goTo(tab: Tab) {
    this.side = Math.sign(TABS.indexOf(tab) - TABS.indexOf(this.tab));
    this.tab = tab;
    sessionStorage.setItem(KEYS.tab, tab);
    scrollTo(0, 0);
  }

  // ---------- joining and leaving ----------

  enter(name: string) {
    this.name = name;
    this.view = "inside";
    this.#remember();
    rememberPhoto(this.photo);
    keepAwake();
    this.#connection?.stop();
    this.#connection = connect(this.code, () => ({ t: "join", token: this.#token, name: this.name, screen: this.screen, badge: this.badge }), (m) => this.#receive(m));
  }
  /** Keeps the party and the person's place, to come straight back after a reload. */
  #remember() {
    localStorage.setItem(KEYS.name, this.name);
    localStorage.setItem(KEYS.badge, String(this.badge));
    sessionStorage.setItem(KEYS.room, this.code);
    saveSession("phone", { code: this.code, screen: this.screen });
  }
  beforeUnload() {
    if (!this.room) return;
    this.#remember();
    if (this.mic.isOpen() && this.myTurn) sessionStorage.setItem(KEYS.mic, String(this.song!.key)); else sessionStorage.removeItem(KEYS.mic);
  }
  leave() { this.#leaving = this.send({ t: "leave" }); }

  updateProfile(name: string, badge: number, photo: string | null) {
    if (!this.send({ t: "profile", name, badge })) return;
    this.name = name;
    this.badge = badge;
    if (photo !== this.photo) { this.photo = photo; this.photoPending = true; rememberPhoto(photo); }
    this.#remember();
    void this.#uploadPhoto();
  }
  async #uploadPhoto() {
    if (!this.photoPending || this.#uploading || !this.room) return;
    this.photoPending = false;
    if (!this.photo && !String(this.self?.face).includes("|")) return;
    this.#uploading = true;
    try { await uploadPhoto(this.code, this.#token, this.photo); }
    catch { this.say("A foto não subiu. Seu emblema aparece no lugar."); }
    this.#uploading = false;
    if (this.photoPending) void this.#uploadPhoto();
  }

  switchScreen() {
    this.mic.stop();
    const screen = this.screen === null ? "tv" : null;
    if (!this.send({ t: "watch", screen })) return;
    this.screen = screen;
    this.#remember();
  }
  attachStage(stage: Stage | null) {
    this.stage = stage;
    if (!stage) { this.blocked = this.waiting = false; return; }
    if (this.#hello) stage.receive(this.#hello);
    if (this.room) stage.receive(this.room);
  }

  // ---------- microphone ----------

  #readMic() {
    const { mic } = this;
    this.micOpen = mic.isOpen();
    if (!this.micOpen || !mic.isDeaf()) this.#deafSince = 0; else this.#deafSince ||= Date.now();
    this.micStatus = this.#deafSince && Date.now() - this.#deafSince > DEAF_MS ? "O microfone abriu, mas não está captando nada. Feche outros apps que o usem." : mic.status();
  }
  async openMic() {
    if (this.micOpening) return false;
    this.micOpening = true;
    const slow = setTimeout(() => this.say("Responda ao pedido de permissão do microfone."), 4000);
    try {
      await this.mic.open({ playsHere: this.screen === null });
      if (this.myTurn) this.mic.goLive();
    } catch (error) {
      if ((error as Error).name !== "NotAllowedError") this.say("Não consegui abrir o microfone.");
      // On the iPhone a refusal lasts until a reload, and reloading takes nobody off the stage.
      else this.say("GestureEvent" in window ? "Microfone recusado. Recarregue a página e toque em Permitir." : "Microfone bloqueado. Toque no ícone ao lado do endereço e permita.", 8000);
    }
    clearTimeout(slow);
    this.micOpening = false;
    if (!this.room) this.mic.stop();
    this.#readMic();
    return this.micOpen;
  }
  toggleMic() { if (this.mic.isOpen()) this.mic.stop(); else void this.openMic(); }
  async startSinging() {
    if (this.micMissing && !(await this.openMic())) return;
    this.send({ t: "start" });
  }

  // ---------- messages ----------

  #receive(m: Incoming) {
    this.stage?.receive(m);
    switch (m.t) {
      case "state": return this.#update(m);
      case "down": this.offline = true; return;
      case "hello": this.offline = false; this.#hello = m; this.mic.reconnected(m.ice); if (this.room?.listeners) this.mic.setListeners(this.room.listeners); return;
      case "hearing": return this.mic.heard(m);
      case "signal": this.mic.receive(m.from, m.data).catch((e: unknown) => console.warn("microphone:", e)); return;
      case "reaction": this.#heat = Math.min(1, this.#heat + 0.18); this.applause++; if (this.screen === null) this.onReaction(m); return;
      case "clock": {
        this.progress = m.duration ? m.position / m.duration : 0;
        const left = Math.max(0, Math.round(m.duration - m.position));
        this.remaining = `Faltam ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
        return;
      }
      case "error":
        this.say(m.message);
        this.#free();
        if (!this.room) { this.#connection?.stop(); this.offline = false; this.view = "door"; } // they were not let in
        return;
      case "added": this.say("Tá na fila!"); this.query = ""; this.results = null; this.#free(); this.goTo("Stage"); return;
      case "results": this.results = m.list; this.#free(); return;
      case "noRoom": return this.#end();
      case "removed":
        this.gone = this.#leaving ? { title: "Até a próxima", text: "Para voltar, leia o QR da TV." } : { title: "Você foi retirado da festa", text: "Fale com quem comanda a festa." };
        return this.#end();
    }
  }

  #update(next: RoomState) {
    const first = !this.room, wasOnStage = this.onStage;
    this.room = next;
    this.countdown.start(next.remainingMs);
    this.#connection?.setBusy(next.phase !== "idle");
    this.songbook.remember([next.current, ...next.queue].filter((s): s is SongView => s?.owner === next.me));
    if (first) {
      void this.#uploadPhoto();
      // Reloaded while singing: the microphone that was open comes back by itself.
      if (this.myTurn && next.phase !== "voting" && sessionStorage.getItem(KEYS.mic) === String(next.current?.key) && !this.mic.isOpen()) void this.openMic();
      void tick().then(() => scrollTo(0, 0)); // the iPhone keyboard leaves the page scrolled
    }
    if (this.mic.isLive() && !this.myTurn) this.mic.stop();
    else if (this.mic.isOpen() && this.myTurn) this.mic.goLive();
    if (next.listeners) this.mic.setListeners(next.listeners);
    if (this.onStage && !wasOnStage) { this.#heat = 0; this.applause = 0; this.progress = 0; this.remaining = ""; scrollTo(0, 0); }
    if (this.myTurn && !this.#myTurnBefore) { this.goTo("Stage"); vibrate([200, 100, 200]); }
    this.#myTurnBefore = this.myTurn;
  }

  #end() {
    this.#connection?.stop();
    this.mic.stop();
    this.offline = false;
    sessionStorage.removeItem(KEYS.room);
    clearSession("phone");
    this.room = null;
    this.view = "gone";
  }
}

const CONTEXT = Symbol("party");
export const provideParty = (party: PhoneParty): PhoneParty => setContext(CONTEXT, party);
export const useParty = () => getContext<PhoneParty>(CONTEXT);
