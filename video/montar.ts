// Monta o vídeo quadro a quadro. bun video/montar.ts <pasta> [saida.mp4] | bun video/montar.ts <pasta> --provas 1,5,12
import { chromium } from "playwright-core";
const [pasta, saida, lista] = process.argv.slice(2) as [string, string, string?], FPS = 60, DURA = 65.4;
const srv = Bun.serve({ port: 0, async fetch(r) {
  const c = new URL(r.url).pathname, f = c === "/" ? "video/montar.html" : c === "/tomada.json" || c.startsWith("/quadros/") ? pasta + c : `public${c}`;
  const a = Bun.file(f); return await a.exists() ? new Response(a) : new Response("", { status: 404 });
} });
const provas = saida === "--provas" ? lista!.split(",").map(Number) : null, N = provas ? 1 : 8, total = Math.round(FPS * DURA);
const partes = await Promise.all(Array.from({ length: N }, async (_, i) => {
  const b = await chromium.launch({ channel: "chrome", args: ["--force-color-profile=srgb"] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  p.on("pageerror", (e) => console.error("erro:", e.message)); await p.goto(`http://localhost:${srv.port}/`); await p.waitForFunction("window.pronto");
  const c = await p.context().newCDPSession(p), tirar = async (T: number) => { await p.evaluate((t) => (window as any).quadro(t), T); return Buffer.from((await c.send("Page.captureScreenshot", { format: "jpeg", quality: 96 })).data, "base64"); };
  if (provas) { for (const T of provas) await Bun.write(`${pasta}/prova-${T}.jpg`, await tirar(T)); await b.close(); return ""; }
  const de = Math.floor(total * i / N), ate = Math.floor(total * (i + 1) / N), arq = `${pasta}/parte${i}.mp4`;
  const ff = Bun.spawn(["ffmpeg", "-v", "error", "-y", "-f", "mjpeg", "-framerate", String(FPS), "-i", "-", "-vf", "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-threads", "2", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", arq], { stdin: "pipe", stderr: "inherit" });
  for (let n = de; n < ate; n++) { ff.stdin.write(await tirar(n / FPS)); await ff.stdin.flush(); }
  await ff.stdin.end(); await ff.exited; await b.close(); return arq;
}));
srv.stop(true);
if (!provas) {
  await Bun.write(`${pasta}/partes.txt`, partes.map((x) => `file '${x}'`).join("\n"));
  await Bun.spawn(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", `${pasta}/partes.txt`, "-i", process.env.TRILHA ?? `${pasta}/trilha.wav`, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-t", String(DURA), "-movflags", "+faststart", saida], { stderr: "inherit" }).exited;
  console.log("pronto", saida, `${(Bun.file(saida).size / 1e6).toFixed(1)} MB`);
}
