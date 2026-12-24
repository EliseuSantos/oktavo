// Mede a voz de ponta a ponta: pulso no microfone do celular até sair na TV. Rodar: bun run som
import type { BrowserContext, Page } from "playwright-core";
import { ambiente } from "./apoio";

const FOTOS = process.env.FOTOS ?? "/tmp/oktavo-som";
const BUNNY = "YE7VzlLtp-4";

/** Escuta a saída de som da página e anota a hora de cada pulso ouvido. */
const escutar = (ctx: BrowserContext) => ctx.addInitScript(() => {
  const w = window as any;
  w.__ouvi = [];
  const codigo = `registerProcessor("escuta", class extends AudioWorkletProcessor {
    quieto = 0;
    process([e]) {
      const c = e[0]; if (!c) return true;
      for (let i = 0; i < c.length; i++) {
        if (Math.abs(c[i]) > 0.03) { if (this.quieto > sampleRate * 0.15) this.port.postMessage(currentTime + i / sampleRate); this.quieto = 0; }
        else this.quieto++;
      }
      return true;
    }
  })`;
  const url = URL.createObjectURL(new Blob([codigo], { type: "text/javascript" }));
  const vistos = new WeakSet();
  const ligar = AudioNode.prototype.connect as any;
  (AudioNode.prototype as any).connect = function (alvo: any, ...r: any[]) {
    if (alvo instanceof AudioDestinationNode && !vistos.has(this)) {
      vistos.add(this);
      const c = this.context as AudioContext;
      c.audioWorklet.addModule(url).then(() => {
        const n = new AudioWorkletNode(c, "escuta");
        n.port.onmessage = ({ data }) => {
          const s = c.getOutputTimestamp();
          const em = performance.timeOrigin + s.performanceTime! + (data - s.contextTime!) * 1000;
          w.__ouvi.push({ em, pos: w.__player?.getCurrentTime() - (performance.timeOrigin + performance.now() - em) / 1000 - c.outputLatency }); // a música passa pela mesma saída de som
        };
        ligar.call(this, n);
      });
    }
    return ligar.call(this, alvo, ...r);
  };
});

/** Sem caminho direto possível: obriga a voz a passar pelo servidor. */
const semDireta = (ctx: BrowserContext) => ctx.addInitScript(() => {
  const R = window.RTCPeerConnection;
  (window as any).RTCPeerConnection = class extends R { constructor(c: any) { super({ ...c, iceServers: [], iceTransportPolicy: "relay" }); } };
});

const mediana = (v: number[]) => v.toSorted((a, b) => a - b)[Math.floor(v.length / 2)]!;
async function pulsos(cel: Page, telas: Page[], mestre: Page, n = 15) {
  await cel.evaluate(() => { (window as any).__tom.gain.value = 0; });
  await Bun.sleep(700);
  for (const t of telas) await t.evaluate(() => { (window as any).__ouvi.length = 0; });
  const enviados: { em: number; pos: number }[] = [];
  for (let i = 0; i < n; i++) {
    const em = await cel.evaluate(() => (window as any).__pulso());
    const pos = await mestre.evaluate((em) => (window as any).__player.getCurrentTime() + (em - performance.timeOrigin - performance.now()) / 1000, em);
    enviados.push({ em, pos });
    await Bun.sleep(400);
  }
  await Bun.sleep(500);
  await cel.evaluate(() => { (window as any).__tom.gain.value = 0.05; });
  return Promise.all(telas.map(async (t) => {
    const ouvi = await t.evaluate(() => (window as any).__ouvi as { em: number; pos: number }[]);
    const pares = enviados.flatMap((e) => { const o = ouvi.find((x) => x.em > e.em - 5 && x.em < e.em + 390); return o ? [{ atraso: o.em - e.em, erro: (o.pos - e.pos) * 1000 }] : []; });
    return {
      chegaram: `${pares.length}/${n}`, taxa: pares.length / n,
      atraso: Math.round(mediana(pares.map((p) => p.atraso))), pior: Math.round(Math.max(...pares.map((p) => p.atraso))),
      erroMusica: Math.round(mediana(pares.map((p) => p.erro))),
    };
  }));
}
const mostrar = (nome: string, m: any) => console.log(`    ${nome}:`, JSON.stringify(m));

