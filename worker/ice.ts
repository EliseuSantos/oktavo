// Addresses that help the phone and the TV find each other. The home network always wins when it works.
import type { IceServer } from "../shared/protocol";
import type { Env } from "./index";

const STUN: IceServer[] = [{ urls: ["stun:stun.cloudflare.com:3478"] }];
const TTL_SECONDS = 12 * 3600;
let cached: { servers: IceServer[]; until: number } | null = null;

/** STUN plus short-lived TURN credentials, used when a direct connection is impossible. */
export async function iceServers(env: Env): Promise<IceServer[]> {
  if (env.ICE_SERVERS) return JSON.parse(env.ICE_SERVERS) as IceServer[];
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return STUN;
  if (cached && Date.now() < cached.until) return cached.servers;
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: TTL_SECONDS }),
      signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) throw new Error(`status ${r.status}`);
    const { iceServers: servers } = (await r.json()) as { iceServers: IceServer[] };
    cached = { servers, until: Date.now() + (TTL_SECONDS / 2) * 1000 };
    return servers;
  } catch (e) {
    console.error("TURN credentials failed:", e);
    return STUN;
  }
}
