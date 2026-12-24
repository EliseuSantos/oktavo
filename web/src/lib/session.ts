// The party this device belongs to. Survives a reload, a closed tab and going back to the start; lasts 6 hours.
export type TvSession = { code: string; token: string };
/** `screen`: the one the person stands in front of, or null when watching on the phone. */
export type PhoneSession = { code: string; screen: string | null };
type Sessions = { tv: TvSession; phone: PhoneSession };

const TTL = 6 * 3_600_000;
const keyOf = (kind: keyof Sessions) => `oktavo.${kind}`;

export function readSession<K extends keyof Sessions>(kind: K): Sessions[K] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(kind)) ?? "null") as (Sessions[K] & { at: number }) | null;
    return saved?.code && Date.now() - saved.at < TTL ? saved : null;
  } catch { return null; }
}
export function saveSession<K extends keyof Sessions>(kind: K, data: Sessions[K]) {
  localStorage.setItem(keyOf(kind), JSON.stringify({ ...data, at: Date.now() }));
}
export function clearSession(kind: keyof Sessions) { localStorage.removeItem(keyOf(kind)); }
