// Uma tela da festa: toca o vídeo, acompanha a tela mestre e recebe a voz de quem canta.
import { el, isTv } from "./comum.js";

/** Um assobio de microfonia é um tom só, parado e muito acima do resto; a voz tem harmônicos e se move. */
export function criarDetector() {
  let ultimo = -1, vezes = 0;
  return (espectro) => {
    let pico = 6;
    for (let i = 6; i < espectro.length; i++) if (espectro[i] > espectro[pico]) pico = i;
    let segundo = -200;
    for (let i = 6; i < espectro.length; i++) if (Math.abs(i - pico) > 4) segundo = Math.max(segundo, espectro[i]);
    vezes = espectro[pico] > -45 && espectro[pico] - segundo > 18 && Math.abs(pico - ultimo) <= 1 ? vezes + 1 : 0;
    ultimo = pico;
    if (vezes < 8) return -1;
    vezes = 0;
    return pico;
  };
}

/** Sample count, then p50, p95, p99 and max. */
const quantiles = (list) => { list.sort((a, b) => a - b); return [list.length, ...[0.5, 0.95, 0.99, 1].map((q) => Math.round(list[Math.min(list.length - 1, Math.floor(q * list.length))] ?? 0))]; };

/** Pede ao celular pacotes de 10 ms em vez de 20: na mesma sala, cada milissegundo conta. */
const pacotesCurtos = (sdp) => sdp.replace(/a=(max)?ptime:\d+\r\n/g, "").replace(/(m=audio [\s\S]*?)(?=\r\nm=|\r\n$)/, "$1\r\na=ptime:10");

/** Trata a voz que chega: volume automático, porta, limitador e corte de microfonia. */
function criarReforco(ctx) { // o contexto já carregou /voz.js
  const entrada = ctx.createGain(), no = new AudioWorkletNode(ctx, "voz", { outputChannelCount: [1], channelCount: 1, channelCountMode: "explicit" });
  const filtros = Array.from({ length: 3 }, () => Object.assign(ctx.createBiquadFilter(), { type: "peaking" }));
  filtros.forEach((f) => { f.gain.value = 0; f.Q.value = 12; });
  const ultimo = filtros.reduce((a, f) => a.connect(f), entrada);
  ultimo.connect(no).connect(ctx.destination);
  const olho = ctx.createAnalyser();
  olho.fftSize = 2048;
  olho.smoothingTimeConstant = 0;
  ultimo.connect(olho);
  const espectro = new Float32Array(olho.frequencyBinCount), detectar = criarDetector();
  let nivel = 0, ganho = 1, vez = 0, teto = 12, cortes = 0;
  no.port.onmessage = ({ data }) => { nivel = Math.max(data.nivel, nivel * 0.7); ganho = data.ganho; };
  const relogio = setInterval(() => {
    if (nivel < 0.003) return;
    olho.getFloatFrequencyData(espectro);
    const i = detectar(espectro);
    if (i >= 0) {
      const f = filtros[vez++ % filtros.length], t = ctx.currentTime;
      f.frequency.value = (i * ctx.sampleRate) / olho.fftSize;
      f.gain.cancelScheduledValues(t);
      f.gain.setTargetAtTime(-30, t, 0.02);
      f.gain.setTargetAtTime(0, t + 20, 2); // devolve a frequência depois de um tempo
      teto = Math.max(2, teto * 0.6);
      cortes++;
    } else if (teto < 12) teto = Math.min(12, teto + 0.01);
    else return;
    no.port.postMessage({ teto });
  }, 60);
  return { entrada, volume: (v) => no.port.postMessage({ volume: v / 50 }), nivel: () => nivel, ganho: () => ganho, cortes: () => cortes, parar() { clearInterval(relogio); no.disconnect(); entrada.disconnect(); } };
}

