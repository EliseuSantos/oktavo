// What this device can do, and the few browser quirks the app has to live with.

/** Smart TVs share one slow thread between the page, YouTube and the voice packets. */
export const isTv = /Web0S|webOS|Tizen|SMART-TV|SmartTV|BRAVIA|Android TV|GoogleTV|AFT/i.test(navigator.userAgent);

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
export const prefersReducedMotion = () => reducedMotion.matches;

/** Runs at the end of every touch or key press. On the iPhone only the end of a touch unlocks sound. */
export function onUserGesture(fn: () => void) {
  const types = ["pointerup", "touchend", "click", "keydown"] as const;
  for (const type of types) addEventListener(type, fn, { capture: true, passive: true });
  return () => { for (const type of types) removeEventListener(type, fn, { capture: true }); };
}

type AudioSessionType = "playback" | "play-and-record";
/** iPhone: "playback" is heard with the silent switch on; "play-and-record" is what allows the microphone. */
export function setAudioSession(type: AudioSessionType) {
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
  try { if (audioSession) audioSession.type = type; } catch { /* not supported */ }
}

/** Keeps the display on while the party is visible. */
export function keepAwake() {
  let lock: WakeLockSentinel | null = null;
  const request = async () => {
    if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
    try { lock = (await navigator.wakeLock?.request("screen")) ?? null; } catch { /* low battery or not supported */ }
  };
  document.addEventListener("visibilitychange", request);
  void request();
}
