import { prefersReducedMotion } from "../platform";

const COLORS = ["#a51d3c", "#ff5a47", "#e88f92", "#c22b4a"];

/** Petals thrown on the stage: the audience applauds whoever rocked it. */
export function throwPetals(canvas: HTMLCanvasElement, count: number) {
  if (prefersReducedMotion()) return () => {};
  const W = (canvas.width = canvas.clientWidth), H = (canvas.height = canvas.clientHeight), c = canvas.getContext("2d")!;
  const petals = Array.from({ length: count }, (_, i) => ({
    x: Math.random() * W, y: -H * (0.05 + Math.random() * 0.9), fall: H * (0.2 + Math.random() * 0.16), size: H * (0.011 + Math.random() * 0.014),
    angle: Math.random() * 7, spin: 1 + Math.random() * 2, color: COLORS[i % COLORS.length]!,
  }));
  let before = performance.now(), frame = 0;
  function draw(time: number) {
    const dt = Math.min(0.05, (time - before) / 1000);
    before = time;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, H);
    let alive = false;
    for (const p of petals) {
      p.y += p.fall * dt;
      p.angle += p.spin * dt;
      if (p.y > H + 40) continue;
      alive = true;
      const tilt = Math.cos(p.angle * 1.3), cos = Math.cos(p.angle), sin = Math.sin(p.angle), r = p.size;
      c.setTransform(cos, sin, -sin * tilt, cos * tilt, p.x + Math.sin(p.angle * 0.9) * r * 4, p.y);
      c.fillStyle = p.color;
      c.beginPath();
      c.moveTo(0, -r);
      c.bezierCurveTo(r * 1.5, -r * 0.9, r, r * 1.1, 0, r * 1.2);
      c.bezierCurveTo(-r, r * 1.1, -r * 1.5, -r * 0.9, 0, -r);
      c.fill();
    }
    if (alive) frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}
