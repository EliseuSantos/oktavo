import { type Component, mount } from "svelte";
import "../styles/app.css";

/** Puts a screen on the page and tells boot.js that the program is alive. */
export function start(screen: Component) {
  mount(screen, { target: document.body });
  document.documentElement.dataset.ready = "1";
}
