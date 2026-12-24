// The rules of a party: no network, no timers. The room calls `tick` when `deadline` is due.
import { DARES } from "../shared/dares";
import { BADGE_COUNT, type ReactionKind, type Face, type PartyView, type Performance, type Phase, type Result, type SongView, type Video } from "../shared/protocol";

export type Song = Video & { key: number; owner: string; round: number; partner: string | null; invited: string | null; dare: number | null };
export type Person = {
  id: string; token: string; name: string; badge: number;
  photo?: string; // version of the stored picture
  present: boolean; lastRound: number; scores: number[];
};
export type Durations = { calling: number; voting: number };
export type Snapshot = {
  code: string;
  people: Person[]; host: string | null; queue: Song[]; current: Song | null; phase: Phase; paused: boolean;
  result: Result | null; history: Performance[]; performed: number; ended: boolean;
  lights: string[]; banned: string[]; votes: [string, number][]; nextKey: number; round: number; deadline: number;
  applause?: number; encores?: string[]; // absent in rooms saved before they existed
};

export const QUEUE_LIMIT = 5;
export const PEOPLE_LIMIT = 60;
const HISTORY_LIMIT = 100;
const HISTORY_SHOWN = 30;

/** An action the rules refuse. The message is shown to the person as is. */
export class PartyError extends Error {}

const isBadge = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < BADGE_COUNT;
const cleanName = (raw: string) => raw.replace(/\s+/g, " ").trim().slice(0, 20);
const mean = (list: Iterable<number>) => {
  let sum = 0, n = 0;
  for (const x of list) { sum += x; n++; }
  return n ? sum / n : null;
};

export class Party {
  people = new Map<string, Person>();
  host: string | null = null;
  queue: Song[] = [];
  current: Song | null = null;
  phase: Phase = "idle";
  paused = false;
  result: Result | null = null;
  history: Performance[] = [];
  performed = 0;
  ended = false;
  /** When the current phase ends by itself, or 0. */
  deadline = 0;
  private lights = new Set<string>();
  private banned = new Set<string>();
  private votes = new Map<string, number>();
  /** Reactions the audience sent to the song on stage. */
  private applause = 0;
  /** Who asked for an encore of the song on stage. */
  private encores = new Set<string>();
  private nextKey = 1;
  private round = 1;

  constructor(
    readonly code: string,
    private readonly changed: () => void = () => {},
    private readonly durations: Durations = { calling: 20_000, voting: 12_000 },
    private readonly now: () => number = Date.now,
  ) {}

  // ---------- people ----------

  join(token: string, rawName: string, badge?: unknown): Person {
    const name = cleanName(rawName);
    if (!name) throw new PartyError("Diga seu nome para entrar.");
    if (this.banned.has(token)) throw new PartyError("Você foi retirado desta festa.");
    let person = this.byToken(token);
    if (person) person.name = name;
    else {
      if (this.people.size >= PEOPLE_LIMIT) throw new PartyError("A sala está lotada.");
      person = { id: crypto.randomUUID().slice(0, 8), token, name, badge: this.freeBadge(), present: true, lastRound: 0, scores: [] };
      this.people.set(person.id, person);
    }
    if (isBadge(badge)) person.badge = badge;
    this.host ??= person.id;
    person.present = true;
    this.changed();
    return person;
  }

  /** Every connection of this person is gone. They keep their songs, scores and place in line. */
  depart(id: string) {
    const person = this.people.get(id);
    if (!person?.present) return;
    person.present = false;
    this.lights.delete(id);
    if (!this.closeVotingIfComplete()) this.changed();
  }

  /** Hands the party over when the host has been away for too long. */
  replaceAbsentHost() {
    if (!this.host || this.people.get(this.host)?.present) return;
    const next = this.present()[0];
    if (!next) return;
    this.host = next.id;
    this.changed();
  }

  updateProfile(id: string, rawName: string, badge?: unknown) {
    const name = cleanName(rawName);
    if (!name) throw new PartyError("Diga seu nome.");
    const person = this.person(id);
    person.name = name;
    if (isBadge(badge)) person.badge = badge;
    this.changed();
  }

