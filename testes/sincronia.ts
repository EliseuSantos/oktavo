// Todos no mesmo ponto do vídeo, seja qual for a hora em que entraram. Rodar: bun run sincronia
import type { Page } from "playwright-core";
import { ambiente } from "./apoio";

const FOTOS = process.env.FOTOS ?? "/tmp/oktavo-sincronia";
type Aparelho = { carga: number; salto: number; hora?: number };
// Aparelhos diferentes: rápidos, lentos e com a hora errada.
const APARELHOS: Record<string, Aparelho> = {
  "TV": { carga: 500, salto: 200 },
  "TV lenta": { carga: 2600, salto: 700 },
  "TV atrasada": { carga: 1500, salto: 500, hora: 7000 },
  "TV da pausa": { carga: 900, salto: 300, hora: -4000 },
  "Ana": { carga: 1800, salto: 500 },
  "Bia": { carga: 2200, salto: 600, hora: 90_000 },
};
/** Hora verdadeira, mesmo no aparelho com relógio errado, menos a posição do vídeo: igual em todos quando sincronizados. */
const ponto = (p: Page) => p.evaluate(() => {
  const y = (window as any).__player;
  return { zero: performance.timeOrigin + performance.now() - y.getCurrentTime() * 1000, pos: y.getCurrentTime() as number, tocando: y.getPlayerState() === 1, vel: y.vel as number };
});
const dif = async (a: Page, b: Page) => { const [x, y] = await Promise.all([ponto(a), ponto(b)]); return { ms: Math.round(y.zero - x.zero), ok: x.tocando && y.tocando && y.vel === 1 && x.vel === 1 }; };
/** Quanto demora até ficar a menos de 60 ms e continuar assim. */
async function ate(a: Page, b: Page, limite = 14_000) {
  const t0 = Date.now();
  let desde = 0, d = { ms: NaN, ok: false };
  while (Date.now() - t0 < limite) {
    d = await dif(a, b);
    if (d.ok && Math.abs(d.ms) < 60) { desde ||= Date.now(); if (Date.now() - desde > 1200) return { segundos: (desde - t0) / 1000, ms: d.ms }; }
    else desde = 0;
    await Bun.sleep(80);
  }
  return { segundos: Infinity, ms: d.ms };
}

const base = (nome: string, porta: number) => ambiente(nome, porta, FOTOS, (ctx, quem) => ctx.addInitScript((a) => {
  Object.assign(window, { __demora: a, __dur: 240 });
  const certo = Date.now.bind(Date);
  Date.now = () => certo() + (a?.hora ?? 0);
}, APARELHOS[quem]!));
type T = Awaited<ReturnType<typeof ambiente>>;
async function tela(t: T, nome: string, codigo: string) {
  const p = await t.pagina(nome, { width: 960, height: 540 }, false);
  await p.goto(`${t.base}/tv?sala=${codigo}`);
  await p.click("#abrir");
  await p.locator("#abertura").waitFor({ state: "hidden" });
  return p;
}
async function cantar(t: T, p: Page) {
  await t.pedir(p, "YE7VzlLtp-4");
  await t.aba(p, "Palco");
  await Bun.sleep(3500); // a contagem dá tempo de todos prepararem o vídeo
  await p.click("#semMic");
}

