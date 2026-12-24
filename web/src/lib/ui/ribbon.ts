// The voice ribbon: one band of colour per microphone, waving with the sound.
import { isTv, prefersReducedMotion } from "../platform";

export type RibbonVoice = { id: string; level: number; color: string };
const HISTORY = 28;
const LAYERS = [[5.2, 3.1, 0, 0.95], [7.7, -2.3, 2.1, 0.5], [3.6, 1.7, 4.2, 0.28]] as const;
const FRAME_GAP = isTv ? 60 : 0; // about 15 fps is enough across the room, and the TV rests in between
const STEPS = isTv ? 24 : 60;

export function drawRibbon(canvas: HTMLCanvasElement, read: () => RibbonVoice[]) {
  const c = canvas.getContext("2d")!, histories = new Map<string, Float32Array>();
  let sampledAt = 0, phase = 0, before = 0, frame = 0, timer: ReturnType<typeof setTimeout> | undefined, width = 0, height = 0;
  // Asking the page for the size on every frame would force a layout.
  const sizes = new ResizeObserver(([entry]) => { ({ width, height } = entry!.contentRect); });
  sizes.observe(canvas);

  const request = () => { frame = requestAnimationFrame(draw); };
  const next = () => { if (FRAME_GAP) timer = setTimeout(request, FRAME_GAP); else request(); };
  function draw(time: number) {
    next();
    const elapsed = Math.min(80, time - before);
    before = time;
    if (!width || document.hidden) return;
    const voices = read(), dpr = isTv ? 1 : Math.min(2, devicePixelRatio), w = Math.round(width * dpr), h = Math.round(height * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (!prefersReducedMotion()) phase += elapsed / 1000;
    const sample = time - sampledAt > 40;
    if (sample) sampledAt = time;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, width, height);
    voices.forEach(({ id, level, color }, index) => {
      let history = histories.get(id);
      if (!history) histories.set(id, (history = new Float32Array(HISTORY)));
      if (sample) {
        // The ear's scale: quiet speech also shows.
        const target = Math.max(0, Math.min(1, (20 * Math.log10(Math.max(level, 1e-5)) + 55) / 45));
        history.copyWithin(1, 0);
        history[0] = history[1]! + (target - history[1]!) * 0.6;
      }
      const strength = (u: number) => {
        const p = Math.abs(u) * (HISTORY - 1), i = Math.floor(p), a = history[i]!, b = history[Math.min(HISTORY - 1, i + 1)]!;
        return (0.03 + 0.97 * (a + (b - a) * (p - i))) * (1 - u * u) ** 1.2;
      };
      c.fillStyle = color;
      for (const [waves, speed, turn, opacity] of LAYERS) {
        const y = (u: number, shift: number, scale: number) => height / 2 + Math.sin(u * waves + phase * speed + turn + index * 1.6 + shift) * strength(u) * height * 0.46 * scale;
        c.globalAlpha = opacity;
        c.beginPath();
        for (let i = 0; i <= STEPS; i++) { const u = (i * 2) / STEPS - 1; c.lineTo(((u + 1) / 2) * width, y(u, 0, 1) - 0.8); }
        for (let i = STEPS; i >= 0; i--) { const u = (i * 2) / STEPS - 1; c.lineTo(((u + 1) / 2) * width, y(u, 0.9, 0.55) + 0.8); }
        c.fill();
      }
    });
    c.globalAlpha = 1;
    if (histories.size > voices.length) for (const id of histories.keys()) if (!voices.some((v) => v.id === id)) histories.delete(id);
  }
  request();
  return () => { cancelAnimationFrame(frame); clearTimeout(timer); sizes.disconnect(); };
}
