import { expect, test } from "bun:test";
// @ts-expect-error módulo do navegador, sem tipos
import { Fila, Tratamento } from "../public/voz.js";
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

/** Toca 20 s de voz crua chegando em pedaços de 10 ms, com atraso de rede e relógio do celular um pouco diferente. */
function tocarFila(atrasoDe: (i: number) => number, perde: (i: number) => boolean, desvio = 1) {
  const f = new Fila(TAXA), chegadas: { em: number; seq: number }[] = [];
  for (let i = 0; i < 2000; i++) if (!perde(i)) chegadas.push({ em: i * 10 * desvio + atrasoDe(i), seq: i });
  chegadas.sort((a, b) => a.em - b.em);
  const bloco = new Float32Array(128), som = new Int16Array(480).fill(8000), filas: number[] = [];
  let k = 0, falhasNoMeio = 0;
  for (let t = 0; t < 19_500; t += 128 / 48) {
    while (k < chegadas.length && chegadas[k]!.em <= t) f.por(chegadas[k++]!.seq, som, TAXA);
    f.ler(bloco);
    if (!bloco.every(Number.isFinite)) throw new Error("som inválido");
    if (t < 10_000) falhasNoMeio = f.falhas; else filas.push((f.cheio / TAXA) * 1000);
  }
  return { media: filas.reduce((a, b) => a + b, 0) / filas.length, falhasNoFim: f.falhas - falhasNoMeio };
}
const semPerda = () => false;
test("fila da voz crua: rede boa quase não espera", () => {
  const r = tocarFila((i) => (i * 7) % 3, semPerda);
  expect(r.media).toBeLessThan(25);
  expect(r.falhasNoFim).toBe(0);
});
test("fila da voz crua: Wi-Fi que oscila até 25 ms, com perdas, se ajusta sem crescer", () => {
  const r = tocarFila((i) => (i * 7919) % 26, (i) => i % 50 === 0);
  expect(r.media).toBeLessThan(60);
  expect(r.falhasNoFim).toBeLessThan(8);
});
test("fila da voz crua: relógio do celular mais rápido e um engasgo de 300 ms não acumulam atraso", () => {
  const r = tocarFila((i) => (i > 300 && i < 330 ? (330 - i) * 10 : 2), semPerda, 0.9998);
  expect(r.media).toBeLessThan(30);
});
test("fila da voz crua: TV que puxa 43 ms de uma vez não fica falhando", () => {
  const f = new Fila(TAXA, 0.0427 * TAXA), som = new Int16Array(480).fill(8000), bloco = new Float32Array(128);
  let k = 0, meio = 0;
  for (let n = 0; n < 400; n++) {
    const t = (n * 2048) / 48;
    while (k * 10 + ((k * 7) % 4) <= t) f.por(k++, som, TAXA);
    for (let i = 0; i < 16; i++) f.ler(bloco);
    if (n === 200) meio = f.falhas;
  }
  expect(f.falhas - meio).toBe(0);
  expect((f.cheio / TAXA) * 1000).toBeLessThan(40);
});
