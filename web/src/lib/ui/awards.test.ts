import { expect, test } from "bun:test";
import type { Performance, PersonView } from "../../../../shared/protocol";
import { awards } from "./awards";

const sang = (name: string, people: string[], score: number | null, applause: number): Performance =>
  ({ id: name, title: `Song of ${name}`, channel: "c", name, people, faces: people.map(() => 0), score, applause, encore: false });
const person = (id: string, name: string): PersonView => ({ id, name, badge: 0, face: 0, present: true, songs: 1, average: null });
const people = [person("a", "Ana"), person("b", "Bia"), person("c", "Caio")];

test("a single song gets no prizes", () => {
  expect(awards([sang("Ana", ["a"], 5, 9)], people)).toEqual([]);
});

test("prizes: best score, most applause, best duet and whoever sang the most", () => {
  const list = awards([sang("Ana", ["a"], 4.5, 2), sang("Bia", ["b"], 3, 7), sang("Ana e Caio", ["a", "c"], 4, 0), sang("Caio", ["c"], null, 0)], people);
  expect(list.map((x) => [x.id, x.name])).toEqual([["score", "Ana"], ["applause", "Bia"], ["duet", "Ana e Caio"], ["stage", "Ana"]]);
  expect(list[1]!.detail).toBe("7 aplausos em Song of Bia");
  expect(list[3]!.detail).toBe("2 músicas");
});

test("no applause, no duet and nobody twice: only the score prize", () => {
  expect(awards([sang("Ana", ["a"], 3, 0), sang("Bia", ["b"], 4, 0)], people).map((x) => x.id)).toEqual(["score"]);
});