/** Toca os pacotes que vêm pelo servidor, com uma folga curta contra soluços da rede. */
function criarReserva(ctx, agora) {
  const reforco = criarReforco(ctx);
  const MINIMA = 0.03;
  let proximo = 0, folga = MINIMA, atraso = 0, ultimo = 0, falhou = 0, mandouEm = 0, descartes = 0;
  const tabela = Float32Array.from({ length: 256 }, (_, i) => {
    const b = ~i & 0xff, v = ((((b & 0x0f) << 3) + 132) << ((b >> 4) & 7)) - 132;
    return (b & 0x80 ? -v : v) / 32768;
  });
  return {
    ctx,
    reforco,
    tocar(dados) {
      if (ctx.state !== "running") { ctx.resume(); return false; }
      const em = new DataView(dados).getFloat64(12);
      const som = new Uint8Array(dados, 20);
      const t = ctx.currentTime;
      if (proximo < t) {
        if (Date.now() - ultimo < 500) { folga = Math.min(0.25, folga + 0.015); falhou = Date.now(); }
        proximo = t + folga;
      }
      // Rede estável: devolve a folga aos poucos.
      if (Date.now() - falhou > 4000 && folga > MINIMA) { folga = Math.max(MINIMA, folga - 0.005); falhou = Date.now() - 3000; }
      // Acumulou depois de um engasgo: corta primeiro o silêncio e, se passar muito, qualquer trecho.
      const sobra = proximo - t - folga;
      if (sobra > 0.12 || (sobra > 0.025 && som.every((b) => Math.abs(tabela[b]) < 0.004))) { descartes++; ultimo = Date.now(); return true; }
      const buffer = ctx.createBuffer(1, som.length, 24000);
      const canal = buffer.getChannelData(0);
      for (let i = 0; i < som.length; i++) canal[i] = tabela[som[i]];
      const fonte = ctx.createBufferSource();
      fonte.buffer = buffer;
      fonte.connect(reforco.entrada);
      fonte.start(proximo);
      const este = Math.max(0, agora() - em + (proximo - t) * 1000 + som.length / 24);
      atraso = atraso ? atraso * 0.95 + este * 0.05 : este;
      proximo += buffer.duration;
      ultimo = Date.now();
      return true;
    },
    descartes: () => descartes,
    ativa: () => Date.now() - ultimo < 1000,
    atraso: () => atraso,
  };
}

function carregarPlayer() {
  return new Promise((ok, erro) => {
    if (window.YT?.Player) return ok();
    window.onYouTubeIframeAPIReady = ok;
    document.head.append(el("script", { src: "https://www.youtube.com/iframe_api", onerror: () => erro(new Error("player")) }));
  });
}

