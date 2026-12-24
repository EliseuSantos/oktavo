// Grava uma festa de verdade, com quatro câmeras ao mesmo tempo. Rodar: bun video/gravar.ts <pasta>
import { mkdirSync, rmSync } from "node:fs";
import { chromium, type Page } from "playwright-core";
import QRCode from "qrcode";
import { PLAYER } from "../testes/apoio";
const pasta = process.argv[2]!, PORTA = 4410, base = `http://localhost:${PORTA}`, zero = Date.now();
// VARIANTE=blackbird troca a música: título e link reais, clipe próprio sem letra.
const musica = await Bun.file(`video/${process.env.VARIANTE ?? "musica"}.json`).json() as typeof import("./musica.json") & { link?: string; fita?: number[] };
rmSync(`${pasta}/quadros`, { recursive: true, force: true }); rmSync(`${pasta}/dados`, { recursive: true, force: true });
const servidor = Bun.spawn([process.execPath, "--preload", "./video/titulos.ts", "src/server.ts"], { env: { ...process.env, PORT: String(PORTA), DADOS: `${pasta}/dados` }, stdout: "ignore", stderr: "inherit" });
const limite = setTimeout(() => { console.error("passou do tempo"); servidor.kill(); process.exit(1); }, 100_000);
for (let i = 0; i < 80 && !(await fetch(base).then((r) => r.ok, () => false)); i++) await Bun.sleep(50);
const clipe = `window.__musica = ${JSON.stringify(musica)};\n${await Bun.file("video/clipe.js").text()}`;
const qr = { link: "https://oktavo.eliseu.dev/", svg: await QRCode.toString("https://oktavo.eliseu.dev/", { type: "svg", margin: 2, color: { dark: "#1f0710", light: "#ffe9e1" } }) };
const erros: string[] = [], abertos: { close(): Promise<void> }[] = [], cameras: Record<string, { t: number; n: number }[]> = {}, escritas: Promise<unknown>[] = [];
const args = ["--autoplay-policy=no-user-gesture-required", "--force-color-profile=srgb"];

