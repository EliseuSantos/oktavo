// WebSocket to the room. Reconnects by itself, introduces itself again and keeps the room's clock.
import type { ClientMessage, ServerMessage } from "../../../shared/protocol";

export type Incoming = Exclude<ServerMessage, { t: "pong" }> | { t: "down" };
export type Connection = ReturnType<typeof connect>;

const BUSY_PING = 5000;
const IDLE_PING = 45_000; // slow enough for an idle room to sleep on the server
const MAX_RETRY = 8000;

export function connect(code: string, introduce: () => ClientMessage, onMessage: (m: Incoming) => void) {
  let ws: WebSocket;
  let retry = 500, stopped = false, stale = false, lastPing = 0, busy = true;
  let samples: { rtt: number; offset: number }[] = [];
  let offset = 0;

  const send = (m: ClientMessage) => {
    if (ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(m));
    return true;
  };
  const ping = () => { lastPing = Date.now(); send({ t: "ping", t0: lastPing }); };
  const calibrate = () => { for (let i = 0; i < 5; i++) setTimeout(ping, i * 200); };

  /** Room time comes from the fastest answer among the latest ones. */
  function pong(t0: number, now: number) {
    const t1 = Date.now();
    if (stale) { samples = []; stale = false; } // the clock may have moved while the device slept
    samples.push({ rtt: t1 - t0, offset: now - (t0 + t1) / 2 });
    if (samples.length > 12) samples.shift();
    offset = samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
  }

  function open() {
    ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/${code}`);
    ws.onopen = () => { retry = 500; send(introduce()); calibrate(); };
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data as string) as ServerMessage;
      if (m.t === "pong") return pong(m.t0, m.now);
      if (m.t === "noRoom" || m.t === "removed") stopped = true;
      onMessage(m);
    };
    ws.onclose = () => {
      if (stopped) return;
      onMessage({ t: "down" });
      setTimeout(() => stopped || open(), (retry = Math.min(retry * 2, MAX_RETRY)));
    };
  }

  const heartbeat = setInterval(() => { if (Date.now() - lastPing >= (busy ? BUSY_PING : IDLE_PING) - 100) ping(); }, 1000);
  const onVisible = () => { if (!document.hidden) { stale = true; calibrate(); } };
  document.addEventListener("visibilitychange", onVisible);
  open();

  return {
    send,
    /** True once this device knows the room's time. */
    synced: () => samples.length > 0,
    now: () => Date.now() + offset,
    setBusy(value: boolean) { if (value && !busy) calibrate(); busy = value; },
    stop() {
      stopped = true;
      clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", onVisible);
      ws.close();
    },
  };
}