export async function criarPalco(caixa, { enviar, agora, certo, aoTravar: avisar, aoEsperar }) {
  // Os contextos nascem antes de qualquer espera, para valer o toque da pessoa.
  const ctxDireta = new AudioContext({ latencyHint: 0 }), ctxReserva = new AudioContext({ sampleRate: 24000, latencyHint: 0 });
  ctxDireta.resume();
  ctxReserva.resume();
  await Promise.all([ctxDireta.audioWorklet.addModule(new URL("./voz.js", import.meta.url)), ctxReserva.audioWorklet.addModule(new URL("./voz.js", import.meta.url)), carregarPlayer()]);
  const alvo = caixa.appendChild(el("div"));
  let e, ice = [], player, pronto = false, tocando = null, ref = null;
  const vozes = new Map(); // uma por microfone aberto; duas no dueto
  let livreEm = 0, paradoDesde = Date.now(), insistiuEm = 0;
  let carregada = null, erroAoPreparar = false; // vídeo já pedido ao player, talvez ainda na contagem
  // Sem um toque recente, alguns navegadores bloqueiam o som. A tela segue muda e pede o toque.
  const semSom = () => ctxDireta.state !== "running";
  let mudo = false;
  const aoTravar = (sim) => avisar(sim || mudo || semSom());
  setTimeout(() => ctxDireta.state !== "closed" && semSom() && avisar(true), 600);
  let relatou = "";
  let assumiu = true, mestreDesde = 0, eraMestre = false; // a referência nova primeiro alcança a festa
  let moveuEm = Date.now(), ultimaPos = -1; // o vídeo anda mesmo? Em anúncio o player diz que toca, mas não anda
  let esperando = null, calado = false, caladoDesde = 0, saltos = 0, pedido = null, ultimaDif = null;
  const demora = { carga: 1, salto: 0.4 }; // segundos que este aparelho leva, aprendidos no uso
  let ajuste = Number(localStorage.getItem("oktavo.ajuste")) || 0;
  let amostras = [];

  player = new YT.Player(alvo, {
    width: "100%", height: "100%",
    playerVars: { playsinline: 1, rel: 0, controls: 0, disablekb: 1, origin: location.origin },
    events: {
      onReady: () => { pronto = true; tocar(); },
      onStateChange: ({ data }) => {
        if (data === YT.PlayerState.PLAYING) {
          aoTravar(false);
          if (tocando && !e.pausado) relatar("tocou", data);
          if (pedido) {
            demora[pedido.tipo] = Math.min(5, (demora[pedido.tipo] + (Date.now() - pedido.em) / 1000) / 2);
            pedido = null;
          }
          // Preparando na contagem, ou alguém entrou durante a pausa: fica pronto, mas parado.
          if (!tocando) { player.pauseVideo(); player.seekTo(0, true); } else if (e.pausado) player.pauseVideo();
        }
        if (data === YT.PlayerState.PLAYING || data === YT.PlayerState.PAUSED) contarTempo();
        if (data === YT.PlayerState.ENDED && tocando) enviar({ t: "terminou", chave: tocando });
      },
      onError: () => { if (tocando) enviar({ t: "falhou", chave: tocando }); else erroAoPreparar = true; },
    },
  });

  const posMestre = () => ref.pos + (ref.tocando ? (agora() - ref.em) / 1000 : 0);
  const volume = () => player.setVolume(calado || !tocando ? 0 : e.volumes.musica);
  function calar(sim) { calado = sim; caladoDesde = Date.now(); volume(); }
  function pararEspera() { clearTimeout(esperando); esperando = null; }

  function carregar(startSeconds) {
    carregada = e.atual.chave;
    erroAoPreparar = false;
    pedido = { tipo: "carga", em: Date.now() };
    if (semSom()) { mudo = true; player.mute(); }
    player.loadVideoById({ videoId: e.atual.id, startSeconds });
  }

  function tocar() {
    if (!pronto || !e) return;
    if (e.mestre && !eraMestre) { mestreDesde = Date.now(); assumiu = !(tocando && ref?.tocando); }
    eraMestre = e.mestre;
    if (e.fase !== "cantando") {
      tocando = ultimaDif = null;
      pararEspera();
      aoTravar(false);
      if (e.fase !== "chamada") { if (carregada) player.stopVideo(); carregada = null; }
      else if (carregada !== e.atual.chave) { player.setVolume(0); carregar(0); }
      return;
    }
    if (tocando !== e.atual.chave) {
      // Sem a hora certa não dá para saber em que ponto a festa está.
      if (e.tempo?.tocando && !certo()) return;
      tocando = e.atual.chave;
      ref = e.tempo;
      amostras = [];
      saltos = 0;
      paradoDesde = mestreDesde = moveuEm = Date.now();
      assumiu = !ref?.tocando;
      calar(Boolean(ref?.tocando)); // quem entra no meio só ouve quando estiver no ponto
      if (carregada !== tocando) carregar(ref ? Math.max(0, posMestre() + (ref.tocando ? demora.carga + 0.3 : 0)) : 0);
      else if (erroAoPreparar) enviar({ t: "falhou", chave: tocando });
      else {
        if (ref && posMestre() > 1) player.seekTo(posMestre() + (ref.tocando ? demora.salto : 0), true);
        if (!e.pausado) player.playVideo();
      }
    } else if (e.pausado) { pararEspera(); player.pauseVideo(); }
    else if (!esperando && !segurar() && player.getPlayerState() === YT.PlayerState.PAUSED) player.playVideo();
    volume();
  }

  /** Conta ao servidor por que o vídeo não anda: numa TV não há console para olhar. */
  function relatar(que, estado) {
    const chave = `${que} ${tocando} ${mudo}`;
    if (relatou === chave) return;
    relatou = chave;
    enviar({ t: "relato", info: { que, estado, mudo, playerMudo: player.isMuted?.(), som: [ctxDireta.state, ctxReserva.state], pos: player.getCurrentTime?.(), carregou: player.getVideoLoadedFraction?.(), demora, ativo: navigator.userActivation?.hasBeenActive, ua: navigator.userAgent.slice(-60) } });
  }

  const travado = () => Date.now() - moveuEm > 1000;
  /** Quem canta está preso num anúncio ou sem internet: as outras telas esperam. */
  const segurar = () => Boolean((!e.mestre || !assumiu) && ref?.parado && agora() - ref.em < 4000);

  /** A tela mestre conta a todos em que ponto está; a cada segundo e sempre que algo muda. */
  function contarTempo() {
    if (!tocando || !e.mestre || !assumiu || !certo()) return;
    ref = {
      chave: tocando, pos: player.getCurrentTime() || 0, dur: player.getDuration() || 0,
      em: agora(), tocando: player.getPlayerState() === YT.PlayerState.PLAYING && !travado(), parado: !e.pausado && travado(),
    };
    enviar({ t: "tempo", ...ref });
  }

  /** Segue a tela mestre, atrasada o suficiente para a voz chegar junto. */
  function alinhar() {
    if (!pronto || !e) return;
    if (e.fase === "cantando" && tocando !== e.atual.chave) tocar();
    if (!tocando) return aoEsperar(false);
    const estado = player.getPlayerState?.(), hora = Date.now(), segue = !e.mestre || !assumiu;
    const pos = player.getCurrentTime() || 0, estavaTravado = travado();
    if (pos !== ultimaPos || e.pausado || esperando || segurar()) moveuEm = hora;
    ultimaPos = pos;
    if (travado() !== estavaTravado) contarTempo();
    aoEsperar(segurar() && !e.pausado);
    if (estado === YT.PlayerState.PLAYING || e.pausado || esperando || segurar()) paradoDesde = hora;
    else if (hora - paradoDesde > 2500) {
      relatar("parado", estado);
      // A TV recusou tocar com som: começa muda, para a festa não ficar olhando a capa.
      if (!mudo && [-1, 2, 5].includes(estado)) { mudo = true; player.mute(); player.playVideo(); }
      if (hora - paradoDesde > 4000) aoTravar(true);
    }
    if (calado && hora - caladoDesde > 6000) calar(false);
    if (!assumiu && e.mestre && hora - mestreDesde > 8000) assumiu = true;
    if (e.pausado) {
      // Todos param no mesmo quadro.
      if (segue && ref && !ref.tocando && estado === YT.PlayerState.PAUSED && hora > livreEm && Math.abs(ref.pos - player.getCurrentTime()) > 0.15) {
        player.seekTo(ref.pos, true);
        livreEm = hora + 1500;
      }
      return;
    }
    if (segurar()) {
      if (estado === YT.PlayerState.PLAYING) player.pauseVideo();
      else if (estado === YT.PlayerState.PAUSED && hora > livreEm && Math.abs(ref.pos - pos) > 0.15) { player.seekTo(ref.pos, true); livreEm = hora + 1500; }
      insistiuEm = 0;
      return;
    }
    // O aparelho parou o vídeo sozinho (bloqueio de tela, ligação, toque no player): retoma.
    if (estado === YT.PlayerState.PAUSED && !esperando && hora - insistiuEm > 1500) { insistiuEm = hora; player.playVideo(); }
    if (!segue || !ref?.tocando || estado !== YT.PlayerState.PLAYING || esperando || travado() || hora < livreEm) {
      amostras = [];
      return;
    }
    // Dueto em casas diferentes: quem canta aqui precisa da música na hora certa, sem esperar a outra voz.
    const chegando = e.cantorAqui || e.mestre ? [] : [...vozes.values()].filter((v) => v.chega());
    const atraso = chegando.length ? (Math.max(...chegando.map((v) => v.demora())) + ajuste) / 1000 : 0;
    amostras.push(posMestre() - atraso - player.getCurrentTime());
    const grande = Math.abs(amostras[0]) > 0.25;
    if (amostras.length < (grande ? 3 : 9)) return;
    const dif = amostras.sort((a, b) => a - b)[amostras.length >> 1];
    amostras = [];
    ultimaDif = dif;
    corrigir(dif, posMestre() - atraso);
  }

  function corrigir(dif, alvoAgora) {
    const tamanho = Math.abs(dif), hora = Date.now();
    if (tamanho < 0.25) {
      if (calado) calar(false);
      saltos = 0;
      if (e.mestre) assumiu = true;
    }
    if (dif > 0.7 || dif < -4) {
      // Mira um pouco à frente: chegar adiantado se resolve esperando; atrasado, só com outro salto.
      if (++saltos > 1) calar(true);
      pedido = { tipo: "salto", em: hora };
      player.seekTo(Math.max(0, alvoAgora + demora.salto + 0.25), true);
      livreEm = hora + 400 + Math.max(0, saltos - 3) * 3000; // rede que não acompanha: insiste cada vez menos
    } else if (dif < -0.25) {
      player.pauseVideo();
      esperando = setTimeout(() => { esperando = null; if (tocando && !e.pausado) player.playVideo(); }, tamanho * 1000 - 30);
      livreEm = hora + tamanho * 1000 + 200;
    } else if (tamanho > 0.035) {
      // Desvio pequeno: muda a velocidade por um instante, sem o engasgo de um salto.
      const passo = tamanho > 0.25 ? 0.5 : 0.25, ms = (tamanho / passo) * 1000;
      player.setPlaybackRate(dif > 0 ? 1 + passo : 1 - passo);
      setTimeout(() => player.setPlaybackRate(1), ms);
      livreEm = hora + ms + 300;
    }
  }

  /** Uma voz da festa: a ligação direta com o celular e o caminho reserva pelo servidor. */
  function abrirVoz(de) {
    const reforco = criarReforco(ctxDireta), reserva = criarReserva(ctxReserva, agora);
    const audio = caixa.appendChild(el("audio", { autoplay: true, muted: true }));
    let pc = null, fonte = null, pendentes = [], pronta = false, captura = 40, atraso = 0, perda = 0, antes = {}, caminho = "", medidas = 0;
    // Voz crua da mesma sala: não passa pela fila de chamadas do navegador, que numa TV segura mais de 200 ms.
    let crua = null, cruaEm = 0, filaMs = 0, falhas = 0, guarda = 0, vaos = [], stalls = [], bateu = 0;
    if (isTv) setInterval(() => { const t = performance.now(); if (bateu && stalls.length < 3000) stalls.push(t - bateu - 20); bateu = t; }, 20);
    const temCrua = () => Boolean(crua) && Date.now() - cruaEm < 400;
    function usarCrua(sim) {
      if (sim && !crua) {
        crua = new AudioWorkletNode(ctxDireta, "fila", { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { rajada: ctxDireta.baseLatency > 0.012 ? ctxDireta.baseLatency : 0 } });
        crua.port.onmessage = ({ data }) => { filaMs = data.fila; falhas = data.falhas; guarda = data.guarda; };
        fonte?.disconnect();
        crua.connect(reforco.entrada);
      } else if (!sim && crua) {
        crua.port.postMessage(null);
        crua.disconnect();
        crua = null;
        fonte?.connect(reforco.entrada);
      }
    }
    const direta = () => pc?.connectionState === "connected";
    const atual = () => (direta() ? reforco : reserva.reforco);
    const v = {
      reserva, direta,
      chega: () => direta() || reserva.ativa(),
      demora: () => (direta() ? atraso : reserva.atraso()),
      tocando: () => (direta() ? ctxDireta : ctxReserva).state === "running",
      nivel: () => atual().nivel(), ganho: () => atual().ganho(), cortes: () => atual().cortes(), perda: () => perda,
      estado: () => pc?.connectionState ?? null,
      volume(x) { reforco.volume(x); reserva.reforco.volume(x); },
      desligarDireta() {
        usarCrua(false);
        pc?.close();
        pc = null;
        fonte?.disconnect();
        fonte = audio.srcObject = null;
        pendentes = [];
        pronta = false;
        atraso = perda = 0;
        antes = {};
      },
      fechar() { v.desligarDireta(); reforco.parar(); reserva.reforco.parar(); audio.remove(); },
      async sinal(dados) {
        if (dados.oferta) {
          v.desligarDireta();
          const este = (pc = new RTCPeerConnection({ iceServers: ice }));
          captura = Number(dados.captura) || 40;
          const mandar = (d) => enviar({ t: "sinal", para: de, dados: { ...d, n: dados.n } });
          este.onicecandidate = ({ candidate }) => candidate && mandar({ candidato: candidate });
          este.ondatachannel = ({ channel }) => {
            channel.binaryType = "arraybuffer";
            channel.onmessage = ({ data }) => { if (pc !== este) return; if (cruaEm && vaos.length < 3000) vaos.push(Date.now() - cruaEm); cruaEm = Date.now(); usarCrua(true); crua.port.postMessage(data, [data]); };
          };
          este.ontrack = ({ track, streams, receiver }) => {
            // Na mesma sala o atraso incomoda; longe, a música espera a voz e uma folga protege a qualidade.
            try {
              if ("jitterBufferTarget" in receiver) receiver.jitterBufferTarget = dados.perto ? 0 : 60;
              else if ("playoutDelayHint" in receiver) receiver.playoutDelayHint = dados.perto ? 0 : 0.06; // TVs e Chromes antigos
            } catch { /* navegador sem esse controle */ }
            audio.srcObject = streams[0] ?? new MediaStream([track]);
            audio.play().catch(() => {}); // mudo: só mantém o fluxo correndo; o som sai pelo reforço
            fonte?.disconnect();
            fonte = ctxDireta.createMediaStreamSource(audio.srcObject);
            if (!crua) fonte.connect(reforco.entrada);
            if (ctxDireta.state !== "running") ctxDireta.resume().then(() => aoTravar(false), () => {});
            setTimeout(() => ctxDireta.state !== "running" && aoTravar(true), 500);
          };
          await este.setRemoteDescription(dados.oferta);
          await este.setLocalDescription();
          if (pc !== este) return;
          mandar({ resposta: dados.perto ? { type: "answer", sdp: pacotesCurtos(este.localDescription.sdp) } : este.localDescription });
          pronta = true;
          for (const c of pendentes) await este.addIceCandidate(c).catch(() => {});
        } else if (dados.candidato && pc) {
          if (pronta) await pc.addIceCandidate(dados.candidato).catch(() => {});
          else pendentes.push(dados.candidato);
        }
      },
      async medir() {
        const este = pc, novo = {};
        if (!este) return;
        if (crua && !temCrua()) usarCrua(false);
        let rede = 0;
        const dados = await este.getStats();
        for (const s of dados.values()) {
          if (s.type === "candidate-pair" && s.nominated && s.currentRoundTripTime) {
            rede = s.currentRoundTripTime / 2;
            // host e prflx com endereço da casa: a voz nem sai da rede local.
            const par = [dados.get(s.localCandidateId)?.candidateType, dados.get(s.remoteCandidateId)?.candidateType].join("/");
            if (par !== caminho) { caminho = par; enviar({ t: "relato", info: { que: "voz", caminho, ida: Math.round(rede * 1000) } }); }
          }
          if (s.type === "inbound-rtp") Object.assign(novo, { fila: s.jitterBufferDelay, saiu: s.jitterBufferEmittedCount, veio: s.packetsReceived, perdeu: s.packetsLost });
        }
        if (pc !== este || !novo.saiu) return;
        // Só o último intervalo: a média desde o início esconderia uma piora.
        const saiu = novo.saiu - (antes.saiu ?? 0), veio = novo.veio - (antes.veio ?? 0), perdeu = novo.perdeu - (antes.perdeu ?? 0);
        if (temCrua()) atraso = captura - 15 + rede * 1000 + filaMs; // sem codificar: 10 ms do pedaço no lugar de 25
        else if (saiu > 0) atraso = captura + (rede + (novo.fila - (antes.fila ?? 0)) / saiu) * 1000;
        if (veio + perdeu > 0) perda = perda * 0.6 + 0.4 * Math.max(0, perdeu / (veio + perdeu));
        if (saiu > 0 && [8, 20].includes(++medidas)) {
          enviar({ t: "relato", info: { que: "atraso", caminho, crua: temCrua(), filaCrua: Math.round(filaMs), falhas, guarda: Math.round(guarda), gaps: quantiles(vaos.splice(0)), stalls: quantiles(stalls.splice(0)), captura, rede: Math.round(rede * 1000), fila: Math.round(((novo.fila - (antes.fila ?? 0)) / saiu) * 1000), base: Math.round(ctxDireta.baseLatency * 1000), saida: Math.round((ctxDireta.outputLatency ?? -0.001) * 1000), taxa: ctxDireta.sampleRate, quadro: Math.round((saiu / Math.max(1, veio)) / 48) } });
        }
        antes = novo;
      },
    };
    v.volume(e.volumes.voz);
    return v;
  }
  /** A voz daquele microfone, criada na primeira vez que algo chega dele. */
  function vozDe(cid) {
    if (!e?.mics.includes(cid)) return null;
    if (!vozes.has(cid)) vozes.set(cid, abrirVoz(cid));
    return vozes.get(cid);
  }
  const fecharVozes = (ficam = []) => { for (const [cid, v] of vozes) if (!ficam.includes(cid)) { v.fechar(); vozes.delete(cid); } };
  const nomeDoPacote = new TextDecoder();

  const relogios = [
    setInterval(() => {
      for (const [de, v] of vozes) {
        enviar({ t: "ouvindo", de, nivel: v.nivel(), tocando: v.tocando(), atraso: Math.round(v.demora()), perda: Math.round(v.perda() * 100), cortes: v.cortes() });
      }
    }, 300),
    setInterval(alinhar, 100),
    setInterval(() => vozes.forEach((v) => v.medir().catch(() => {})), 1000),
    setInterval(contarTempo, 1000),
  ];

  return {
    receber(m) {
      if (m.t === "oi") ice = m.ice;
      else if (m.t === "tempo") { if (m.chave === tocando) ref = m; }
      else if (m.t === "som") {
        const v = vozDe(nomeDoPacote.decode(new Uint8Array(m.dados, 0, 12)));
        if (v && !v.direta() && !v.reserva.tocar(m.dados)) aoTravar(true);
      }
      else if (m.t === "sinal") { if (m.dados.ida) vozDe(m.de)?.sinal(m.dados).catch((erro) => console.warn("voz:", erro)); }
      else if (m.t === "estado") {
        e = m;
        fecharVozes(e.mics);
        vozes.forEach((v) => v.volume(e.volumes.voz));
        tocar();
      }
    },
    /** Depois de um toque na tela, os navegadores liberam vídeo e som. */
    destravar() {
      ctxReserva.resume();
      ctxDireta.resume();
      if (mudo) {
        mudo = false; player.unMute(); volume();
        for (const ms of [300, 1200, 3500]) setTimeout(() => pronto && tocando && relatar(`toque+${ms}`, player.getPlayerState()), ms);
      }
      caixa.querySelectorAll("audio").forEach((a) => a.play().catch(() => {}));
      if (tocando && !e.pausado) player.playVideo();
      paradoDesde = Date.now();
      setTimeout(() => aoTravar(false), 400); // o botão só some depois do toque, para o clique não cair no vídeo
    },
    falta: () => (tocando && player.getDuration() ? player.getDuration() - player.getCurrentTime() : Infinity),
    nivelDe: (cid) => vozes.get(cid)?.nivel() ?? 0,
    andamento() { const d = player.getDuration?.() ?? 0; return d ? Math.min(1, player.getCurrentTime() / d) : 0; },
    ajustar(ms) {
      ajuste = Math.max(-500, Math.min(1000, ajuste + ms));
      localStorage.setItem("oktavo.ajuste", ajuste);
      return ajuste;
    },
    medidas() {
      const v = [...vozes.values()], [p] = v;
      return {
        pos: player.getCurrentTime?.(), ajuste, mestre: e?.mestre, desvio: ultimaDif === null ? null : Math.round(ultimaDif * 1000), vozes: v.length, saida: ctxDireta.state,
        voz: p?.estado() ?? null, atrasoVoz: p?.demora() ?? 0, nivel: p?.nivel() ?? 0, niveis: v.map((x) => x.nivel()), ganho: p?.ganho() ?? 1, perda: p?.perda() ?? 0,
        cortes: v.reduce((n, x) => n + x.cortes(), 0), descartes: v.reduce((n, x) => n + x.reserva.descartes(), 0),
        reserva: { ativa: p?.reserva.ativa() ?? false, atraso: Math.round(p?.reserva.atraso() ?? 0) },
      };
    },
    destruir() { pararEspera(); relogios.forEach(clearInterval); fecharVozes(); ctxReserva.close(); ctxDireta.close(); player.destroy(); caixa.replaceChildren(); },
  };
}
