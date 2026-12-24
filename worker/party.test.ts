import { expect, test } from "bun:test";
import type { Video } from "../shared/protocol";
import { Party } from "./party";
import { videoId } from "./youtube";

const video = (title: string): Video => ({ id: title.padEnd(11, "a"), title, channel: "c" });
/** A party with a clock the test controls. */
function setup(...names: string[]) {
  const time = { now: 1_000_000 };
  const p = new Party("ABCDE", () => {}, { calling: 30, voting: 30 }, () => time.now);
  const ids = names.map((n) => p.join(`token-${n}`, n).id) as [string, string, string];
  return { p, ids, pass: (ms: number, party = p) => { time.now += ms; party.tick(); }, time };
}
const titles = (p: Party) => p.queue.map((s) => s.title);

test("the queue alternates people even when someone asks for several in a row", () => {
  const { p, ids: [a, b, c] } = setup("Ana", "Bia", "Caio");
  for (const t of ["a1", "a2", "a3"]) p.add(a, video(t));
  p.add(b, video("b1"));
  p.add(c, video("c1"));
  p.add(b, video("b2"));
  expect(p.current?.title).toBe("a1");
  expect(titles(p)).toEqual(["b1", "c1", "a2", "b2", "a3"]);
});

test("removing a song moves the owner's next ones up", () => {
  const { p, ids: [a, b] } = setup("Ana", "Bia");
  for (const t of ["a1", "a2", "a3"]) p.add(a, video(t));
  for (const t of ["b1", "b2", "b3"]) p.add(b, video(t));
  p.remove(b, p.queue.find((s) => s.title === "b1")!.key);
  expect(titles(p)).toEqual(["b2", "a2", "b3", "a3"]);
});

test("only the host, the TV or the owner change a song", () => {
  const { p, ids: [a, b, c] } = setup("Ana", "Bia", "Caio");
  p.add(b, video("b1"));
  p.add(b, video("b2"));
  expect(() => p.skip(c)).toThrow();
  expect(() => p.remove(c, p.queue[0]!.key)).toThrow();
  p.start(b);
  expect(() => p.pause(b, true)).toThrow();
  p.pause(a, true);
  expect(p.paused).toBe(true);
});

test("voting closes when everybody but the singer voted", () => {
  const { p, ids: [a, b, c] } = setup("Ana", "Bia", "Caio");
  p.add(a, video("a1"));
  p.start(a);
  p.finish(p.current!.key);
  p.vote(a, 5);
  p.vote(b, 4);
  expect(p.phase).toBe("voting");
  p.vote(c, 1);
  expect(p.phase).toBe("idle");
  expect(p.result?.score).toBe(2.5);
});

test("voting also closes when the last voter leaves", () => {
  const { p, ids: [a, b, c] } = setup("Ana", "Bia", "Caio");
  p.add(a, video("a1"));
  p.start(a);
  p.finish(p.current!.key);
  p.vote(b, 4);
  p.depart(c);
  expect(p.phase).toBe("idle");
});

test("a late notice from the TV does not end the next song", () => {
  const { p, ids: [a] } = setup("Ana");
  p.add(a, video("a1"));
  p.add(a, video("a2"));
  const old = p.current!.key;
  p.skip("tv");
  p.start(a);
  p.finish(old);
  expect(p.phase).toBe("singing");
});

test("the countdown starts the song by itself, and an absent host is replaced", () => {
  const { p, ids: [a, b], pass } = setup("Ana", "Bia");
  p.add(a, video("a1"));
  pass(29);
  expect(p.phase).toBe("calling");
  pass(1);
  expect(p.phase).toBe("singing");
  p.depart(a);
  p.replaceAbsentHost();
  expect(p.host).toBe(b);
});

test("coming back with the same token restores the person and leaks no token", () => {
  const { p, ids: [a] } = setup("Ana");
  p.depart(a);
  expect(p.join("token-Ana", "Ana").id).toBe(a);
  expect(JSON.stringify(p.view())).not.toContain("token-");
});