  byToken(token: string) {
    for (const p of this.people.values()) if (p.token === token) return p;
    return undefined;
  }

  setPhoto(id: string, version: string | null) {
    const person = this.person(id);
    if (version) person.photo = version; else delete person.photo;
    this.changed();
  }

  passHost(by: string, to: string) {
    this.requireHost(by);
    this.requirePresent(to);
    this.host = to;
    this.changed();
  }

  kick(by: string, id: string) {
    this.requireHost(by);
    if (id === by) throw new PartyError("Para sair, use “Sair da festa”.");
    this.banned.add(this.person(id).token);
    this.leave(id);
  }

  /** The person leaves for good and takes their songs along. */
  leave(id: string) {
    if (!this.people.delete(id)) return;
    this.queue = this.queue.filter((s) => s.owner !== id);
    this.votes.delete(id);
    this.lights.delete(id);
    for (const song of this.songs()) {
      if (song.partner === id) song.partner = null;
      if (song.invited === id) song.invited = null;
    }
    if (this.host === id) this.host = (this.present()[0] ?? this.people.values().next().value)?.id ?? null;
    if (this.current?.owner === id) this.callNext();
    else if (!this.closeVotingIfComplete()) this.changed();
  }

  // ---------- queue ----------

  add(owner: string, video: Video) {
    const person = this.person(owner);
    const mine = this.queue.filter((s) => s.owner === owner);
    if (mine.length >= QUEUE_LIMIT) throw new PartyError(`Você já tem ${QUEUE_LIMIT} músicas na fila.`);
    if (mine.some((s) => s.id === video.id)) throw new PartyError("Você já pediu essa música.");
    this.ended = false;
    // One slot per person per round; newcomers join the round in progress.
    const last = Math.max(person.lastRound, ...mine.map((s) => s.round));
    this.queue.push({ ...video, key: this.nextKey++, owner, round: Math.max(this.round, last + 1), partner: null, invited: null, dare: null });
    this.sortQueue();
    if (this.phase === "idle") this.callNext();
    else this.changed();
  }

  remove(by: string, key: number) {
    const target = this.queue.find((s) => s.key === key);
    if (!target) return;
    if (target.owner !== by && !this.isHost(by)) throw new PartyError("Essa música não é sua.");
    // The owner's later songs move up one slot, so they do not lose their turn.
    let slot = target.round;
    for (const s of this.queue) if (s.owner === target.owner && s.round > target.round) [s.round, slot] = [slot, s.round];
    this.queue = this.queue.filter((s) => s !== target);
    this.sortQueue();
    this.changed();
  }

  /** Swaps a song with the owner's previous one. The order between people stays. */
  promote(by: string, key: number) {
    const mine = this.queue.filter((s) => s.owner === by);
    const i = mine.findIndex((s) => s.key === key);
    if (i < 1) return;
    const a = mine[i - 1]!, b = mine[i]!;
    [a.round, b.round] = [b.round, a.round];
    [a.key, b.key] = [b.key, a.key];
    this.sortQueue();
    this.changed();
  }

  // ---------- duets ----------

  sings(id: string | undefined) {
    return Boolean(id && this.current && (this.current.owner === id || this.current.partner === id));
  }

  /** The owner calls someone to sing along; a null `id` undoes the invitation or the duet. */
  invite(by: string, key: number, id: string | null) {
    const song = this.songs().find((s) => s.key === key);
    if (!song || song.owner !== by || id === by) return;
    const onStage = song === this.current;
    if (onStage && this.phase !== "calling") throw new PartyError("A música já começou. Combinem a próxima.");
    if (id) this.requirePresent(id);
    const first = onStage && !song.partner && !song.invited;
    song.partner = null;
    song.invited = id;
    // Invited while already on stage: restart the countdown so the other person can answer.
    if (id && first) this.enter("calling", this.durations.calling);
    else this.changed();
  }