async function abrir(nome: string, celular: boolean, camera = true, chrome?: Awaited<ReturnType<typeof chromium.launch>>) {
  const b = chrome ?? await chromium.launch({ channel: "chrome", args }); if (!chrome) abertos.push(b);
  // Celular: 390×800 desenhados em dobro, para o texto sair nítido no vídeo.
  const ctx = await b.newContext({ viewport: celular ? { width: 780, height: 1600 } : { width: 1920, height: 1080 }, isMobile: celular, hasTouch: celular, bypassCSP: true, locale: "pt-BR" });
  ctx.setDefaultTimeout(10_000);
  await ctx.route("https://www.youtube.com/iframe_api", (r) => r.fulfill({ contentType: "text/javascript", body: `${PLAYER}\n${clipe}` }));
  await ctx.route("**/api/qr/**", (r) => r.fulfill({ json: qr }));
  await ctx.route("https://i.ytimg.com/**", (r) => r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"><path fill="#3f4a7d" d="M0 0h16v9H0z"/><circle cx="11" cy="4.500" r="1.500" fill="#ffe0b0"/><path fill="#0d1a38" d="M0 6h16v3H0z"/></svg>` }));
  if (celular) await ctx.addInitScript(() => { new MutationObserver((_, o) => { const m = document.querySelector<HTMLMetaElement>('meta[name="viewport"]'); if (m) { o.disconnect(); m.content = "width=390, initial-scale=2, minimum-scale=2, maximum-scale=2"; } }).observe(document, { childList: true, subtree: true }); });
  await ctx.addInitScript(({ linhas, bpm, nome, fita }) => {
    (window as any).__dur = 28.8;
    navigator.mediaDevices && (navigator.mediaDevices.getUserMedia = async () => {
      const a = new AudioContext(), g = a.createGain(), d = a.createMediaStreamDestination();
      const os = [1, 1.5].map((k) => { const o = a.createOscillator(); o.type = "sawtooth"; o.frequency.value = 160 * k; o.connect(g); o.start(); return o; });
      g.gain.value = .006; g.connect(d); await a.resume();
      // A voz simulada segue as sílabas de quem canta cada verso.
      (window as any).__cantar = (inicio: number) => { const t0 = a.currentTime + (inicio - Date.now()) / 1000, B = 60 / bpm;
        if (fita) return fita.forEach((v, i) => { const t = t0 + i * .05 + (nome === "caio" ? .12 : 0); if (t > a.currentTime) g.gain.setTargetAtTime(.006 + v * (nome === "caio" ? .055 : .08), t, .03); });
        for (const l of linhas) if (l.quem === "dois" || l.quem === nome) for (const s of l.silabas as [string, number, number, number][]) {
          const t = t0 + l.em + s[1] * B; if (t < a.currentTime) continue;
          const f = 220 * 2 ** ((s[3] - 69) / 12); os[0]!.frequency.setValueAtTime(f, t); os[1]!.frequency.setValueAtTime(f * 1.5, t);
          g.gain.setTargetAtTime(.03 + .05 * ((s[3] * 7 % 5) / 5), t, .03); g.gain.setTargetAtTime(.006, t + s[2] * B * .85, .07);
        } };
      return d.stream;
    });
    // Mostra onde a pessoa toca.
    addEventListener("pointerdown", (ev) => { if (!ev.isTrusted) return; const n = document.createElement("i"); n.style.cssText = `position:fixed;z-index:999;left:${ev.clientX - 26}px;top:${ev.clientY - 26}px;width:52px;height:52px;border-radius:50%;background:#fff9;box-shadow:0 0 0 2px #2a051066;pointer-events:none`; (document.querySelector("dialog[open]") ?? document.body).append(n); n.animate([{ transform: "scale(.5)", opacity: 0 }, { transform: "scale(1)", opacity: 1, offset: .25 }, { transform: "scale(1.5)", opacity: 0 }], 620).onfinish = () => n.remove(); }, true);
  }, { linhas: musica.linhas as any[], bpm: musica.bpm, nome, fita: musica.fita });
  const p = await ctx.newPage(); p.on("pageerror", (e) => erros.push(`${nome}: ${e.message}`));
  if (camera) {
    mkdirSync(`${pasta}/quadros/${nome}`, { recursive: true }); const lista: { t: number; n: number }[] = cameras[nome] = [], c = await ctx.newCDPSession(p);
    c.on("Page.screencastFrame", (q) => { c.send("Page.screencastFrameAck", { sessionId: q.sessionId }).catch(() => {}); lista.push({ t: q.metadata.timestamp! * 1000 - zero, n: lista.length }); escritas.push(Bun.write(`${pasta}/quadros/${nome}/${lista.length - 1}.jpg`, Buffer.from(q.data, "base64"))); });
    (p as any).filmar = () => c.send("Page.startScreencast", { format: "jpeg", quality: 93, everyNthFrame: 1 });
  }
  return p;
}
const marcas: Record<string, number> = {}, marca = (n: string) => { marcas[n] = Date.now() - zero; console.log(n, marcas[n]); };
/** Espera até tantos segundos depois de uma marca. */
const ate = (m: string, s: number) => Bun.sleep(Math.max(0, marcas[m]! + s * 1000 - (Date.now() - zero)));
const entrar = async (p: Page, nome: string, selo: number, codigo: string, longe = false) => {
  await p.goto(`${base}/s/${codigo}${longe ? "" : "?t=tv"}`); await p.fill("#nome", nome); await p.locator("#emblemas button").nth(selo).click(); await p.click("#porta button.forte"); await p.locator("#dentro").waitFor();
};
try {
  const plateia = await chromium.launch({ channel: "chrome", args }); abertos.push(plateia);
  const [tv, rita, lia, caio, davi, nina] = await Promise.all([abrir("tv", false), abrir("rita", true), abrir("lia", true), abrir("caio", true), abrir("davi", true, false, plateia), abrir("nina", true, false, plateia)]);
  await tv!.goto(`${base}/tv`); await tv!.click("#abrir"); await tv!.locator("#espera").waitFor();
  const codigo = (await tv!.locator("#espera .sigla").textContent())!;
  await rita!.goto(`${base}/s/${codigo}?t=tv`); await rita!.locator("#porta").waitFor();
  await Promise.all([lia, caio, davi, nina].map((p, i) => p!.goto(`${base}/s/${codigo}${i === 1 ? "" : "?t=tv"}`)));
  await Bun.sleep(1200); await Promise.all([tv, rita, lia, caio].map((p) => (p as any).filmar())); await Bun.sleep(900);
  marca("entra");
  await ate("entra", .35); await rita!.click("#nome"); await rita!.locator("#nome").pressSequentially("Rita", { delay: 110 });
  await ate("entra", 1.35); await rita!.locator("#emblemas button").nth(2).click();
  await ate("entra", 2.1); await rita!.click("#porta button.forte");
  for (const [s, p, n, i] of [[2.4, davi, "Davi", 5], [2.8, caio, "Caio", 0], [3.2, lia, "Lia", 7], [3.6, nina, "Nina", 9]] as const) { await ate("entra", s); await entrar(p!, n, i, codigo, n === "Caio"); }
  await ate("entra", 6);
  // Enquanto Davi canta, Rita pede a próxima e chama Caio para o dueto.
  await davi!.click("[data-aba=Musicas]"); await davi!.fill("#q", "https://youtu.be/outraoktavo"); await davi!.click("#buscar"); await davi!.click("[data-aba=Palco]"); await davi!.click("#semMic");
  await tv!.waitForFunction(() => document.body.dataset.fase === "cantando"); await rita!.click("[data-aba=Musicas]"); await Bun.sleep(1800);
  marca("pede");
  await ate("pede", .35); await rita!.click("#q"); await rita!.fill("#q", musica.link ?? "https://youtu.be/festaoktavo");
  await ate("pede", .95); await rita!.click("#buscar");
  await ate("pede", 1.6); await rita!.click("[data-aba=Fila]");
  await ate("pede", 2.2); await rita!.click("#fila >> text=Chamar para dueto");
  await ate("pede", 2.85); await rita!.click("#dParLista >> text=Caio");
  await ate("pede", 3.6); await caio!.click("#conviteSim");
  await ate("pede", 5.6);
  // Fora de cena: a música do Davi acaba e recebe nota.
  await tv!.evaluate(() => { const y = (window as any).__player; y.seekTo(y.getDuration() - .5); });
  await tv!.waitForFunction(() => document.body.dataset.fase === "votacao"); await Promise.all([rita, lia, caio, nina].map((p) => p!.click("[data-aba=Palco]")));
  await Promise.all([rita, lia, nina, caio].map((p, i) => p!.click(`#notas button:nth-child(${i ? 4 : 5})`)));
  await tv!.waitForFunction(() => !document.getElementById("chamada")!.hidden, null, { polling: 30 });
  marca("chama");
  await ate("chama", 4.9); await rita!.click("#comecar");
  const inicio = await tv!.waitForFunction(() => { const y = (window as any).__player; return document.body.dataset.fase === "cantando" && y.getPlayerState() === 1 && y.getCurrentTime() < 3 && Date.now() - y.getCurrentTime() * 1000; }, null, { polling: 16 }).then((h) => h.jsonValue() as Promise<number>);
  marcas.musica = inicio - zero; console.log("musica", marcas.musica);
  caio!.click("#mic").catch((e) => erros.push(`mic do Caio: ${e}`));
  for (const p of [rita, caio]) p!.waitForFunction(() => (window as any).__cantar).then(() => p!.evaluate((i) => (window as any).__cantar(i), inicio)).catch((e) => erros.push(String(e)));
  const toca = async (s: number, p: Page, sel: string) => { await ate("musica", s); await p.click(sel, { timeout: 3000 }).catch((e) => erros.push(`${s} ${sel}: ${String(e).slice(0, 160)}`)); };
  const r = (n: number) => `#reacoes button:nth-child(${n})`;
  await Promise.all([
    (async () => { for (const [s, x] of [[10.6, 1], [14.9, 1], [15.5, 1], [16.1, 2], [16.8, 1], [17.2, 3]] as const) await toca(s, lia!, r(x)); await toca(17.9, lia!, "#acender"); })(),
    (async () => { for (const [s, x] of [[9.9, 2], [15.2, 3], [16.4, 1], [22.4, 2]] as const) await toca(s, davi!, r(x)); await toca(24.2, davi!, "#acender"); })(),
    (async () => { for (const [s, x] of [[11.5, 1], [15.8, 2], [17.8, 1], [21.6, 3], [23.2, 1]] as const) await toca(s, nina!, r(x)); await toca(24.8, nina!, "#acender"); })(),
    (async () => { await ate("musica", 26); console.log(await tv!.evaluate(() => JSON.stringify((window as any).oktavo())).then((x) => x.slice(0, 420))); await tv!.screenshot({ path: `${pasta}/tv26.png` }); })(),
  ]);
  await tv!.waitForFunction(() => document.body.dataset.fase === "votacao", null, { polling: 30 }); marca("vota");
  await ate("vota", 1.5); await lia!.click("#notas button:nth-child(5)");
  await ate("vota", 2.4); await davi!.click("#notas button:nth-child(5)");
  await ate("vota", 3.3); await nina!.click("#notas button:nth-child(5)");
  await tv!.waitForFunction(() => !document.getElementById("revela")!.hidden, null, { polling: 30 }); marca("revela");
  await ate("revela", 7);
} catch (e) { console.error("FALHOU", e); for (const b of abertos as any[]) for (const c of b.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${pasta}/falha-${Math.random().toString(36).slice(2, 6)}.png` }).catch(() => {}); process.exitCode = 1; }
finally {
  await Promise.all(abertos.map((b) => b.close())); await Promise.all(escritas); servidor.kill(); clearTimeout(limite);
  await Bun.write(`${pasta}/tomada.json`, JSON.stringify({ semLetra: Boolean(musica.link), marcas, cameras: Object.fromEntries(Object.entries(cameras).map(([k, v]) => [k, v.map((x) => Math.round(x.t * 10) / 10)])) }));
  console.log("quadros", Object.entries(cameras).map(([k, v]) => `${k} ${v.length}`).join(", "), "| erros:", erros);
}
