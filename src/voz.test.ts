import { expect, test } from "bun:test";
// @ts-expect-error módulo do navegador, sem tipos
import { Tratamento } from "../public/voz.js";
// @ts-expect-error módulo do navegador, sem tipos
import { criarDetector } from "../public/palco.js";

const TAXA = 48000;
/** Voz de mentira: 200 Hz com harmônicos. */
const voz = (i: number, v: number) => v * (0.6 * Math.sin((i * 2 * Math.PI * 200) / TAXA) + 0.4 * Math.sin((i * 2 * Math.PI * 400) / TAXA));
function passar(t: any, s: number, v: number) {
  let pico = 0, salto = 0, antes = 0;
  const n = s * TAXA;
  for (let i = 0; i < n; i++) {
    const y = t.amostra(voz(i, v));
    if (i > n / 2) { pico = Math.max(pico, Math.abs(y)); salto = Math.max(salto, Math.abs(y - antes)); }
    antes = y;
  }
  return { pico, salto };
}

test("voz baixa sobe, voz alta não estoura", () => {
  expect(passar(new Tratamento(TAXA), 3, 0.02).pico).toBeGreaterThan(0.12);
  const alta = passar(new Tratamento(TAXA), 3, 1);
  expect(alta.pico).toBeLessThan(0.99);
  const t = new Tratamento(TAXA);
  t.volume = 2;
  expect(passar(t, 3, 1).pico).toBeLessThan(0.99);
});

test("a música que vaza no microfone não é aumentada quando a pessoa para de cantar", () => {
  const t = new Tratamento(TAXA);
  const cantando = passar(t, 3, 0.2).pico;
  const vazamento = passar(t, 10, 0.015).pico; // só o vazamento, por 10 s
  expect(20 * Math.log10(cantando / vazamento)).toBeGreaterThan(28); // entrou 22 dB abaixo, sai ainda mais baixo
});

test("a primeira sílaba depois do silêncio não é engolida nem estala", () => {
  const t = new Tratamento(TAXA);
  passar(t, 2, 0.2);
  passar(t, 2, 0);
  let pico = 0;
  for (let i = 0; i < 0.02 * TAXA; i++) pico = Math.max(pico, Math.abs(t.amostra(voz(i, 0.2))));
  expect(pico).toBeGreaterThan(0.2);
  expect(passar(t, 1, 0.2).salto).toBeLessThan(0.1);
});

test("detector: apito parado é cortado, voz e nota que se move não", () => {
  const espectro = (picos: [number, number][]) => { const e = new Float32Array(1024).fill(-100); for (const [i, db] of picos) e[i] = db; return e; };
  const rodar = (f: (n: number) => Float32Array) => { const d = criarDetector(); for (let n = 0; n < 30; n++) { const i = d(f(n)); if (i >= 0) return i; } return -1; };
  expect(rodar(() => espectro([[90, -15], [180, -50]]))).toBe(90);
  expect(rodar(() => espectro([[20, -15], [40, -22], [60, -28]]))).toBe(-1);
  expect(rodar((n) => espectro([[40 + (n % 6), -15]]))).toBe(-1);
  expect(rodar(() => espectro([[90, -70]]))).toBe(-1);
});