const cenarios: Record<string, () => Promise<void>> = {
  async direta() {
    const t = await ambiente("som-direta", 4394, FOTOS, escutar);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv({ width: 1280, height: 720 });
      const tv2 = await t.tvDeOutraCasa(codigo);
      const ana = await t.pessoa("Ana", codigo);
      await t.pedir(ana, BUNNY);
      await ana.click("#comecar");
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      await ana.waitForFunction(() => (window as any).oktavo().pares.filter((x: string) => x === "connected").length === 2);
      await Bun.sleep(9000); // o vídeo da outra casa se alinha
      const [aqui, la] = await pulsos(ana, [tv, tv2], tv);
      mostrar("mesma sala", aqui); mostrar("outra casa", la);
      t.ok(aqui!.taxa >= 0.95 && aqui!.atraso <= 100, `mesma sala: voz na TV em até 100 ms (${aqui!.atraso} ms)`);
      const cortes = () => tv.evaluate(() => (window as any).oktavo().cortes as number);
      t.ok((await cortes()) === 0, "voz normal não aciona o corte de microfonia");
      await ana.evaluate(() => { const w = window as any; w.__osc.type = "sine"; w.__osc.frequency.value = 2100; w.__tom.gain.value = 0.3; });
      await tv.waitForFunction(() => (window as any).oktavo().cortes > 0);
      await t.texto(ana, "#situacaoMic", /Cortamos um apito/);
      t.ok(true, "um apito contínuo é cortado e o celular explica o que fazer");
      t.ok(la!.taxa >= 0.95 && Math.abs(la!.erroMusica) <= 40, `outra casa: voz e música a até 40 ms (${la!.erroMusica} ms)`);
    });
  },
  async perda() {
    const t = await ambiente("som-perda", 4396, FOTOS, escutar);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.pessoa("Ana", codigo);
      const cdp = await ana.context().newCDPSession(ana);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: -1, uploadThroughput: -1, packetLoss: 8, packetQueueLength: 100 } as any);
      await t.pedir(ana, BUNNY);
      await ana.click("#comecar");
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      await ana.waitForFunction(() => (window as any).oktavo().pares.includes("connected"));
      await Bun.sleep(4000);
      const [aqui] = await pulsos(ana, [tv], tv);
      mostrar("direta, com 8% de perda pedida ao Chrome", { ...aqui, perdaMedida: await tv.evaluate(() => (window as any).oktavo().perda) });
      t.ok(aqui!.taxa >= 0.9 && aqui!.atraso <= 260, `rede com perda: a voz continua (${aqui!.chegaram}, ${aqui!.atraso} ms)`);
    });
  },
  async oscilacao() {
    const t = await ambiente("som-oscila", 4397, FOTOS, async (ctx) => { await escutar(ctx); await semDireta(ctx); });
    const { rede, fechar } = t.redeRuim(4398);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.pessoa("Ana", codigo);
      Object.assign(rede, { base: 40, oscila: 50 });
      await t.pedir(ana, BUNNY);
      await ana.click("#comecar");
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      await Bun.sleep(3000);
      const [oscilando] = await pulsos(ana, [tv], tv);
      mostrar("rede com 40 a 90 ms de atraso", oscilando);
      t.ok(oscilando!.taxa >= 0.9 && oscilando!.atraso <= 300, `rede oscilando: a voz continua (${oscilando!.chegaram}, ${oscilando!.atraso} ms)`);
      rede.paradaAte = Date.now() + 1500; // a rede para por 1,5 s e entrega tudo junto
      await Bun.sleep(2500);
      Object.assign(rede, { base: 5, oscila: 2 });
      await Bun.sleep(4000);
      const [depois] = await pulsos(ana, [tv], tv);
      mostrar("depois de uma parada de 1,5 s", { ...depois, descartes: await tv.evaluate(() => (window as any).oktavo().descartes) });
      t.ok(depois!.taxa >= 0.9 && depois!.atraso <= oscilando!.atraso, `depois da parada o atraso não acumula (${depois!.atraso} ms)`);
    });
    fechar();
  },
  async reserva() {
    const t = await ambiente("som-reserva", 4395, FOTOS, async (ctx) => {
      await escutar(ctx);
      await semDireta(ctx);
    });
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv({ width: 1280, height: 720 });
      const tv2 = await t.tvDeOutraCasa(codigo);
      const ana = await t.pessoa("Ana", codigo);
      await t.pedir(ana, BUNNY);
      await ana.click("#comecar");
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      await Bun.sleep(9000);
      const [aqui, la] = await pulsos(ana, [tv, tv2], tv);
      mostrar("mesma sala, pelo servidor", aqui); mostrar("outra casa, pelo servidor", la);
      t.ok(aqui!.taxa >= 0.95 && aqui!.atraso <= 180, `pelo servidor: voz na TV em até 180 ms (${aqui!.atraso} ms)`);
      t.ok(la!.taxa >= 0.95 && Math.abs(la!.erroMusica) <= 40, `pelo servidor: voz e música a até 40 ms (${la!.erroMusica} ms)`);
    });
  },
};
const quais = process.argv[2] ? [process.argv[2]] : Object.keys(cenarios);
await Promise.all(quais.map((q) => cenarios[q]!()));
