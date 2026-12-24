// One Durable Object per party: owns the state, the sockets and the clock everybody follows.
// Voice never passes through here; this object only introduces the phone and the screens to each other.
import { DurableObject } from "cloudflare:workers";
import {
  type ClientMessage, type Clock, EXTRA_SCREEN, MAX_SCREENS, REACTIONS, type RoomState, ROUTES, type ServerMessage, SHARED_SCREEN, type Volumes,
} from "../shared/protocol";
import type { Env } from "./index";
import { iceServers } from "./ice";
import { Party, PartyError, type Snapshot } from "./party";
import { describe, search, videoId } from "./youtube";

/** What must survive hibernation, stored on the socket itself. */
type Conn = {
  cid: string; // address used for signaling
  role?: "tv" | "screen" | "phone"; // "screen" is an extra display without control
  id?: string;
  screen?: string; // the display this connection is, or the one the person is looking at
  isScreen?: boolean;
  mic?: boolean;
  net?: string; // network this connection came from
  stuckKey?: number; // song whose video never moved on this screen
};
/** Cheap to lose: rate limits and short-lived marks. */
type Scratch = { credits: number; creditedAt: number; adding: boolean; searchedAt: number; reactedAt: number; reports: number; stalledSince: number };
type Saved = { tvToken: string; party: Snapshot; volumes: Volumes; clock: Clock | null; lastUse: number; departures: [string, number][]; hostCheckAt: number; network?: string; discoverable?: boolean };

