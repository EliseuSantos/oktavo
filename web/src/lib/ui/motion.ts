import { cubicOut } from "svelte/easing";
import { prefersReducedMotion } from "../platform";

const duration = (ms: number) => () => (prefersReducedMotion() ? 0 : ms);
/** Whoever was already in a list slides to the new place. */
export const slide = { duration: duration(480), easing: cubicOut };

/** Whoever just arrived comes into view. */
export function arrive(_: Element) {
  return { duration: prefersReducedMotion() ? 0 : 360, easing: cubicOut, css: (t: number, u: number) => `opacity:${t};transform:translateY(${u * 14}px)` };
}
