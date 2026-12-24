// Oktavo no Safari do iPhone (simulador): fica entre o Safari e um servidor de teste, põe um tom no lugar
// do microfone e deixa comandar a página daqui.  bun testes/iphone.ts [porta do Oktavo] [porta desta ponte]
// Comando: curl -d 'document.title' 'localhost:4400/__faz?quem=Ana'
const [alvo = 4321, porta = 4400] = Bun.argv.slice(2).map(Number);
const fila = new Map<string, { js: string; ok: (r: string) => void }[]>();
const PAGINA = `<script>(() => {
  const quem = new URLSearchParams(location.search).get("quem") ?? sessionStorage.getItem("__quem") ?? "?";
  sessionStorage.setItem("__quem", quem);
  window.__erros = [];
  addEventListener("error", (e) => __erros.push(e.message + " " + (e.filename ?? "") + ":" + e.lineno));
  addEventListener("unhandledrejection", (e) => __erros.push("promessa: " + e.reason));
  const velho = console.error; console.error = (...a) => { __erros.push(a.join(" ")); velho(...a); };
  window.__pediuMic = 0;
  // &mic=real usa o microfone do Mac, se o macOS deixar o simulador ouvir.
  const mic = new URLSearchParams(location.search).get("mic") ?? sessionStorage.getItem("__mic") ?? "tom";
  sessionStorage.setItem("__mic", mic);
  if (window.MediaDevices && mic !== "real") MediaDevices.prototype.getUserMedia = async () => {
    __pediuMic++;
    const a = window.__a = new AudioContext(), o = a.createOscillator(), g = a.createGain(), d = a.createMediaStreamDestination();
    o.type = "sawtooth"; g.gain.value = 0.05; o.connect(g).connect(d); o.start(); a.resume();
    addEventListener("touchend", () => a.resume());
    return d.stream;
  };
  (async () => { for (;;) {
    try {
      const js = await (await fetch("/__espera?quem=" + quem)).text();
      if (js) {
        let r; try { r = JSON.stringify(await (0, eval)("(async()=>(" + js + "))()")); } catch (e) { r = "ERRO " + e; }
        await fetch("/__resposta?quem=" + quem, { method: "POST", body: String(r) });
      }
    } catch { await new Promise((r) => setTimeout(r, 300)); }
  } })();
})()</script>`;
const correndo = new Map<string, (r: string) => void>();
Bun.serve<{ url: string; outro?: WebSocket; espera: (string | Uint8Array<ArrayBuffer>)[] }>({
  port: porta, idleTimeout: 60,
  async fetch(req, srv) {
    const u = new URL(req.url), quem = u.searchParams.get("quem") ?? "?";
    if (u.pathname === "/__faz") {
      const js = await req.text();
      return new Response(await new Promise<string>((ok) => {
        fila.set(quem, [...(fila.get(quem) ?? []), { js, ok }]);
        setTimeout(() => ok("SEM RESPOSTA"), 15_000);
      }) + "\n");
    }
    if (u.pathname === "/__espera") {
      for (let i = 0; i < 200; i++) {
        if (req.signal.aborted) break; // a página recarregou: o comando é da nova
        const c = fila.get(quem)?.shift();
        if (c) { correndo.set(quem, c.ok); return new Response(c.js); }
        await Bun.sleep(50);
      }
      return new Response("");
    }
    if (u.pathname === "/__resposta") { correndo.get(quem)?.(await req.text()); return new Response(""); }
    // Controle: só o player do YouTube, para separar limite do Safari ou do simulador de erro nosso.
    if (u.pathname === "/__puro") return new Response(`<!doctype html><head>${PAGINA}<meta name=viewport content="width=device-width"></head><div id=v></div><button id=b style="font-size:40px;padding:30px">Tocar</button><script>
      window.onYouTubeIframeAPIReady = () => { window.__est = []; window.__p = new YT.Player("v", { width: "100%", height: 230, videoId: new URLSearchParams(location.search).get("v"), playerVars: { playsinline: 1, controls: 0, origin: location.origin }, events: { onStateChange: (e) => __est.push([Math.round(performance.now()), e.data]), onError: (e) => __est.push("erro " + e.data) } }); };
      b.onclick = () => __p.playVideo();</script><script src="https://www.youtube.com/iframe_api"></script>`, { headers: { "content-type": "text/html" } });
    const destino = `localhost:${alvo}${u.pathname}${u.search}`;
    if (req.headers.get("upgrade")) return srv.upgrade(req, { data: { url: `ws://${destino}`, espera: [] } }) ? undefined : new Response("", { status: 400 });
    const r = await fetch(`http://${destino}`, { method: req.method, body: req.body });
    const h = new Headers(r.headers);
    for (const k of ["content-encoding", "content-length", "content-security-policy"]) h.delete(k);
    if (!h.get("content-type")?.includes("text/html")) return new Response(r.body, { status: r.status, headers: h });
    return new Response((await r.text()).replace("<head>", `<head>${PAGINA}`), { status: r.status, headers: h });
  },
  websocket: {
    open(s) {
      const o = new WebSocket(s.data.url, { headers: { origin: `http://localhost:${alvo}` } } as any);
      o.binaryType = "arraybuffer";
      o.onopen = () => { for (const m of s.data.espera) o.send(m); s.data.outro = o; };
      o.onmessage = (m) => void s.send(m.data as string);
      o.onclose = () => s.close();
    },
    message(s, m) { const d = typeof m === "string" ? m : new Uint8Array(m); s.data.outro ? s.data.outro.send(d) : s.data.espera.push(d); },
    close(s) { s.data.outro?.close(); },
  },
});
console.log(`iPhone: http://localhost:${porta}/s/CODIGO?quem=Ana`);
