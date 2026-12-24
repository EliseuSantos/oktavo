const FIRST_BIN = 6;
const PATIENCE = 8;

/** A feedback howl is a single, steady tone far above the rest; a voice has harmonics and moves. Returns the bin or -1. */
export function createFeedbackDetector() {
  let last = -1, times = 0;
  return (spectrum: Float32Array): number => {
    let peak = FIRST_BIN;
    for (let i = FIRST_BIN; i < spectrum.length; i++) if (spectrum[i]! > spectrum[peak]!) peak = i;
    let second = -200;
    for (let i = FIRST_BIN; i < spectrum.length; i++) if (Math.abs(i - peak) > 4 && spectrum[i]! > second) second = spectrum[i]!;
    const level = spectrum[peak]!;
    times = level > -45 && level - second > 18 && Math.abs(peak - last) <= 1 ? times + 1 : 0;
    last = peak;
    if (times < PATIENCE) return -1;
    times = 0;
    return peak;
  };
}
