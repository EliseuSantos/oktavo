import { afterAll, beforeAll, expect, test } from "bun:test";
import { tmpdir } from "node:os";
import { startServer } from "../tests/server";

const PORT = 4399, STORAGE = `${process.env.SCRATCH ?? tmpdir()}/oktavo-room-test-${process.pid}`;
let server: Awaited<ReturnType<typeof startServer>>;
const start = async () => { server = await startServer(PORT, STORAGE, { GRACE_MS: "300" }); };
beforeAll(start, 30_000);
afterAll(() => server.stop());

const newRoom = async () => (await (await fetch(`${server.base}/api/rooms`, { method: "POST" })).json()) as { code: string; token: string };
async function connect(code: string, hello: object) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws/${code}`, { headers: { origin: server.base } } as any);
  const messages: any[] = [];
  ws.onmessage = (e) => messages.push(JSON.parse(String(e.data)));
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  const send = (m: object) => ws.send(JSON.stringify(m));
  send(hello);
  const find = async (f: (m: any) => boolean) => {
    for (let i = 0; i < 250; i++) {
      const m = messages.findLast(f);
      if (m) return m;
      await Bun.sleep(20);
    }
    throw new Error(`message never came: ${f}`);
  };
  return { ws, messages, send, find };
}
const join = (code: string, letter: string, name: string, screen: string | null = "tv") => connect(code, { t: "join", token: letter.repeat(20), name, screen });
const VIDEO = "aqz-KE-bpKQ";

test("two homes: the singer's screen sets the time and signals only reach screens", async () => {
  const { code, token } = await newRoom();
  const tv = await connect(code, { t: "tv", token });
  const home2 = await connect(code, { t: "screen", screen: "c-home2" });
  const ana = await join(code, "a", "Ana"), bia = await join(code, "b", "Bia", "c-home2"), far = await join(code, "c", "Caio", null);
  await far.find((m) => m.t === "state");
  bia.send({ t: "add", link: VIDEO });
  await home2.find((m) => m.t === "state" && m.leader && m.current?.name === "Bia");
  bia.send({ t: "start" });
  bia.send({ t: "mic", on: true });
  const s = await bia.find((m) => m.listeners?.length === 3);
  expect(s.listeners.filter((l: any) => l.mine)).toHaveLength(1);
  const mic = s.mics[0];

  // whoever is not singing opens no microphone and sends no signal
  ana.send({ t: "mic", on: true });
  await ana.find((m) => m.t === "error");
  ana.send({ t: "signal", to: mic, data: "intruder" });
  for (const l of s.listeners) bia.send({ t: "signal", to: l.cid, data: "offer" });
  for (const c of [tv, home2, far]) expect((await c.find((m) => m.t === "signal")).from).toBe(mic);
  tv.send({ t: "signal", to: mic, data: "answer" });
  expect((await bia.find((m) => m.t === "signal")).data).toBe("answer");
  expect(bia.messages.some((m) => m.data === "intruder")).toBe(false);

  // the singer sets the volume of every screen; the audience does not
  bia.send({ t: "volume", voice: 90, music: 500 });
  await tv.find((m) => m.t === "state" && m.volumes.voice === 90 && m.volumes.music === 100);
  far.send({ t: "volume", voice: 0 });
  expect((await far.find((m) => m.t === "error")).message).toContain("volume");

  // only the leading screen keeps time and ends the song
  const { key } = s.current;
  tv.send({ t: "clock", key, position: 99, duration: 100, at: Date.now(), playing: true });
  tv.send({ t: "ended", key });
  home2.send({ t: "clock", key, position: 7, duration: 100, at: Date.now(), playing: true });
  expect((await tv.find((m) => m.t === "clock")).position).toBe(7);

  // the singer's home dropped: the main TV takes over
  home2.ws.close();
  await tv.find((m) => m.t === "state" && m.leader && m.phase === "singing" && m.clock?.position === 7);
  // the phone dropped: the microphone closes
  bia.ws.close();
  await tv.find((m) => m.t === "state" && m.phase === "singing" && m.mics.length === 0 && m.people.some((p: any) => p.name === "Bia" && !p.present));
}, 20_000);

test("duet: one microphone each, and giving up closes it", async () => {
  const { code, token } = await newRoom();
  const tv = await connect(code, { t: "tv", token });
  const ana = await join(code, "d", "Ana"), bia = await join(code, "e", "Bia"), caio = await join(code, "f", "Caio");
  ana.send({ t: "add", link: VIDEO });
  const { current, people } = await ana.find((m) => m.current && m.people.length === 3);
  ana.send({ t: "invite", key: current.key, id: people.find((p: any) => p.name === "Bia").id });
  await bia.find((m) => m.t === "state" && m.current?.invited === m.me);
  bia.send({ t: "mic", on: true }); // not before accepting
  await bia.find((m) => m.t === "error");
  bia.send({ t: "respond", key: current.key, accept: true });
  await tv.find((m) => m.current?.name === "Ana e Bia");
  for (const c of [ana, bia, caio]) c.send({ t: "mic", on: true });
  await caio.find((m) => m.t === "error");
  await tv.find((m) => m.mics?.length === 2 && m.voices.length === 2);
  bia.send({ t: "respond", key: current.key, accept: false });
  await tv.find((m) => m.mics?.length === 1 && m.current.name === "Ana");
}, 20_000);

test("the countdown runs on the server, a reload keeps the vote, and a restart keeps the party", async () => {
  const { code, token } = await newRoom();
  let tv = await connect(code, { t: "tv", token });
  const ana = await join(code, "g", "Ana"), bia = await join(code, "h", "Bia"), caio = await join(code, "i", "Caio");
  ana.send({ t: "add", link: VIDEO });
  const { current } = await tv.find((m) => m.phase === "calling");
  ana.send({ t: "start" });
  await tv.find((m) => m.phase === "singing");
  tv.send({ t: "ended", key: current.key });
  await bia.find((m) => m.phase === "voting" && m.remainingMs > 10_000);
  bia.send({ t: "vote", score: 4 });
  await bia.find((m) => m.myVote === 4);
  bia.ws.close();
  const again = await join(code, "h", "Bia");
  await Bun.sleep(500); // past the grace period: she came back, so nothing is lost
  expect((await again.find((m) => m.t === "state")).myVote).toBe(4);
  await server.stop();
  await start();
  tv = await connect(code, { t: "tv", token });
  const s = await tv.find((m) => m.t === "state");
  expect(s.code).toBe(code);
  await tv.find((m) => m.phase === "idle" && m.performed === 1); // nobody else returned: the vote closes with what it has
  expect((await tv.find((m) => m.performed === 1)).history[0]).toMatchObject({ name: "Ana", score: 4 });
  void caio;
}, 40_000);

test("photos: only for people in the party, only pictures, and gone when removed", async () => {
  const { code } = await newRoom();
  const ana = await join(code, "j", "Ana");
  const { me } = await ana.find((m) => m.t === "state");
  const jpeg = new Uint8Array(2000).fill(7); jpeg.set([0xff, 0xd8, 0xff]);
  const put = (token: string, body: Uint8Array | string) => fetch(`${server.base}/photos/${code}`, { method: "PUT", headers: { "x-token": token }, body: body as BodyInit }).then((r) => r.status);
  expect(await put("z".repeat(20), jpeg)).toBe(403);
  expect(await put("j".repeat(20), "<script>")).toBe(415);
  expect(await put("j".repeat(20), new Uint8Array(70_000))).toBe(413);
  expect(await put("j".repeat(20), jpeg)).toBe(204);
  const { face } = (await ana.find((m) => m.t === "state" && String(m.people[0].face).includes("|"))).people[0];
  const url = `${server.base}/photos/${face.split("|")[1]}`;
  expect(url).toContain(me);
  expect((await (await fetch(url)).arrayBuffer()).byteLength).toBe(2000);
  await fetch(`${server.base}/photos/${code}`, { method: "DELETE", headers: { "x-token": "j".repeat(20) } });
  expect((await fetch(url)).status).toBe(404);
}, 20_000);

test("nearby: a stage shows up for its network, follows the party and hides when the host says so", async () => {
  const stages = async () => ((await (await fetch(`${server.base}/api/nearby`)).json()) as { stages: { code: string; host: string | null; people: number }[] }).stages;
  const listed = async (code: string, want: (s?: { host: string | null; people: number }) => boolean) => {
    for (let i = 0; i < 100; i++) { if (want((await stages()).find((s) => s.code === code))) return true; await Bun.sleep(30); }
    return false;
  };
  const { code, token } = await newRoom();
  expect((await stages()).some((s) => s.code === code)).toBe(false); // no screen on yet
  const tv = await connect(code, { t: "tv", token });
  expect(await listed(code, (s) => s?.people === 0 && s.host === null)).toBe(true);
  const ana = await join(code, "n", "Ana");
  ana.send({ t: "discoverable", on: false });
  expect(await listed(code, (s) => !s)).toBe(true);
  const bia = await join(code, "m", "Bia");
  bia.send({ t: "discoverable", on: true });
  expect((await bia.find((m) => m.t === "error")).message).toContain("comanda");
  ana.send({ t: "discoverable", on: true });
  expect(await listed(code, (s) => s?.host === "Ana" && s.people === 2)).toBe(true);
  for (const c of [tv, ana, bia]) c.ws.close();
});

test("unknown rooms, foreign pages and floods are turned away", async () => {
  const lost = await connect("ZZZZZ", { t: "screen", screen: "c-abcd" });
  await lost.find((m) => m.t === "noRoom");
  await expect(new Promise((ok, fail) => { const ws = new WebSocket(`ws://localhost:${PORT}/ws/ZZZZZ`, { headers: { origin: "https://evil.example" } } as any); ws.onopen = ok; ws.onerror = () => fail(new Error("refused")); })).rejects.toThrow("refused");
  expect((await fetch(server.base)).headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  const statuses: number[] = [];
  for (let i = 0; i < 14; i++) statuses.push((await fetch(`${server.base}/api/rooms`, { method: "POST" })).status);
  expect(statuses).toContain(429);
}, 20_000);