  /** Accepts or declines. Declining after accepting undoes the duet. */
  respond(by: string, key: number, accept: boolean) {
    const song = this.songs().find((s) => s.key === key);
    if (!song || (song.invited !== by && song.partner !== by)) return;
    if (song === this.current && this.phase !== "calling" && this.phase !== "singing") return;
    song.partner = accept ? by : null;
    song.invited = null;
    this.changed();
  }

  // ---------- stage ----------

  start(by: string) {
    if (this.phase !== "calling") return;
    if (!this.sings(by)) this.requireHost(by);
    this.enter("singing");
  }

  /** A singer draws a stage dare while waiting to start; drawing again always changes it. */
  dare(by: string) {
    if (this.phase !== "calling" || !this.current || !this.sings(by)) return;
    const previous = this.current.dare;
    let next = Math.floor(Math.random() * (DARES.length - (previous === null ? 0 : 1)));
    if (previous !== null && next >= previous) next++;
    this.current.dare = next;
    this.changed();
  }

  /** The audience reacted. Counted without telling everyone: the total shows with the score. */
  applaud(by: string, kind?: ReactionKind) {
    if ((this.phase !== "singing" && this.phase !== "voting") || !this.people.has(by) || this.sings(by)) return;
    this.applause++;
    if (kind === "encore") this.encores.add(by);
  }

  pause(by: string, paused: boolean) {
    this.requireHost(by);
    if (this.phase !== "singing") return;
    this.paused = paused;
    this.changed();
  }

  skip(by: string) {
    if (by !== this.current?.owner) this.requireHost(by);
    if (this.phase !== "idle") this.callNext();
  }

  endParty(by: string) {
    this.requireHost(by);
    this.queue = [];
    this.callNext();
    this.ended = true;
    this.changed();
  }

  /** The leading screen says the video is over. The key keeps a late notice from ending the next song. */
  finish(key: number) {
    if (this.phase !== "singing" || this.current?.key !== key) return;
    this.votes.clear();
    if (this.voters().length === 0) this.closeVoting();
    else this.enter("voting", this.durations.voting);
  }

  fail(key: number) {
    if (this.current?.key === key && this.phase === "singing") this.callNext();
  }

  /** The audience raises a phone light; it goes out when the song ends. */
  setLight(by: string, on: boolean) {
    if (on && (this.phase !== "singing" || this.sings(by) || !this.people.has(by))) return;
    if (on === this.lights.has(by)) return;
    if (on) this.lights.add(by); else this.lights.delete(by);
    this.changed();
  }

  vote(by: string, score: number) {
    if (this.phase !== "voting" || this.sings(by)) return;
    if (!Number.isInteger(score) || score < 1 || score > 5) return;
    this.person(by);
    this.votes.set(by, score);
    if (!this.closeVotingIfComplete()) this.changed();
  }

  /** Moves on when the current phase ran out of time. */
  tick() {
    if (!this.deadline || this.now() < this.deadline) return;
    if (this.phase === "calling") this.enter("singing");
    else if (this.phase === "voting") this.closeVoting();
    else this.deadline = 0;
  }

  // ---------- views and persistence ----------

  /** The part of the state that is the same for everyone. `withPerson` adds the rest. */
  view(): PartyView {
    return {
      code: this.code, phase: this.phase, paused: this.paused,
      remainingMs: this.deadline ? Math.max(0, this.deadline - this.now()) : 0,
      current: this.current && this.songView(this.current),
      queue: this.queue.map((s) => this.songView(s)),
      result: this.result, history: this.history.slice(-HISTORY_SHOWN), performed: this.performed, ended: this.ended,
      lights: [...this.lights], votes: this.votes.size, voters: this.phase === "voting" ? this.voters().length : 0,
      voted: [...this.votes.keys()],
      myVote: null, me: null, host: this.host,
      people: Array.from(this.people.values(), (p) => ({
        id: p.id, name: p.name, badge: p.badge, face: this.face(p), present: p.present, songs: p.scores.length, average: mean(p.scores),
      })),
    };
  }
  voteOf(id: string | undefined) { return (id && this.votes.get(id)) || null; }

