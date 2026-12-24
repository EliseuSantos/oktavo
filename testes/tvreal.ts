// Mede o atraso da voz numa TV de verdade, numa sala só de teste: bun testes/tvreal.ts <comando que abre a URL na TV...>
import { chromium } from "playwright-core";
const base = process.env.BASE ?? "https://oktavo.eliseu.dev", abrir = process.argv.slice(2), tela = "c-tvreal01";
const { codigo, token } = (await (await fetch(`${base}/api/salas`, { method: "POST" })).json()) as any;
await Bun.spawn([...abrir, `${base}/tv?sala=${codigo}&tela=${tela}`], { stdout: "ignore" }).exited;
const b = await chromium.launch({ channel: "chrome", args: ["--mute-audio"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await p.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(), l = a.createOscillator(), lg = a.createGain(), d = a.createMediaStreamDestination(); o.type = "sawtooth"; o.frequency.value = 180; g.gain.value = 0.02; l.frequency.value = 1.5; lg.gain.value = 0.02; l.connect(lg).connect(g.gain); o.connect(g).connect(d); o.start(); l.start(); await a.resume(); return d.stream; }; });
try {
  await Bun.sleep(7000);
  await p.goto(`${base}/s/${codigo}?t=${tela}`);
  await p.fill("#nome", "Teste"); await p.click("#porta .forte");
  await p.click("[data-aba=Musicas]"); await p.fill("#q", "https://youtu.be/aqz-KE-bpKQ"); await p.click("#buscar");
  await Bun.sleep(3000);
  await p.click("[data-aba=Palco]"); await p.click("#comecar");
  await Bun.sleep(Number(process.env.SEGUNDOS ?? 28) * 1000);
  console.log(await p.locator("#situacaoMic").textContent());
} catch (e) { console.log("FALHOU", String(e).slice(0, 400)); }
// Encerra a sala de teste para não deixar rastro.
const ws = new WebSocket(`${base.replace("http", "ws")}/ws`);
await new Promise((ok) => (ws.onopen = ok));
ws.send(JSON.stringify({ t: "tv", codigo, token })); await Bun.sleep(400);
ws.send(JSON.stringify({ t: "encerrarFesta" })); await Bun.sleep(400);
await b.close();
process.exit(0);
