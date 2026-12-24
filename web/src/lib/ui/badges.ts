// Everyone picks a badge. Its colour is the person's spotlight gel, used in the voice ribbon and the audience light.
import type { Face } from "../../../../shared/protocol";

const [AMBER, ROSE, LILAC, INDIGO, AQUA, CREAM] = ["#ffb45c", "#ff9fb0", "#c9a7ff", "#9db8ff", "#8fdccb", "#ffe9e1"] as const;
type BadgeArt = { name: string; color: string; art: string };
export const BADGES: readonly BadgeArt[] = [
  { name: "Lua", color: AMBER, art: '<path d="M30 11a14 14 0 1 0 7 19 11.500 11.500 0 0 1-7-19z"/>' },
  { name: "Leque", color: ROSE, art: '<path d="M24 37 8 21a22.600 22.600 0 0 1 32 0z"/><path class="v" d="M24 37 15 16M24 37V14M24 37l9-21"/>' },
  { name: "Raio", color: LILAC, art: '<path d="M28 8 13 27h9l-3 13 16-20h-9z"/>' },
  { name: "Disco", color: INDIGO, art: '<circle cx="24" cy="24" r="19"/><path class="v" d="M24 11.500A12.500 12.500 0 0 1 36.500 24M24 36.500A12.500 12.500 0 0 1 11.500 24M24 7.500A16.500 16.500 0 0 1 40.500 24M24 40.500A16.500 16.500 0 0 1 7.500 24"/><circle class="f" cx="24" cy="24" r="7"/><circle cx="24" cy="24" r="1.800"/>' },
  { name: "Flor", color: AQUA, art: '<g><circle cx="24" cy="15" r="6.500"/><circle cx="32.600" cy="21.200" r="6.500"/><circle cx="29.300" cy="31.300" r="6.500"/><circle cx="18.700" cy="31.300" r="6.500"/><circle cx="15.400" cy="21.200" r="6.500"/></g><circle class="f" cx="24" cy="24" r="4.200"/>' },
  { name: "Cartola", color: CREAM, art: '<path d="M15 10h18l-2 20h8v5H9v-5h8z"/><path class="v" d="M17 25h14"/>' },
  { name: "Coroa", color: AMBER, art: '<path d="M9 35V16l8.500 7L24 11l6.500 12 8.500-7v19z"/><path class="v" d="M9 30.500h30"/>' },
  { name: "Máscara", color: ROSE, art: '<path d="M8 15c6-2 11-2 16 1.500C29 13 34 13 40 15c0 11-4 18-10.500 18-3.500 0-4-3.500-5.500-3.500S22 33 18.500 33C12 33 8 26 8 15z"/><path class="f" d="M13 21.500q4.500-3 8 1-4.500 2.800-8-1zM35 21.500q-4.500-3-8 1 4.500 2.800 8-1z"/>' },
  { name: "Gato", color: LILAC, art: '<path d="M10 10l9 6q5-1.400 10 0l9-6v16a14 12 0 0 1-28 0z"/><path class="f" d="M16 24q3-3 6 0-3 3-6 0zM26 24q3-3 6 0-3 3-6 0z"/>' },
  { name: "Taça", color: INDIGO, art: '<path d="M9 11h30L26 27v8h6v4H16v-4h6v-8z"/><path class="v" d="M16 16h16"/>' },
  { name: "Cereja", color: AQUA, art: '<circle cx="16" cy="32" r="7"/><circle cx="32" cy="31" r="7"/><path d="M29 9c4-2 9-1 12 3-4 3-9 2-12-3z"/><path class="t" d="M16 26C17 18 21 12 29 9c0 6 1 11 3 16"/>' },
  { name: "Sol", color: CREAM, art: '<circle cx="24" cy="24" r="7.500"/><path class="t" d="M24 8v4M24 36v4M8 24h4M36 24h4M12.700 12.700l2.800 2.800M32.500 32.500l2.800 2.800M35.300 12.700l-2.800 2.800M15.500 32.500l-2.800 2.800"/>' },
];
export const badgeAt = (i: number): BadgeArt => BADGES[i] ?? BADGES[0]!;

export function parseFace(face: Face | undefined) {
  const [badge, photo] = String(face ?? 0).split("|");
  return { badge: Number(badge), photo: photo ? `/photos/${photo}` : null };
}
export const colorOf = (face: Face | undefined) => badgeAt(parseFace(face).badge).color;

const cache = new Map<number, string>();
/** The badge as a standalone SVG: inner classes become attributes, so it also works as an image on the poster. */
export function badgeSvg(i: number): string {
  let svg = cache.get(i);
  if (!svg) {
    const { color, art } = badgeAt(i);
    const drawing = art.split('class="f"').join(`fill="${color}"`).split('class="v"').join(`fill="none" stroke="${color}" stroke-width="2.200"`)
      .split('class="t"').join('fill="none" stroke="#2a0510" stroke-width="3" stroke-linecap="round"');
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="${color}"/><g fill="#2a0510" transform="translate(4.300 4.300) scale(.82)">${drawing}</g></svg>`;
    cache.set(i, svg);
  }
  return svg;
}
