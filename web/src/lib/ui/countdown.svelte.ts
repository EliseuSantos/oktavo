/** Whole seconds until a moment on this device's clock. */
export class Countdown {
  seconds = $state(0);
  #end = 0;
  #update = () => { this.seconds = Math.max(0, Math.ceil((this.#end - Date.now()) / 1000)); };

  constructor() { $effect(() => { const timer = setInterval(this.#update, 250); return () => clearInterval(timer); }); }
  start(ms: number) { this.#end = Date.now() + ms; this.#update(); }
}