test("recognises every kind of YouTube link", () => {
  const id = "aqz-KE-bpKQ";
  for (const l of [id, `https://youtu.be/${id}?si=x`, `https://www.youtube.com/watch?v=${id}&t=3`, `m.youtube.com/watch?v=${id}`, `https://youtube.com/shorts/${id}`])
    expect(videoId(l)).toBe(id);
  for (const l of ["oi", `https://evil.com/watch?v=${id}`, "https://youtube.com/"]) expect(videoId(l)).toBeNull();
});

test("promoting only swaps the person's own songs", () => {
  const { p, ids: [a, b] } = setup("Ana", "Bia");
  for (const t of ["a1", "a2", "a3"]) p.add(a, video(t));
  for (const t of ["b1", "b2"]) p.add(b, video(t));
  const a3 = p.queue.find((s) => s.title === "a3")!.key;
  p.promote(b, a3);
  expect(titles(p)).toEqual(["b1", "a2", "b2", "a3"]);
  p.promote(a, a3);
  expect(titles(p)).toEqual(["b1", "a3", "b2", "a2"]);
  expect(() => p.add(a, video("a2"))).toThrow("já pediu");
});

test("kicking someone takes their songs, moves the stage on and keeps them out", () => {
  const { p, ids: [a, b, c] } = setup("Ana", "Bia", "Caio");
  p.add(b, video("b1"));
  p.add(b, video("b2"));
  p.add(c, video("c1"));
  expect(() => p.kick(c, b)).toThrow();
  expect(() => p.kick(a, a)).toThrow();
  p.kick(a, b);
  expect(p.current?.title).toBe("c1");
  expect(p.queue).toEqual([]);
  expect(() => p.join("token-Bia", "Bia")).toThrow("retirado");
  p.passHost(a, c);
  expect(() => p.skip(a)).toThrow();
  p.leave(c);
  expect(p.host).toBe(a);
  expect(p.phase).toBe("idle");
});

test("an ended party keeps its summary and reopens with a new song", () => {
  const { p, ids: [a, b] } = setup("Ana", "Bia");
  p.add(a, video("a1"));
  p.start(a);
  p.finish(p.current!.key);
  p.vote(b, 4);
  expect(() => p.endParty(b)).toThrow();
  p.endParty(a);
  expect(p.view()).toMatchObject({ ended: true, phase: "idle", performed: 1, history: [{ title: "a1", name: "Ana", score: 4 }] });
  p.add(b, video("b1"));
  expect(p.view()).toMatchObject({ ended: false, phase: "calling" });
});

test("a party survives a restart in every phase", () => {
  const { p, ids: [a, b], pass, time } = setup("Ana", "Bia");
  p.add(a, video("a1"));
  p.add(b, video("b1"));
  const restart = (x: Party) => Party.restore("ABCDE", structuredClone(x.snapshot()), () => {}, { calling: 30, voting: 30 }, () => time.now);
  let r = restart(p);
  expect(r.phase).toBe("calling");
  pass(30, r);
  expect(r.phase).toBe("singing");
  expect(r.join("token-Bia", "Bia").id).toBe(b);
  r.finish(r.current!.key);
  r = restart(r);
  r.vote(b, 5);
  expect(r.current?.title).toBe("b1");
  expect(r.view().people.find((x) => x.id === a)?.average).toBe(5);
  r.add(a, video("a2"));
  expect(titles(r)).toEqual(["a2"]);
});

test("duet: accepted invitation, the pair does not vote and both get the score", () => {
  const { p, ids: [a, b, c] } = setup("Ana", "Bia", "Caio");
  p.add(a, video("a1"));
  const key = p.current!.key;
  p.invite(c, key, b);
  expect(p.current?.invited).toBeNull();
  p.invite(a, key, b);
  expect(p.sings(b)).toBe(false);
  p.respond(c, key, true);
  p.respond(b, key, true);
  expect(p.sings(b)).toBe(true);
  p.start(b);
  expect(() => p.skip(b)).toThrow();
  p.finish(key);
  p.vote(b, 1);
  expect(p.phase).toBe("voting");
  p.vote(c, 5);
  expect(p.result).toMatchObject({ name: "Ana e Bia", score: 5 });
  expect(p.view().people.map((x) => x.average)).toEqual([5, 5, null]);
});

