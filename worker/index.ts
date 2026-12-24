// Entry point: pages, room creation, photos and the door to each room.
import { ROOM_CODE } from "../shared/protocol";
import { Nearby, networkKey } from "./nearby";
import { Room } from "./room";

export { Nearby, Room };

export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace<Room>;
  NEARBY: DurableObjectNamespace<Nearby>;
  /** Optional: lets the maintainer read a room's diagnostics. */
  DIAGNOSTICS_KEY?: string;
  /** Few actions per minute and address: opening rooms, sending photos, reporting errors. */
  SLOW_LIMIT: RateLimit;
  /** Generous, because a whole party shares one Wi-Fi address. */
  SOCKET_LIMIT: RateLimit;
  YOUTUBE_API_KEY?: string;
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
  /** Tests only. */
  ICE_SERVERS?: string;
  GRACE_MS?: string;
}

const SECURITY_HEADERS = {
  "Referrer-Policy": "strict-origin-when-cross-origin", // the YouTube player requires a referrer
  "X-Content-Type-Options": "nosniff",
  "Permissions-Policy": "microphone=(self), camera=(), geolocation=()",
  "Content-Security-Policy": [
    "default-src 'self'", "script-src 'self' https://www.youtube.com https://s.ytimg.com",
    "frame-src https://www.youtube.com https://www.youtube-nocookie.com", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
    "img-src 'self' data: blob: https://i.ytimg.com", "connect-src 'self' ws: wss:", "frame-ancestors 'none'", "base-uri 'none'",
    "form-action 'self'", "object-src 'none'",
  ].join("; "),
};
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const PHOTO_LIMIT = 60_000;

const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => CODE_LETTERS[n % CODE_LETTERS.length]).join("");
const addressOf = (request: Request) => request.headers.get("cf-connecting-ip") ?? "local";

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url), { pathname } = url;
    const room = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code), { locationHint: "sam" });
    const slowDown = async (action: string) => !(await env.SLOW_LIMIT.limit({ key: `${action} ${addressOf(request)}` })).success;

    if (pathname === "/") return page(env, url, "/");
    if (pathname === "/tv") return page(env, url, "/tv");
    if (/^\/s\/[A-Za-z0-9]{5}$/.test(pathname)) return page(env, url, "/phone");

    const socket = pathname.match(/^\/ws\/([A-Za-z0-9]{5})$/);
    if (socket) {
      if (request.headers.get("upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
      if (request.headers.get("origin") !== url.origin) return new Response("Forbidden", { status: 403 });
      if (!(await env.SOCKET_LIMIT.limit({ key: addressOf(request) })).success) return new Response("Too many connections", { status: 429 });
      // The room learns which network its TV is on, and nothing the browser sends can fake it.
      const headers = new Headers(request.headers);
      headers.set("x-network", await networkKey(addressOf(request)));
      return room(socket[1]!.toUpperCase()).fetch(new Request(request, { headers }));
    }

    // For the maintainer only, and only where a key was set as a secret.
    const diagnosed = /^\/api\/diagnostics\/([A-Za-z0-9]{5})$/.exec(pathname);
    if (diagnosed && request.method === "GET") {
      const key = request.headers.get("x-diagnostics-key") ?? "";
      if (!env.DIAGNOSTICS_KEY || key.length !== env.DIAGNOSTICS_KEY.length || !(crypto.subtle as SubtleCrypto & { timingSafeEqual(a: BufferSource, b: BufferSource): boolean }).timingSafeEqual(new TextEncoder().encode(key), new TextEncoder().encode(env.DIAGNOSTICS_KEY))) return new Response(null, { status: 404 });
      return Response.json(await room(diagnosed[1]!.toUpperCase()).readDiagnostics(Number(url.searchParams.get("from")) || 0), { headers: { "Cache-Control": "no-store" } });
    }

    // A 30 s stream of one small chunk every 10 ms: lets a screen measure how steadily it receives over TCP (?pulse=1).
    if (pathname === "/api/pulse" && request.method === "GET") {
      let sent = 0;
      const stream = new ReadableStream<Uint8Array>({
        async pull(controller) {
          await scheduler.wait(10);
          controller.enqueue(new Uint8Array(160));
          if (++sent >= 3000) controller.close();
        },
      });
      return new Response(stream, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store", "content-encoding": "identity" } });
    }
    if (pathname === "/api/nearby" && request.method === "GET") {
      if (!(await env.SOCKET_LIMIT.limit({ key: `nearby ${addressOf(request)}` })).success) return Response.json({ stages: [] }, { status: 429 });
      const stages = await env.NEARBY.get(env.NEARBY.idFromName(await networkKey(addressOf(request)))).list();
      return Response.json({ stages }, { headers: { "Cache-Control": "no-store" } });
    }

    if (pathname === "/api/rooms" && request.method === "POST") {
      if (await slowDown("room")) return Response.json({ error: "Você abriu salas demais. Espere um minuto." }, { status: 429 });
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = newCode(), token = crypto.randomUUID();
        if (await room(code).create(code, token)) return Response.json({ code, token });
      }
      return Response.json({ error: "Não consegui abrir a sala. Tente de novo." }, { status: 503 });
    }

    if (pathname === "/api/errors" && request.method === "POST") {
      if (Number(request.headers.get("content-length") ?? Infinity) < 2000 && !(await slowDown("error"))) {
        console.warn("page error", JSON.stringify((await request.text()).slice(0, 500)), JSON.stringify((request.headers.get("user-agent") ?? "").slice(0, 160)));
      }
      return new Response(null, { status: 204 });
    }

    const photo = pathname.match(/^\/photos\/([^/]+)(?:\/([0-9a-f]{8}))?$/);
    if (photo && ROOM_CODE.test(photo[1]!)) {
      if (photo[2]) {
        const bytes = request.method === "GET" ? await room(photo[1]!).getPhoto(photo[2]) : null;
        if (!bytes) return new Response(null, { status: 404 });
        return new Response(bytes, { headers: { ...SECURITY_HEADERS, "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=21600, immutable" } });
      }
      if (await slowDown("photo")) return new Response("Fotos demais. Espere um pouco.", { status: 429 });
      return receivePhoto(request, room(photo[1]!));
    }
    return new Response("Página não encontrada", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

async function page(env: Env, url: URL, path: string) {
  const asset = await env.ASSETS.fetch(new URL(path, url.origin));
  const headers = new Headers(asset.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
  headers.set("Cache-Control", "no-cache, no-transform"); // the page names the exact version of every file
  return new Response(asset.body, { status: asset.status, headers });
}

async function receivePhoto(request: Request, room: DurableObjectStub<Room>) {
  const token = request.headers.get("x-token") ?? "";
  if (request.method === "DELETE") return new Response(null, { status: await room.putPhoto(token, null) });
  if (request.method !== "PUT") return new Response(null, { status: 405 });
  if (!(Number(request.headers.get("content-length")) <= PHOTO_LIMIT)) return new Response("Foto grande demais", { status: 413 });
  const bytes = await request.arrayBuffer(), head = new Uint8Array(bytes, 0, Math.min(3, bytes.byteLength));
  if (bytes.byteLength > PHOTO_LIMIT || head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) return new Response("Mande uma foto JPEG", { status: 415 });
  return new Response(null, { status: await room.putPhoto(token, bytes) });
}
