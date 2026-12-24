import type { Face, Performance, PersonView } from "../../../../shared/protocol";
import { formatScore } from "./format";

export type Award = { id: string; title: string; name: string; faces: Face[]; detail: string };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** The first of the best, so an earlier performance keeps a tie. */
function best<T>(list: readonly T[], value: (item: T) => number | null) {
  let winner: T | undefined, top = -Infinity;
  for (const item of list) { const v = value(item); if (v !== null && v > top) { top = v; winner = item; } }
  return winner;
}

/** The night's prizes. A party of one song has nothing to compare, so it gets none. */
export function awards(history: readonly Performance[], people: readonly PersonView[]): Award[] {
  if (history.length < 2) return [];
  const list: Award[] = [];
  const of = (id: string, title: string, h: Performance, detail: string) => list.push({ id, title, name: h.name, faces: h.faces, detail });

  const top = best(history, (h) => h.score);
  if (top) of("score", "Nota mais alta", top, `${formatScore(top.score!)} em ${top.title}`);
  const loudest = best(history, (h) => h.applause || null);
  if (loudest) of("applause", "Mais aplaudido", loudest, `${plural(loudest.applause, "aplauso", "aplausos")} em ${loudest.title}`);
  const duet = best(history.filter((h) => h.people.length > 1), (h) => h.score ?? 0);
  if (duet) of("duet", "Dupla da noite", duet, duet.title);

  const times = new Map<string, number>();
  for (const h of history) for (const id of h.people) times.set(id, (times.get(id) ?? 0) + 1);
  const busiest = best([...times], ([, n]) => (n > 1 ? n : null));
  const owner = busiest && people.find((p) => p.id === busiest[0]);
  if (owner) list.push({ id: "stage", title: "Dono do palco", name: owner.name, faces: [owner.face], detail: plural(busiest[1], "música", "músicas") });
  return list;
}
