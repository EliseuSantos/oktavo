// Stages open on one home network, so a phone on the same Wi-Fi can find them without typing a code.
// One object per network; it only knows room codes and what a guest needs to recognise the party.
import { DurableObject } from "cloudflare:workers";
import type { NearbyStage } from "../shared/protocol";
import type { Env } from "./index";

type Entry = Omit<NearbyStage, "code"> & { at: number };

/** A stage that stopped announcing itself for this long is gone. */
export const NEARBY_TTL = 150_000;
const SHOWN = 6;

export class Nearby extends DurableObject<Env> {
  async announce(code: string, stage: Omit<NearbyStage, "code">) {
    await this.ctx.storage.put<Entry>(code, { ...stage, at: Date.now() });
  }

  async withdraw(code: string) {
    await this.ctx.storage.delete(code);
  }

  async list(): Promise<NearbyStage[]> {
    const all = await this.ctx.storage.list<Entry>(), limit = Date.now() - NEARBY_TTL, fresh: (NearbyStage & { at: number })[] = [], stale: string[] = [];
    for (const [code, entry] of all) {
      if (entry.at < limit) stale.push(code);
      else fresh.push({ code, ...entry });
    }
    if (stale.length) await this.ctx.storage.delete(stale);
    return fresh.sort((a, b) => b.at - a.at).slice(0, SHOWN).map(({ at: _at, ...stage }) => stage);
  }
}

/**
 * What two devices on the same home network have in common, as seen from here: the public address.
 * IPv6 gives every device its own, so only the network half counts. Hashed, so the address itself is never stored.
 */
export async function networkKey(address: string) {
  const network = address.includes(":") ? address.split(":").slice(0, 4).join(":") : address;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`oktavo network ${network}`));
  return Array.from(new Uint8Array(digest, 0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}