  snapshot(): Snapshot {
    const { code, host, queue, current, phase, paused, result, history, performed, ended, nextKey, round, deadline, applause } = this;
    return {
      code, host, queue, current, phase, paused, result, history, performed, ended, nextKey, round, deadline, applause,
      people: [...this.people.values()], lights: [...this.lights], banned: [...this.banned], votes: [...this.votes], encores: [...this.encores],
    };
  }

  static restore(code: string, saved: Snapshot, changed?: () => void, durations?: Durations, now?: () => number) {
    const party = new Party(code, changed, durations, now);
    const { code: _code, people, lights, banned, votes, encores = [], ...rest } = saved;
    Object.assign(party, rest);
    party.people = new Map(people.map((p) => [p.id, p]));
    party.lights = new Set(lights);
    party.banned = new Set(banned);
    party.votes = new Map(votes);
    party.encores = new Set(encores);
    return party;
  }

  // ---------- internals ----------

  private songs() { return this.current ? [this.current, ...this.queue] : this.queue; }
  private present() { return [...this.people.values()].filter((p) => p.present); }
  private singers(song: Song) { return song.partner ? [song.owner, song.partner] : [song.owner]; }
  private face(p?: Person): Face { return p?.photo ? `${p.badge}|${this.code}/${p.id}?${p.photo}` : (p?.badge ?? 0); }
  private faces(song: Song) { return this.singers(song).map((id) => this.face(this.people.get(id))); }
  private names(song: Song) { return this.singers(song).map((id) => this.people.get(id)?.name ?? "?").join(" e "); }
  private songView(s: Song): SongView { return { ...s, name: this.names(s), faces: this.faces(s) }; }

  /** A badge nobody uses yet or, in a full room, one of the least used. */
  private freeBadge() {
    const uses = Array<number>(BADGE_COUNT).fill(0);
    for (const p of this.people.values()) uses[p.badge]!++;
    return uses.indexOf(Math.min(...uses));
  }
  private person(id: string) {
    const p = this.people.get(id);
    if (!p) throw new PartyError("Entre na sala primeiro.");
    return p;
  }
  private requirePresent(id: string) {
    if (!this.person(id).present) throw new PartyError("Essa pessoa não está na sala agora.");
  }
  private isHost(id: string) { return id === "tv" || id === this.host; }
  private requireHost(id: string) {
    if (!this.isHost(id)) throw new PartyError("Só quem comanda a festa pode fazer isso.");
  }
  private sortQueue() { this.queue.sort((a, b) => a.round - b.round || a.key - b.key); }
  private voters() { return this.present().filter((p) => !this.sings(p.id)); }

  private closeVotingIfComplete() {
    if (this.phase !== "voting" || !this.voters().every((p) => this.votes.has(p.id))) return false;
    this.closeVoting();
    return true;
  }
  private closeVoting() {
    const { id, title, channel } = this.current!;
    const score = mean(this.votes.values());
    const who = { name: this.names(this.current!), people: this.singers(this.current!), faces: this.faces(this.current!) };
    if (score !== null) for (const singer of who.people) this.people.get(singer)?.scores.push(score);
    this.performed++;
    const applause = this.applause, audience = this.voters().length;
    const encore = this.encores.size > 0 && this.encores.size * 2 >= audience;
    this.history.push({ id, title, channel, ...who, score, applause, encore });
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
    this.callNext({ ...who, title, score, applause, encore });
  }
  private callNext(result: Result | null = null) {
    this.result = result;
    this.votes.clear();
    this.applause = 0;
    this.encores.clear();
    this.current = this.queue.shift() ?? null;
    if (!this.current) return this.enter("idle");
    this.round = Math.max(this.round, this.current.round);
    const owner = this.people.get(this.current.owner);
    if (owner) owner.lastRound = this.current.round;
    this.enter("calling", this.durations.calling);
  }
  private enter(phase: Phase, ms = 0) {
    this.phase = phase;
    this.paused = false;
    this.lights.clear();
    this.deadline = ms ? this.now() + ms : 0;
    this.changed();
  }
}
