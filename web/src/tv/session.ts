// Which room this screen belongs to: its own party, or someone else's as an extra screen (?room=CODE).
import { EXTRA_SCREEN, ROOM_CODE } from "../../../shared/protocol";
import { clearSession, readSession, saveSession, type TvSession } from "../lib/session";

const query = new URLSearchParams(location.search);
export const guestOf = query.get("room")?.toUpperCase() ?? null;
const TAB_KEY = guestOf ? "oktavo.screen" : "oktavo.tv";

/** This tab was already showing the party: a reload goes straight back to the stage. */
export const wasOpen = () => sessionStorage.getItem(TAB_KEY) !== null;
export const previousParty = () => (guestOf ? null : readSession("tv"));
export function forgetParty() {
  sessionStorage.removeItem(TAB_KEY);
  clearSession("tv");
}

export type Place = { code: string; screen: string } & ({ token: string } | { token?: undefined });

export async function findPlace(): Promise<Place | null> {
  if (guestOf) {
    if (!ROOM_CODE.test(guestOf)) return null;
    const asked = query.get("screen"); // a link that already picks the screen
    let screen = asked && EXTRA_SCREEN.test(asked) ? asked : sessionStorage.getItem(TAB_KEY);
    if (!screen) screen = `c-${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(16).padStart(8, "0")}`;
    sessionStorage.setItem(TAB_KEY, screen);
    return { code: guestOf, screen };
  }
  let party = JSON.parse(sessionStorage.getItem(TAB_KEY) ?? "null") as TvSession | null;
  party ??= readSession("tv");
  if (!party) {
    const response = await fetch("/api/rooms", { method: "POST" });
    if (!response.ok) throw new Error("room");
    party = (await response.json()) as TvSession;
  }
  sessionStorage.setItem(TAB_KEY, JSON.stringify(party));
  saveSession("tv", party);
  return { code: party.code, token: party.token, screen: "tv" };
}
