import type { ReactionKind } from "../../../../shared/protocol";

/** Drawn for Oktavo. These are fixed strings from here, never someone else's text. */
export const REACTION_ART: Record<ReactionKind, { label: string; art: string }> = {
  fire: { label: "Fogo", art: '<path fill="#ff5a47" d="M25 3c2 9 14 14 14 27a15 15 0 0 1-30 0c0-7 4-11 7-16 1 4 3 6 5 6 2-5 1-11 4-17z"/><path fill="#ffe9e1" d="M24 25c1 5 7 7 7 13a7 7 0 0 1-14 0c0-5 5-8 7-13z"/>' },
  love: { label: "Amei", art: '<path fill="#ff9f95" d="M24 43C10 33 4 26 4 17a10.500 10.500 0 0 1 20-4.500A10.500 10.500 0 0 1 44 17c0 9-6 16-20 26z"/><path fill="none" stroke="#ffe9e1" stroke-width="4" stroke-linecap="round" d="M11 18a5 5 0 0 1 5-6"/>' },
  wow: { label: "Arrasou", art: '<path fill="#ffe9e1" stroke="#ffe9e1" stroke-width="4" stroke-linejoin="round" d="M24 6l5.500 11.500 12.500 1.700-9.200 8.700 2.300 12.500L24 34.300l-11.100 6.100 2.300-12.500L6 19.200l12.500-1.700z"/><path fill="#edbcb7" d="M24 4v30.300l11.100 6.100-2.300-12.500 9.200-8.700-12.500-1.700z"/>' },
  laugh: { label: "Ri", art: '<circle cx="24" cy="24" r="20" fill="#ffe9e1"/><path fill="none" stroke="#360b1a" stroke-width="3.500" stroke-linecap="round" d="M11 19q4.500-5.500 9 0M28 19q4.500-5.500 9 0"/><path fill="#360b1a" d="M12 25h24a12 12 0 0 1-24 0z"/><path fill="#ff5a47" d="M17 34.700a8 5.500 0 0 1 14 0 12 12 0 0 1-14 0z"/>' },
  encore: { label: "Bis", art: '<path fill="none" stroke="#ff9f95" stroke-width="6" stroke-linecap="round" d="M36 12A17 17 0 1 0 41 25"/><path fill="#ff9f95" d="M42 3v16H26z"/><path fill="#ff5a47" stroke="#ff5a47" stroke-width="3" stroke-linejoin="round" d="M20 18l11 6.500L20 31z"/>' },
};