const HOUR = 3_600_000;
const EMPTY_ROOM_TTL = HOUR / 2;
const ROOM_TTL = 6 * HOUR;
const HOST_PATIENCE = 60_000;
const STALL_PATIENCE = 25_000; // longer than an ad that cannot be skipped
const MAX_KEPT = 2000;
const MAX_REPORTS = 900; // half an hour of singing, one every 2 s
const ANNOUNCE_EVERY = 45_000; // well inside the time a stage stays listed
const BURST = 200, PER_SECOND = 40;
const DEFAULT_VOLUMES: Volumes = { voice: 60, music: 60 };
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export class Room extends DurableObject<Env> {
  private party: Party | null = null;
  /** The latest reports from screens and singers, kept in memory only: what a maintainer reads to explain a bad night. */
  private readonly diagnostics: string[] = [];
  private tvToken = "";
  private volumes = DEFAULT_VOLUMES;
  private clock: Clock | null = null;
  private lastUse = Date.now();
  /** People whose last connection closed, and when they count as gone. A reload comes back sooner. */
  private departures = new Map<string, number>();
  private hostCheckAt = 0;
  /** The network of the TV that opened the stage, where phones may find it. */
  private network = "";
  private discoverable = true;
  private announcedAt = 0;
  private announced = "";
  private listed = false;
  private readonly conns = new Map<WebSocket, Conn>();
  private readonly scratch = new WeakMap<WebSocket, Scratch>();
  private flushing = false;
  private alarmAt = 0;
  private readonly grace: number;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.grace = Number(env.GRACE_MS) || 6000;
    for (const ws of ctx.getWebSockets()) this.conns.set(ws, ws.deserializeAttachment() as Conn);
    void ctx.blockConcurrencyWhile(async () => {
      const [saved, alarm] = await Promise.all([ctx.storage.get<Saved>("room"), ctx.storage.getAlarm()]);
      this.alarmAt = alarm ?? 0;
      if (saved) this.restore(saved);
    });
  }

  private restore(saved: Saved) {
    const code = saved.party.code;
    this.tvToken = saved.tvToken;
    this.volumes = saved.volumes;
    this.clock = saved.clock;
    this.lastUse = saved.lastUse;
    this.departures = new Map(saved.departures);
    this.hostCheckAt = saved.hostCheckAt;
    this.network = saved.network ?? "";
    this.discoverable = saved.discoverable ?? true;
    this.party = Party.restore(code, saved.party, () => this.changed());
    // After a restart no socket survives: whoever does not return soon counts as gone.
    for (const p of this.party.people.values()) if (p.present && !this.connected(p.id) && !this.departures.has(p.id)) this.departures.set(p.id, Date.now() + this.grace);
  }

  // ---------- called by the Worker ----------

  /** Claims this code for a new party. False when it is taken. */
  async create(code: string, tvToken: string) {
    if (this.party) return false;
    this.tvToken = tvToken;
    this.party = new Party(code, () => this.changed());
    this.lastUse = Date.now();
    this.save();
    this.schedule();
    return true;
  }

  async putPhoto(token: string, bytes: ArrayBuffer | null): Promise<204 | 403> {
    const person = this.party?.byToken(token);
    if (!person) return 403;
    if (bytes) await this.ctx.storage.put(`photo:${person.id}`, bytes);
    else await this.ctx.storage.delete(`photo:${person.id}`);
    this.party!.setPhoto(person.id, bytes ? Date.now().toString(36) : null);
    return 204;
  }

  async getPhoto(id: string) {
    return this.party?.people.get(id)?.photo ? ((await this.ctx.storage.get<ArrayBuffer>(`photo:${id}`)) ?? null) : null;
  }

  override async fetch(request: Request) {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    const conn: Conn = { cid: crypto.randomUUID().slice(0, 12), net: request.headers.get("x-network") ?? "" };
    server.serializeAttachment(conn);
    this.conns.set(server, conn);
    if (!this.party) {
      send(server, { t: "noRoom" });
      this.conns.delete(server);
      server.close(4004, "no room");
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---------- sockets ----------

  /** Reads, from a position on, what screens and singers reported. */
  readDiagnostics(from = 0) { return this.diagnostics.slice(from); }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const conn = this.conns.get(ws);
    if (!conn || !this.party || typeof raw !== "string" || raw.length > 16_384 || !this.spend(ws)) return;
    try {
      const m = JSON.parse(raw) as ClientMessage | null;
      if (m && typeof m === "object") await this.handle(ws, conn, this.party, m);
    } catch (e) {
      if (e instanceof PartyError) send(ws, { t: "error", message: e.message });
      else if (!(e instanceof SyntaxError)) console.error(e);
    }
  }

  override webSocketClose(ws: WebSocket) { this.drop(ws); }
  override webSocketError(ws: WebSocket) { this.drop(ws); }

  private drop(ws: WebSocket) {
    const conn = this.conns.get(ws);
    if (!conn) return;
    this.conns.delete(ws);
    if (!this.party || !conn.role) return;
    if (conn.id && !this.connected(conn.id)) {
      this.departures.set(conn.id, Date.now() + this.grace);
      if (this.party.host === conn.id) this.hostCheckAt = Date.now() + HOST_PATIENCE;
    }
    this.changed();
  }

  private connected(id: string) {
    for (const c of this.conns.values()) if (c.id === id) return true;
    return false;
  }

  private update(ws: WebSocket, conn: Conn, patch: Partial<Conn>) {
    Object.assign(conn, patch);
    ws.serializeAttachment(conn);
  }

  private notes(ws: WebSocket) {
    let s = this.scratch.get(ws);
    if (!s) this.scratch.set(ws, (s = { credits: BURST, creditedAt: Date.now(), adding: false, searchedAt: 0, reactedAt: 0, reports: 0, stalledSince: 0 }));
    return s;
  }

  /** Simple brake: a burst, refilled at a steady rate. */
  private spend(ws: WebSocket) {
    const s = this.notes(ws), now = Date.now();
    s.credits = Math.min(BURST, s.credits + ((now - s.creditedAt) / 1000) * PER_SECOND);
    s.creditedAt = now;
    if (s.credits < 1) return false;
    s.credits--;
    return true;
  }

  // ---------- messages ----------

  private async handle(ws: WebSocket, conn: Conn, party: Party, m: ClientMessage) {
    if (m.t === "ping") {
      if (conn.isScreen) this.announce(); // an idle stage stays listed while its screen is on
      return send(ws, { t: "pong", t0: m.t0, now: Date.now() });
    }
    if (!conn.role) return this.admit(ws, conn, party, m);
    switch (m.t) {
      case "ended": return this.isLeader(ws) ? party.finish(Number(m.key)) : undefined;
      case "failed": return this.isLeader(ws) ? party.fail(Number(m.key)) : undefined;
      case "clock": return this.isLeader(ws) ? this.setClock(ws, conn, party, m) : undefined;
      case "signal": return this.relaySignal(conn, m);
      case "hearing": return this.relayHearing(conn, m);
      case "report":
        if (this.notes(ws).reports++ < MAX_REPORTS) {
          const line = `${conn.isScreen ? "screen" : "phone"} ${JSON.stringify(m.info ?? null).slice(0, 900)}`;
          console.log(line);
          if (this.diagnostics.push(`${new Date().toISOString().slice(11, 19)} ${line}`) > MAX_KEPT) this.diagnostics.splice(0, 200);
        }
        return;
    }
    if (conn.role === "screen") return;

    const who = conn.role === "tv" ? "tv" : conn.id!;
    switch (m.t) {
      case "start": return party.start(who);
      case "dare": return party.dare(who);
      case "pause": return party.pause(who, Boolean(m.on));
      case "skip": return party.skip(who);
      case "remove": return party.remove(who, Number(m.key));
      case "endParty": return party.endParty(who);
      case "discoverable":
        if (who !== "tv" && who !== party.host) throw new PartyError("Só quem comanda a festa pode fazer isso.");
        this.discoverable = Boolean(m.on);
        this.announcedAt = 0;
        return this.changed();
      case "passHost": return party.passHost(who, String(m.id));
      case "kick": party.kick(who, String(m.id)); return this.dismiss(String(m.id));
      case "volume": return this.setVolumes(party, who, m);
    }
    if (conn.role === "tv") return;
    switch (m.t) {
      case "watch": this.update(ws, conn, this.placeOf(conn, who, m.screen)); return this.changed();
      case "profile": return party.updateProfile(who, String(m.name ?? ""), m.badge);
      case "invite": return party.invite(who, Number(m.key), typeof m.id === "string" ? m.id : null);
      case "respond": return party.respond(who, Number(m.key), Boolean(m.accept));
      case "promote": return party.promote(who, Number(m.key));
      case "leave": party.leave(who); return this.dismiss(who);
      case "mic": return this.setMic(ws, conn, party, Boolean(m.on));
      case "light": return party.setLight(who, Boolean(m.on));
      case "vote": return party.vote(who, Number(m.score));
      case "add": return this.add(ws, party, who, m.link);
      case "search": return this.search(ws, m.q);
      case "react": return this.react(ws, party, who, m.kind);
    }
  }

  private async admit(ws: WebSocket, conn: Conn, party: Party, m: ClientMessage) {
    if (m.t === "tv") {
      if (m.token !== this.tvToken) return send(ws, { t: "noRoom" });
      this.update(ws, conn, { role: "tv", screen: "tv", isScreen: true });
      if (conn.net && conn.net !== this.network) { this.network = conn.net; this.announcedAt = 0; }
    } else if (m.t === "screen") {
      if (!EXTRA_SCREEN.test(String(m.screen))) return;
      this.requireScreenSlot();
      this.update(ws, conn, { role: "screen", screen: m.screen, isScreen: true });
    } else if (m.t === "join") {
      if (typeof m.token !== "string" || m.token.length < 16 || m.token.length > 64) return;
      const place = this.placeOf(conn, "", m.screen);
      const { id } = party.join(m.token, String(m.name ?? ""), m.badge);
      this.departures.delete(id);
      this.update(ws, conn, { role: "phone", id, ...place, screen: place.isScreen ? `p-${id}` : place.screen });
    } else return;
    this.changed();
    // The state goes out right away; relay credentials may need a trip to another service.
    send(ws, { t: "hello", ice: await iceServers(this.env) });
  }

  /** In front of a shared screen, or watching on their own device. */
  private placeOf(conn: Conn, id: string, asked: unknown): Pick<Conn, "screen" | "isScreen"> {
    if (typeof asked === "string" && SHARED_SCREEN.test(asked)) return { screen: asked, isScreen: false };
    if (!conn.isScreen) this.requireScreenSlot();
    return { screen: `p-${id}`, isScreen: true };
  }
  private requireScreenSlot() {
    if (this.screens().length >= MAX_SCREENS) throw new PartyError("Essa festa já tem telas demais.");
  }

  private setMic(ws: WebSocket, conn: Conn, party: Party, on: boolean) {
    if (on) {
      if (!party.sings(conn.id)) throw new PartyError("O microfone abre quando chegar a sua vez.");
      for (const [other, c] of this.conns) if (c.id === conn.id && c.mic) this.update(other, c, { mic: false }); // one mic per person
    }
    this.update(ws, conn, { mic: on });
    this.changed();
  }

  private setVolumes(party: Party, who: string, m: Partial<Volumes>) {
    if (who !== "tv" && who !== party.host && !party.sings(who)) throw new PartyError("Só quem está no palco mexe no volume.");
    const pick = (value: unknown, old: number) => (Number.isFinite(value) ? clamp(Math.round(value as number), 0, 100) : old);
    this.volumes = { voice: pick(m.voice, this.volumes.voice), music: pick(m.music, this.volumes.music) };
    this.changed();
  }

  private async add(ws: WebSocket, party: Party, who: string, link: unknown) {
    const id = videoId(String(link ?? "")), notes = this.notes(ws);
    if (!id) throw new PartyError("Esse não parece um link do YouTube.");
    if (notes.adding) throw new PartyError("Calma, um pedido por vez.");
    notes.adding = true;
    try { party.add(who, await describe(id)); } finally { notes.adding = false; }
    send(ws, { t: "added" });
  }

  private async search(ws: WebSocket, q: unknown) {
    const notes = this.notes(ws);
    if (!this.env.YOUTUBE_API_KEY) return;
    if (Date.now() - notes.searchedAt < 1000) throw new PartyError("Calma, uma busca por vez.");
    notes.searchedAt = Date.now();
    send(ws, { t: "results", list: await search(String(q ?? ""), this.env.YOUTUBE_API_KEY) });
  }

  private react(ws: WebSocket, party: Party, who: string, kind: (typeof REACTIONS)[number]) {
    const notes = this.notes(ws), person = party.people.get(who);
    if (!person || !REACTIONS.includes(kind) || Date.now() - notes.reactedAt < 250) return;
    notes.reactedAt = Date.now();
    party.applaud(who, kind);
    this.sendTo((c) => Boolean(c.isScreen) || party.sings(c.id), { t: "reaction", kind, name: person.name, badge: person.badge });
  }

  /** Signals only travel between an open microphone and a screen of the same room. */
  private relaySignal(from: Conn, m: Extract<ClientMessage, { t: "signal" }>) {
    for (const [ws, to] of this.conns) {
      if (to.cid !== m.to || to === from) continue;
      if ((from.mic && to.isScreen) || (to.mic && from.isScreen)) send(ws, { t: "signal", from: from.cid, data: m.data });
      return;
    }
  }

  /** A screen tells the singer that the voice arrived and is playing. */
  private relayHearing(from: Conn, m: Extract<ClientMessage, { t: "hearing" }>) {
    if (!from.isScreen || !Number.isFinite(m.level)) return;
    for (const [ws, to] of this.conns) if (to.cid === m.from && to.mic) {
      send(ws, {
        t: "hearing", mine: from.screen === to.screen, level: m.level, playing: Boolean(m.playing),
        delay: Number(m.delay) || 0, loss: Number(m.loss) || 0, cuts: Number(m.cuts) || 0,
        route: ROUTES.find((r) => r === m.route) ?? null,
      });
    }
  }

  private setClock(ws: WebSocket, conn: Conn, party: Party, m: Clock) {
    if (![m.position, m.duration, m.at].every(Number.isFinite) || m.key !== party.current?.key || Math.abs(m.at - Date.now()) > 5000) return;
    this.clock = { key: m.key, position: m.position, duration: m.duration, at: m.at, playing: Boolean(m.playing), stalled: Boolean(m.stalled) };
    const notes = this.notes(ws);
    if (!this.clock.stalled) notes.stalledSince = 0;
    else if (Date.now() - (notes.stalledSince ||= Date.now()) > STALL_PATIENCE && this.screens().some(([, c]) => c !== conn && c.stuckKey !== m.key)) {
      notes.stalledSince = 0;
      this.update(ws, conn, { stuckKey: m.key }); // another screen takes the lead
      this.changed();
    }
    this.sendTo((c) => (Boolean(c.isScreen) && c !== conn) || party.sings(c.id), { t: "clock", ...this.clock });
  }

  /** Closes the connections of someone who left the party. */
  private dismiss(id: string) {
    this.departures.delete(id);
    this.ctx.waitUntil(this.ctx.storage.delete(`photo:${id}`));
    for (const [ws, c] of this.conns) if (c.id === id) {
      send(ws, { t: "removed" });
      this.conns.delete(ws);
      ws.close(1000, "removed");
    }
    this.changed();
  }

  // ---------- who is who ----------

  private screens() { return [...this.conns].filter(([, c]) => c.isScreen); }

  /** The screen in front of the singer sets the time; the others follow it. */
  private leader(): WebSocket | undefined {
    const all = this.screens(), song = this.party?.current;
    const moving = all.filter(([, c]) => c.stuckKey === undefined || c.stuckKey !== song?.key);
    const screens = moving.length ? moving : all; // a screen whose video is stuck does not hold the party
    let singer: Conn | undefined;
    if (song) for (const c of this.conns.values()) if (c.id === song.owner && (!singer || c.mic)) singer = c;
    return (screens.find(([, c]) => singer && c.screen === singer.screen) ?? screens.find(([, c]) => c.role === "tv") ?? screens[0])?.[0];
  }
  private isLeader(ws: WebSocket) { return ws === this.leader(); }

  // ---------- broadcast and persistence ----------

  private sendTo(filter: (c: Conn) => boolean, m: ServerMessage) {
    const text = JSON.stringify(m);
    for (const [ws, c] of this.conns) if (c.role && filter(c)) sendText(ws, text);
  }

  /** Several changes in the same turn become one broadcast and one write. */
  private changed() {
    if (this.flushing) return;
    this.flushing = true;
    queueMicrotask(() => {
      this.flushing = false;
      if (!this.party) return;
      this.lastUse = Date.now();
      this.broadcast(this.party);
      this.announce();
      this.save();
      this.schedule();
    });
  }

  private broadcast(party: Party) {
    for (const [ws, c] of this.conns) if (c.mic && !party.sings(c.id)) this.update(ws, c, { mic: false });
    const mics = [...this.conns.values()].filter((c) => c.mic), screens = this.screens(), leader = this.leader();
    if (this.clock?.playing && !screens.length) {
      // Nobody is watching: the song waits where it stopped.
      const now = Date.now(), { position, duration, at } = this.clock;
      this.clock = { ...this.clock, position: Math.min(duration || Infinity, position + (now - at) / 1000), at: now, playing: false };
    }
    const { myVote: _vote, me: _me, ...view } = party.view();
    const shared = JSON.stringify({
      t: "state", ...view, canSearch: Boolean(this.env.YOUTUBE_API_KEY), volumes: this.volumes, discoverable: this.discoverable,
      mics: mics.map((c) => c.cid), voices: mics.map((c) => ({ cid: c.cid, badge: party.people.get(c.id!)?.badge ?? 0 })),
      clock: this.clock && this.clock.key === party.current?.key ? this.clock : null,
    }).slice(0, -1);
    for (const [ws, c] of this.conns) {
      if (!c.role) continue;
      const own: Pick<RoomState, "me" | "myVote" | "leader" | "singerHere" | "listeners"> = {
        me: c.id ?? null, myVote: party.voteOf(c.id), leader: ws === leader,
        singerHere: mics.some((mic) => mic.screen === c.screen), // the duet partner sings in front of this screen
        listeners: c.mic ? screens.filter(([, s]) => s !== c).map(([, s]) => ({ cid: s.cid, mine: s.screen === c.screen })) : undefined,
      };
      sendText(ws, `${shared},${JSON.stringify(own).slice(1)}`);
    }
  }

  /** Keeps the stage listed for phones on the TV's network, or takes it off the list. */
  private announce() {
    const party = this.party, now = Date.now();
    if (!party || !this.network) return;
    const open = this.discoverable && !party.ended && this.screens().length > 0;
    if (!open && !this.listed) return;
    let people = 0;
    for (const p of party.people.values()) if (p.present) people++;
    const host = (party.host && party.people.get(party.host)?.name) || null;
    // What guests see changed (rare: someone came or went) or the listing is about to expire.
    const shown = open ? `${host} ${people}` : "";
    if (shown === this.announced && now - this.announcedAt < ANNOUNCE_EVERY) return;
    this.announced = shown;
    this.announcedAt = now;
    this.listed = open;
    const nearby = this.env.NEARBY.get(this.env.NEARBY.idFromName(this.network));
    this.ctx.waitUntil((open ? nearby.announce(party.code, { host, people }) : nearby.withdraw(party.code)).catch((e: unknown) => console.warn("nearby:", e)));
  }

  private save() {
    if (!this.party) return;
    const saved: Saved = {
      tvToken: this.tvToken, party: this.party.snapshot(), volumes: this.volumes, clock: this.clock,
      lastUse: this.lastUse, departures: [...this.departures], hostCheckAt: this.hostCheckAt, network: this.network, discoverable: this.discoverable,
    };
    // Unconfirmed: screens must not wait for the disk. A crash loses at most the last change.
    void this.ctx.storage.put("room", saved, { allowUnconfirmed: true });
  }

  /** One alarm serves every deadline. */
  private schedule() {
    if (!this.party) return;
    const idle = [...this.conns.values()].some((c) => c.role) ? Infinity : this.lastUse + (this.party.people.size ? ROOM_TTL : EMPTY_ROOM_TTL);
    const next = Math.min(idle, this.party.deadline || Infinity, this.hostCheckAt || Infinity, ...this.departures.values());
    if (next === Infinity || next === this.alarmAt) return;
    this.alarmAt = next;
    void this.ctx.storage.setAlarm(next, { allowUnconfirmed: true });
  }

  override async alarm() {
    this.alarmAt = 0;
    const party = this.party, now = Date.now();
    if (!party) return;
    if (!this.conns.size && now >= this.lastUse + (party.people.size ? ROOM_TTL : EMPTY_ROOM_TTL)) {
      this.party = null;
      return this.ctx.storage.deleteAll();
    }
    for (const [id, at] of this.departures) if (now >= at) {
      this.departures.delete(id);
      if (!this.connected(id)) party.depart(id);
    }
    if (this.hostCheckAt && now >= this.hostCheckAt) { this.hostCheckAt = 0; party.replaceAbsentHost(); }
    party.tick();
    this.schedule();
  }
}

function send(ws: WebSocket, m: ServerMessage) { sendText(ws, JSON.stringify(m)); }
function sendText(ws: WebSocket, text: string) {
  try { ws.send(text); } catch { /* closing: the close event cleans up */ }
}
