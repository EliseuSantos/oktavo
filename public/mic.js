import { sessaoDeSom } from "./comum.js";

// Microfone de quem canta: uma conexão direta de voz para cada tela da festa.
// Enquanto (ou se) a direta não fecha, a voz segue pelo servidor.
export function criarMic({ enviar, enviarSom, agora, aoMudar }) {
  let fluxo = null, ice = [], ouvintes = [], serie = 0, trava, ctx = null, nivel = 0, reserva = "", noAr = false, retorno = null, cortadoEm = 0, abertoEm = 0;
  const pares = new Map();
  let noCaptura = null, numero = 0;
  /** Canais diretos com a TV da mesma sala, por onde a voz vai crua. */
  const canais = () => [...pares.values()].map((p) => p.canal).filter((c) => c?.readyState === "open");
  const avisarCaptura = () => noCaptura?.port.postMessage({ direto: canais().length > 0 });

  const semDireta = () => ouvintes.map((o) => o.cid).filter((cid) => pares.get(cid)?.pc.connectionState !== "connected");

  function atualizarReserva() {
    const para = noAr ? semDireta() : [];
    if (reserva === para.join()) return;
    reserva = para.join();
    enviar({ t: "reserva", para });
    aoMudar();
  }

  async function diagnosticar(pc) {
    const tipos = { local: new Set(), remote: new Set() };
    for (const s of (await pc.getStats()).values()) {
      if (s.type === "local-candidate") tipos.local.add(s.candidateType);
      if (s.type === "remote-candidate") tipos.remote.add(s.candidateType);
    }
    enviar({ t: "diag", info: { direta: pc.connectionState, meus: [...tipos.local], dela: [...tipos.remote], pico: nivel } });
  }

  async function capturar(contexto, stream) {
    await contexto.audioWorklet.addModule(new URL("./captura.js", import.meta.url));
    if (stream !== fluxo) return;
    const no = new AudioWorkletNode(contexto, "captura");
    no.port.onmessage = ({ data }) => {
      if (stream !== fluxo) return;
      if (data.cru) {
        const p = new Uint8Array(8 + data.cru.byteLength), v = new DataView(p.buffer);
        v.setUint32(0, numero++); v.setUint32(4, data.taxa);
        p.set(new Uint8Array(data.cru.buffer), 8);
        for (const c of canais()) if (c.bufferedAmount < 6000) c.send(p); // rede engasgada: melhor perder que atrasar
        return;
      }
      nivel = Math.max(data.pico, nivel * 0.8);
      if (!reserva) return;
      const pacote = new Uint8Array(8 + data.som.length);
      new DataView(pacote.buffer).setFloat64(0, agora());
      pacote.set(data.som, 8);
      enviarSom(pacote);
    };
    noCaptura = no;
    avisarCaptura();
    contexto.createMediaStreamSource(stream).connect(no).connect(contexto.destination); // a saída é silêncio
    contexto.resume();
  }

  function fechar(cid) {
    pares.get(cid)?.pc.close();
    pares.delete(cid);
  }

  async function abrirPara(cid) {
    fechar(cid);
    const pc = new RTCPeerConnection({ iceServers: ice });
    const par = { pc, n: ++serie, pendentes: [], pronta: false };
    pares.set(cid, par);
    if (ouvintes.find((o) => o.cid === cid)?.minha) {
      par.canal = pc.createDataChannel("voz", { ordered: false, maxRetransmits: 0 });
      par.canal.onopen = par.canal.onclose = avisarCaptura;
    }
    const mandar = (d) => enviar({ t: "sinal", para: cid, dados: { ...d, n: par.n, ida: true } }); // ida: do microfone para a tela
    pc.onicecandidate = ({ candidate }) => candidate && mandar({ candidato: candidate });
    pc.onconnectionstatechange = () => {
      atualizarReserva();
      if (["connected", "failed"].includes(pc.connectionState)) diagnosticar(pc).catch(() => {});
      if (pc.connectionState === "failed" && pares.get(cid) === par) {
        setTimeout(() => fluxo && pares.get(cid) === par && abrirPara(cid), 10_000);
      }
    };
    for (const faixa of fluxo.getTracks()) {
      const envio = pc.addTrack(faixa, fluxo), p = envio.getParameters();
      for (const e of p.encodings ?? []) { e.priority = "high"; e.networkPriority = "high"; }
      if (p.encodings?.length) envio.setParameters(p).catch(() => {});
    }
    await pc.setLocalDescription();
    if (pares.get(cid) === par) mandar({ oferta: pc.localDescription, captura: captura(), perto: ouvintes.find((o) => o.cid === cid)?.minha });
  }

  /** Microfone + codificação, em ms: a parte do atraso que a TV não consegue medir. */
  const captura = () => Math.round((fluxo?.getAudioTracks()[0]?.getSettings().latency ?? 0.02) * 1000) + 25;

  function conciliar() {
    if (!noAr) return;
    const cids = ouvintes.map((o) => o.cid);
    for (const cid of pares.keys()) if (!cids.includes(cid)) fechar(cid);
    for (const cid of cids) if (!pares.has(cid)) abrirPara(cid).catch((e) => console.warn("microfone:", e));
    atualizarReserva();
  }

  function desligar() {
    if (!fluxo) return;
    fluxo.getTracks().forEach((f) => f.stop());
    fluxo = null;
    ouvintes = [];
    for (const cid of [...pares.keys()]) fechar(cid);
    ctx?.close().catch(() => {});
    ctx = null;
    noCaptura = null;
    nivel = 0;
    reserva = "";
    trava?.release().catch(() => {});
    trava = null;
    if (noAr) enviar({ t: "mic", ligado: false });
    noAr = false;
    retorno = null;
    sessaoDeSom("playback");
    aoMudar();
  }

  function publicar() {
    if (!fluxo || noAr) return;
    noAr = true;
    enviar({ t: "mic", ligado: true });
    aoMudar();
  }

  const medindo = () => ctx?.state === "running";
  // Voltou de outro app ou de uma ligação: o microfone continua de onde estava.
  document.addEventListener("visibilitychange", () => !document.hidden && api.acordar());

  const api = {
    noAr: () => noAr,
    // "interrupted" é como o iPhone deixa o som depois de uma ligação ou de trocar de app.
    acordar() { if (ctx && !["running", "closed"].includes(ctx.state)) ctx.resume().catch(() => {}); },
    publicar,
    ouvindo(m) {
      if (!m.minha && ouvintes.some((o) => o.minha)) return; // vale a tela que está na frente da pessoa
      if (retorno && m.cortes > retorno.cortes) cortadoEm = Date.now(); retorno = { ...m, em: Date.now(), ouviuEm: m.nivel > 0.004 ? Date.now() : (retorno?.ouviuEm ?? 0) };
    },
    ligado: () => Boolean(fluxo),
    // Com a medição parada neste aparelho, vale o que a TV está ouvindo.
    nivel: () => (medindo() ? nivel : retorno && Date.now() - retorno.em < 1000 ? retorno.nivel : 0),
    /** Aberto, mas sem captar nada: outro app pode estar usando o microfone. */
    surdo: () => medindo() && nivel < 0.002,
    situacao() {
      if (!fluxo) return "";
      if (!medindo() && Date.now() - abertoEm > 1000 && (!noAr || reserva || !retorno || Date.now() - retorno.ouviuEm > 3000)) return "Toque na tela para ligar sua voz.";
      if (!noAr) return "Microfone pronto. Ninguém ouve até a sua vez.";
      if (!ouvintes.length) return "Nenhuma tela recebendo sua voz.";
      if (!retorno || Date.now() - retorno.em > 2000) return "Ligando sua voz à TV…";
      if (!retorno.tocando) return "A TV recebe sua voz, mas está com o som travado. Toque na tela dela.";
      if (Date.now() - retorno.ouviuEm > 3000) return "Ligado à TV. Fale perto do celular.";
      if (Date.now() - (cortadoEm || 0) < 6000) return "A TV está te ouvindo. Cortamos um apito: afaste o celular da TV.";
      if (retorno.perda > 5 || retorno.atraso > 300) return "A TV está te ouvindo, mas a internet está oscilando.";
      if (reserva) return "A TV está te ouvindo. No mesmo Wi-Fi dela o atraso é menor.";
      return retorno.atraso && retorno.atraso < 120 ? "A TV está te ouvindo. Ligação ótima." : "A TV está te ouvindo. Ligação boa.";
    },
    async ligar({ tocaAqui }) {
      sessaoDeSom("play-and-record");
      const contexto = new AudioContext(); // criado ainda dentro do toque, como o iPhone exige
      contexto.resume();
      // Com a música saindo deste aparelho, o cancelamento de eco evita que ela volte pelo microfone.
      const novo = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: tocaAqui, noiseSuppression: false, autoGainControl: true, channelCount: 1, latency: { ideal: 0 } },
      }).catch((erro) => { contexto.close(); sessaoDeSom("playback"); throw erro; });
      fluxo = novo;
      for (const f of novo.getAudioTracks()) f.contentHint = "music"; // canto, não conversa: sem cortes de fala
      ctx = contexto;
      abertoEm = Date.now();
      capturar(contexto, novo).catch((erro) => enviar({ t: "diag", info: { captura: String(erro) } }));
      novo.getAudioTracks()[0].onended = desligar;
      navigator.wakeLock?.request("screen").then((t) => (fluxo ? (trava = t) : t.release()), () => {});
      aoMudar();
    },
    desligar,
    /** Depois de uma queda, a conexão é outra: refaz tudo. */
    reconectou(novoIce) {
      ice = novoIce;
      reserva = "";
      for (const cid of [...pares.keys()]) fechar(cid);
      if (noAr) enviar({ t: "mic", ligado: true });
    },
    ouvintes(lista) { ouvintes = lista; conciliar(); },
    async sinal({ de, dados }) {
      if (dados.ida) return; // é a voz da outra pessoa do dueto chegando a este aparelho
      const par = pares.get(de);
      if (!par || dados.n !== par.n) return; // resposta de uma tentativa antiga
      if (dados.resposta) {
        // Mais qualidade que o padrão de chamada, que é pensado para fala.
        const sdp = dados.resposta.sdp.replace(/(a=fmtp:\d+ [^\r\n]*minptime=10[^\r\n]*)/, "$1;maxaveragebitrate=96000;cbr=0\r\na=ptime:10");
        await par.pc.setRemoteDescription({ type: "answer", sdp });
        par.pronta = true;
        for (const c of par.pendentes) await par.pc.addIceCandidate(c).catch(() => {});
      } else if (dados.candidato) {
        if (par.pronta) await par.pc.addIceCandidate(dados.candidato).catch(() => {});
        else par.pendentes.push(dados.candidato);
      }
    },
    estados: () => [...pares.values()].map((p) => p.pc.connectionState),
  };
  return api;
}