test("duet: a partner who leaves undoes the pair without dropping the song", () => {
  const { p, ids: [a, b] } = setup("Ana", "Bia");
  p.add(a, video("a1"));
  p.invite(a, p.current!.key, b);
  p.respond(b, p.current!.key, true);
  p.leave(b);
  expect(p.view().current).toMatchObject({ name: "Ana", partner: null });
});

test("badges: everyone gets a free one, may change it, and nonsense is ignored", () => {
  const p = new Party("AAAAA");
  const a = p.join("a", "Ana"), b = p.join("b", "Bia"), c = p.join("c", "Caio", 7);
  expect(new Set([a.badge, b.badge, c.badge]).size).toBe(3);
  for (const badge of [3, 99, "2"]) p.updateProfile(c.id, "Caio", badge);
  expect(c.badge).toBe(3);
});

test("lights: only the audience, only during the song, and out at the end", () => {
  const { p, ids: [a, b, c] } = setup("Ana", "Bia", "Caio");
  p.setLight(b, true);
  expect(p.view().lights).toEqual([]);
  p.add(a, video("x"));
  p.start(a);
  for (const id of [a, b, c]) p.setLight(id, true);
  expect(p.view().lights).toEqual([b, c]);
  p.depart(c);
  expect(p.view().lights).toEqual([b]);
  p.finish(p.current!.key);
  expect(p.view().lights).toEqual([]);
});

test("applause: only the audience's reactions count, and the total goes with the score", () => {
  const { p, ids: [a, b] } = setup("Ana", "Bia");
  p.add(a, video("a1"));
  p.applaud(b); // not singing yet
  p.start(a);
  for (let i = 0; i < 3; i++) p.applaud(b);
  p.applaud(a); // the singer does not clap for herself
  p.applaud("stranger");
  p.finish(p.current!.key);
  p.vote(b, 4);
  expect(p.result).toMatchObject({ score: 4, applause: 3 });
  expect(p.history[0]!.applause).toBe(3);
  p.add(b, video("b1"));
  p.start(b);
  p.finish(p.current!.key);
  p.vote(a, 5);
  expect(p.result!.applause).toBe(0);
});

test("voting shows who has voted, never the vote", () => {
  const { p, ids: [a, b, c] } = setup("Ana", "Bia", "Caio");
  p.add(a, video("a1"));
  p.start(a);
  p.finish(p.current!.key);
  p.vote(b, 2);
  expect(p.view().voted).toEqual([b]);
  p.vote(c, 5);
  expect(p.view().voted).toEqual([]); // closed: the next round starts clean
});

test("dare: only a singer draws, only before the song, and drawing again changes it", () => {
  const { p, ids: [a, b] } = setup("Ana", "Bia");
  p.add(a, video("a1"));
  p.dare(b);
  expect(p.current!.dare).toBeNull();
  p.dare(a);
  const first = p.current!.dare;
  expect(first).not.toBeNull();
  for (let i = 0; i < 20; i++) { const before = p.current!.dare; p.dare(a); expect(p.current!.dare).not.toBe(before); }
  p.start(a);
  const kept = p.current!.dare;
  p.dare(a);
  expect(p.current!.dare).toBe(kept);
  expect(p.view().current!.dare).toBe(kept);
});

test("encore: half of the audience asking is enough, and it does not leak into the next song", () => {
  const { p, ids: [a, b, c, d] } = setup("Ana", "Bia", "Caio", "Duda") as unknown as { p: Party; ids: string[] };
  const sing = (who: string, title: string, fans: string[]) => {
    p.add(who, video(title));
    p.start(who);
    for (const fan of fans) p.applaud(fan, "encore");
    p.applaud(who, "encore"); // the singer cannot ask for their own
    p.finish(p.current!.key);
    for (const id of [a, b, c, d]) if (id !== who) p.vote(id!, 4);
    return p.result!.encore;
  };
  expect(sing(a!, "a1", [b!])).toBe(false); // one of three
  expect(sing(a!, "a2", [b!, c!, b!])).toBe(true); // two of three, the repeat counts once
  expect(sing(b!, "b1", [])).toBe(false);
  expect(p.history.map((h) => h.encore)).toEqual([false, true, false]);
});