const falhas: string[] = [];
const conferir = (t: T, oque: string, r: { segundos: number; ms: number }, max: number) => {
  const bom = r.segundos <= max;
  console.log(`${bom ? "ok " : "RUIM"} [${oque}] alinhou em ${r.segundos.toFixed(1)} s (meta ${max}), diferença final ${r.ms} ms`);
  if (!bom) falhas.push(oque);
};
const cenarios: Record<string, () => Promise<void>> = {
  async chegadas() {
    const t = await base("sincronia-chegadas", 4386);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv({ width: 960, height: 540 });
      const lenta = await tela(t, "TV lenta", codigo);
      const ana = await t.pessoa("Ana", codigo);
      await cantar(t, ana);
      conferir(t, "início junto, com uma tela lenta", await ate(tv, lenta), 2);
      const atrasada = await tela(t, "TV atrasada", codigo);
      conferir(t, "entrou no meio, com a hora errada", await ate(tv, atrasada), 5);
      const bia = await t.pessoa("Bia", codigo, undefined, true);
      conferir(t, "celular entrou no meio, com a hora errada", await ate(tv, bia), 6);
      await lenta.evaluate(() => (window as any).__player.travar(3000));
      await Bun.sleep(3100);
      conferir(t, "voltou depois de travar 3 s", await ate(tv, lenta), 4);
      await bia.evaluate(() => (window as any).__player.pauseVideo()); // o celular bloqueou e parou o vídeo
      await Bun.sleep(2000);
      conferir(t, "celular voltou depois de parar o vídeo", await ate(tv, bia), 5);
    });
  },
  async anuncio() {
    const t = await base("sincronia-anuncio", 4382);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv({ width: 960, height: 540 });
      const outra = await tela(t, "TV lenta", codigo), ana = await t.pessoa("Ana", codigo);
      await cantar(t, ana);
      await ate(tv, outra);
      const z0 = (await ponto(tv)).zero;
      await outra.evaluate(() => (window as any).__player.anuncio(5000));
      await Bun.sleep(5000);
      conferir(t, "anúncio em outra tela", await ate(tv, outra), 4);
      const pulo = Math.round((await ponto(tv)).zero - z0);
      t.ok(Math.abs(pulo) < 100, `quem canta não é interrompido pelo anúncio dos outros (${pulo} ms)`);
      await tv.evaluate(() => (window as any).__player.anuncio(5000));
      await outra.locator("#espere").waitFor();
      await Bun.sleep(1500);
      const [a, b] = [await ponto(tv), await ponto(outra)];
      t.ok(!b.tocando && Math.abs(a.pos - b.pos) < 0.3, `anúncio na tela de quem canta: as outras esperam (${a.pos.toFixed(2)} e ${b.pos.toFixed(2)})`);
      await tv.waitForFunction(() => !(window as any).__player.propaganda);
      conferir(t, "depois do anúncio de quem canta", await ate(tv, outra), 4);
      t.ok(!(await outra.locator("#espere").isVisible()), "o aviso de espera some");
    });
  },
  async presa() {
    const t = await base("sincronia-presa", 4387);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv({ width: 960, height: 540 });
      const ana = await t.pessoa("Ana", codigo, undefined, true), outra = await tela(t, "TV da outra casa", codigo);
      await cantar(t, ana);
      await ate(ana, tv);
      await ana.evaluate(() => (window as any).__player.anuncio(40_000)); // o vídeo de quem canta não anda mais
      await tv.locator("#espere").waitFor();
      const parou = (await ponto(tv)).pos;
      t.ok(true, "a festa espera o vídeo de quem canta");
      await tv.waitForFunction((x) => (window as any).__player.getCurrentTime() > x + 1, parou, { timeout: 32_000 });
      t.ok(!(await tv.locator("#espere").isVisible()), "passado o limite, a festa segue sem ele");
      conferir(t, "as outras telas seguem juntas", await ate(tv, outra), 4);
      await ana.waitForFunction(() => !(window as any).__player.propaganda, undefined, { timeout: 25_000 });
      conferir(t, "o vídeo de quem canta volta e alcança a festa", await ate(tv, ana), 6);
    });
  },
  async pausa() {
    const t = await base("sincronia-pausa", 4385);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv({ width: 960, height: 540 });
      const ana = await t.pessoa("Ana", codigo);
      await cantar(t, ana);
      await tv.waitForFunction(() => (window as any).__player.getCurrentTime() > 4);
      await ana.click("#pausar");
      await tv.waitForFunction(() => (window as any).__player.getPlayerState() === 2);
      const daPausa = await tela(t, "TV da pausa", codigo);
      await Bun.sleep(2500);
      const [a, b] = [await ponto(tv), await ponto(daPausa)];
      const certo = !b.tocando && Math.abs(a.pos - b.pos) < 0.3;
      console.log(`${certo ? "ok " : "RUIM"} [entrou durante a pausa] parada: ${!b.tocando}, posições ${a.pos.toFixed(2)} e ${b.pos.toFixed(2)}`);
      if (!certo) falhas.push("pausa");
      await ana.click("#pausar");
      conferir(t, "retomada depois da pausa", await ate(tv, daPausa), 3);
      // Ana passa a ver no próprio celular, que vira a referência: a festa não pode pular.
      const antes = await ponto(tv);
      await ana.evaluate(() => document.getElementById("trocar")!.click());
      await ana.waitForFunction(() => (window as any).__player);
      const r = await ate(tv, ana);
      const pulo = Math.round((await ponto(tv)).zero - antes.zero);
      conferir(t, "quem canta trocou de tela", r, 6);
      console.log(`${Math.abs(pulo) < 150 ? "ok " : "RUIM"} [a TV não pulou na troca] ${pulo} ms`);
      if (Math.abs(pulo) >= 150) falhas.push("pulo");
      conferir(t, "a outra casa continuou junto", await ate(ana, daPausa), 2);
      // Todas as telas fecham e uma volta: a música espera onde parou.
      const onde = (await ponto(tv)).pos;
      await Promise.all([tv.goto("about:blank"), daPausa.close(), ana.close()]);
      await Bun.sleep(5000);
      const volta = await tela(t, "TV", codigo);
      await volta.waitForFunction(() => (window as any).__player?.getPlayerState() === 1);
      const la = (await ponto(volta)).pos;
      console.log(`${Math.abs(la - onde) < 2.5 ? "ok " : "RUIM"} [ninguém assistindo] parou em ${onde.toFixed(1)} s, voltou em ${la.toFixed(1)} s`);
      if (Math.abs(la - onde) >= 2.5) falhas.push("todos saíram");
    });
  },
};
const quais = process.argv[2] ? [process.argv[2]] : Object.keys(cenarios);
await Promise.all(quais.map((q) => cenarios[q]!()));
if (falhas.length) { console.log("Fora da meta:", falhas.join("; ")); process.exitCode = 1; }
