// Voz, dueto e votação no endereço publicado, com som simulado. Rodar: ENDERECO=https://oktavo.eliseu.dev bun testes/publico.ts
import { chromium, type Page } from "playwright-core";
const base = process.env.ENDERECO!;
const chrome = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
const erros: string[] = [];
async function nova(url: string, celular: boolean, semDireta = false) {
  const ctx = await chrome.newContext(celular ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } });
  ctx.setDefaultTimeout(20_000);
  await ctx.addInitScript((semDireta) => {
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => {
      const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(), d = a.createMediaStreamDestination();
      o.type = "sawtooth"; g.gain.value = 0.05; o.connect(g).connect(d); o.start(); await a.resume();
      return d.stream;
    };
    if (semDireta) { const R = RTCPeerConnection; (window as any).RTCPeerConnection = class extends R { constructor(c: any) { super({ ...c, iceServers: [], iceTransportPolicy: "relay" }); } }; }
  }, semDireta);
  const p = await ctx.newPage();
  p.on("console", (m) => { if (m.type() === "error" && m.location().url.startsWith(base)) erros.push(m.text()); });
  p.on("pageerror", (e) => erros.push(e.message));
  await p.goto(base + url);
  return p;
}
const med = (p: Page) => p.evaluate(() => (window as any).oktavo());
const passo = (x: string) => console.log("ok ", x);
try {
  const tv = await nova("/tv", false);
  await tv.click("#abrir");
  await tv.locator("#espera .sigla").filter({ hasText: /^\w{5}$/ }).waitFor();
  const codigo = (await tv.locator("#espera .sigla").textContent())!;
  const { link } = await (await fetch(`${base}/api/qr/${codigo}?t=tv`)).json() as any;
  if (link !== `${base}/s/${codigo}?t=tv`) throw new Error(`QR aponta para ${link}`);
  passo("o QR leva ao endereço público");
  const gente = await Promise.all((["Ana", "Bia", "Caio"] as const).map(async (n, i) => {
    const p = await nova(`/s/${codigo}?t=tv`, true, i === 1); // a Bia não consegue ligação direta
    await p.fill("#nome", n); await p.click("#porta button"); await p.locator("#dentro").waitFor();
    return p;
  }));
  const [ana, bia, caio] = gente as [Page, Page, Page];
  await ana.click("[data-aba=Musicas]"); await ana.fill("#q", "https://youtu.be/YE7VzlLtp-4"); await ana.click("#buscar");
  await tv.locator("#cantor").filter({ hasText: "Ana" }).waitFor();
  await ana.click("[data-aba=Palco]"); await ana.click("#chamarPar");
  await ana.locator("#dParLista").getByRole("button", { name: "Bia" }).click();
  await bia.click("#conviteSim");
  await tv.locator("#cantor").filter({ hasText: "Ana e Bia" }).waitFor();
  await ana.click("#comecar");
  await ana.locator("#situacaoMic").filter({ hasText: "A TV está te ouvindo" }).waitFor();
  await bia.locator("#comecar, #mic").locator("visible=true").first().click();
  await tv.waitForFunction(() => (window as any).oktavo().niveis.filter((n: number) => n > 0.005).length === 2);
  passo("dueto: uma voz direta e outra pelo servidor, juntas na TV");
  await Bun.sleep(4000);
  const niveis = await tv.evaluate(async () => { let v = 0; for (let i = 0; i < 40; i++) { v += (window as any).oktavo().niveis.filter((n: number) => n > 0.005).length; await new Promise((r) => setTimeout(r, 50)); } return v / 80; });
  console.log("   voz presente em", Math.round(niveis * 100), "% das leituras;", await bia.locator("#situacaoMic").textContent(), "|", JSON.stringify(await med(tv)).slice(0, 420));
  await ana.locator("#mic").click(); await bia.locator("#mic").click();
  if (process.env.REINICIAR) {
    const antes = (await med(tv)).pos;
    await Bun.$`ssh -o BatchMode=yes lab-vps docker restart oktavo`.quiet();
    await tv.locator("#caiu").waitFor({ state: "hidden" }); await caio.locator("#caiu").waitFor({ state: "hidden" });
    await caio.locator("#cantor").filter({ hasText: "Ana e Bia" }).waitFor();
    if ((await med(tv)).pos <= antes) throw new Error("a música voltou");
    passo("o container reiniciou no meio da música e a festa continuou");
  }
  await ana.locator("#mic").click();
  await ana.locator("#situacaoMic").filter({ hasText: "A TV está te ouvindo" }).waitFor();
  await caio.click("#acender"); await tv.locator("#luzes i").waitFor({ state: "attached" });
  passo("a luz da plateia acende na TV");
  const marca = (await med(tv)).pos;
  await Promise.all([ana.reload(), caio.reload()]);
  await ana.locator("body.no-palco").waitFor();
  await ana.locator("#situacaoMic").filter({ hasText: "A TV está te ouvindo" }).waitFor();
  await caio.locator("#lanterna").waitFor();
  await tv.reload();
  await tv.waitForFunction((x) => (window as any).oktavo?.()?.pos > x, marca);
  await ana.locator("#situacaoMic").filter({ hasText: "A TV está te ouvindo" }).waitFor();
  passo("recarregar celulares e TV no meio da música: voz, luz e vídeo voltam sozinhos");
  await ana.locator("#pular").click(); await ana.locator("#pular").click();
  passo("pular com confirmação");
  if (erros.length) throw new Error(`erros no console: ${erros.join(" | ")}`);
  passo("sem erros no console, com a política de segurança ligada");
} catch (e) { console.log("FALHOU", String(e).slice(0, 400), erros); process.exitCode = 1; } finally { await chrome.close(); }
