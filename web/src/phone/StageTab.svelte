<script lang="ts">
  import { DARES } from "../../../shared/dares";
  import type { SongView, Volumes } from "../../../shared/protocol";
  import Badge from "../lib/ui/Badge.svelte";
  import { colorOf } from "../lib/ui/badges";
  import microphone from "../lib/ui/microphone.svg";
  import Scenery from "../lib/ui/Scenery.svelte";
  import VoiceRibbon from "../lib/ui/VoiceRibbon.svelte";
  import MyPoster from "./MyPoster.svelte";
  import { THEMES } from "./ideas";
  import { useParty, vibrate } from "./party.svelte";
  import PartySummary from "./PartySummary.svelte";
  let { choosePartner }: { choosePartner: (song: SongView) => void } = $props();
  const party = useParty();
  const room = $derived(party.room!), song = $derived(party.song), phase = $derived(party.phase), seconds = $derived(party.countdown.seconds);

  const label = $derived({
    idle: "Palco livre",
    calling: party.myTurn ? "É a sua vez" : "Já vai cantar",
    singing: room.paused ? "Em pausa" : "Cantando agora",
    voting: party.myTurn ? "A plateia está votando" : room.myVote ? "Nota enviada" : "Que nota merece?",
  }[phase]);
  const dare = $derived(song?.dare == null ? undefined : DARES[song.dare]);
  const canStart = $derived(phase === "calling" && (party.myTurn || party.isHost));
  const mixing = $derived(phase === "singing" && (party.myTurn || party.isHost));
  const micHint = $derived(!party.canRecord ? "O microfone só abre em endereço https."
    : party.screen === null ? "Use fone de ouvido, para a música não vazar na sua voz." : "Se a TV apitar, afaste o celular dela.");
  const showMicHint = $derived(!party.canRecord || party.micOpen || (party.myTurn && party.screen === null));

  // A blank stage is the hardest moment: three songs everybody knows, a different trio each visit.
  const QUICK = 3, everybodyKnows = THEMES[0]![1], firstPick = Math.floor(Math.random() * everybodyKnows.length);
  const quickPicks = Array.from({ length: QUICK }, (_, k) => everybodyKnows[(firstPick + k) % everybodyKnows.length]!);
  function pick(title: string, artist: string) {
    party.wanted = `${title} ${artist}`;
    party.goTo("Songs");
  }

  const turn = $derived(room.queue.findIndex((s) => party.sings(s)));
  const ahead = $derived(turn + (song ? 1 : 0));

  // Actions that cut a performance ask for a second tap.
  let skipArmed = $state(false), disarm: ReturnType<typeof setTimeout>;
  function skip() {
    clearTimeout(disarm);
    if (skipArmed) { skipArmed = false; party.send({ t: "skip" }); return; }
    skipArmed = true;
    disarm = setTimeout(() => (skipArmed = false), 3000);
  }

  // While a finger is on a slider, the room's answer does not pull it back.
  let volumes = $state<Volumes>({ voice: 60, music: 60 }), touchedAt = 0, sentAt = 0, lastSend: ReturnType<typeof setTimeout>;
  $effect(() => { const next = room.volumes; if (Date.now() - touchedAt > 800) volumes = { ...next }; });
  function setVolume(which: keyof Volumes, value: number) {
    touchedAt = Date.now();
    volumes[which] = value;
    const send = () => { sentAt = Date.now(); party.send({ t: "volume", [which]: value }); };
    clearTimeout(lastSend);
    if (Date.now() - sentAt > 120) send(); else lastSend = setTimeout(send, 120); // the last value always arrives
  }

  let mood = $state("");
  $effect(() => {
    if (!party.onStage) return;
    const read = () => {
      const lights = room.lights.length, heat = party.heat();
      mood = lights ? (lights === 1 ? "Uma luz acesa para você" : `${lights} luzes acesas para você`) : heat > 0.65 ? "A plateia pegou fogo" : heat > 0.65 ? "A plateia pegou fogo" : heat > 0.25 ? "Estão gostando" : party.applause ? (party.applause === 1 ? "1 aplauso até agora" : `${party.applause} aplausos até agora`) : "Chame a plateia";
    };
    read();
    const timer = setInterval(read, 1000);
    return () => clearInterval(timer);
  });
  const readMic = () => [{ id: "me", level: party.mic.level(), color: party.onStage ? "#a51d3c" : colorOf(party.badge) }];
</script>

<div id="tabStage" class={["tab", { active: party.tab === "Stage" }]}>
  {#if song || !room.ended}
    <section class="stage" id="stage">
      <Scenery>
        {#if !song}<img id="sceneMic" class="mic" src={microphone} alt="" />{/if}
        <div id="sceneBadges" class="performer">{#each song?.faces ?? [] as face, i (`${song?.key} ${i}`)}<Badge {face} />{/each}</div>
      </Scenery>
      <div aria-live="polite">
        <p class="muted" id="label">{label}</p>
        <h1 id="singer">{song ? party.singerName(song) : room.history.length ? "Quem canta?" : "Quem começa?"}</h1>
        <p id="song">{song?.title ?? "O palco está esperando por você."}</p>
      </div>
      {#if phase === "calling" || phase === "voting"}<p id="deadline" class="deadline">{phase === "calling" ? `Começa sozinho em ${seconds} s` : `${seconds} s para votar`}</p>{/if}
      {#if !song}
        <button id="goToSongs" class="primary" data-icon="note" onclick={() => party.goTo("Songs")}>Escolher música</button>
        <div id="quickPicks" class="quick">
          <h2>Ou comece por uma destas</h2>
          <ul class="ideas">
            {#each quickPicks as [title, artist], n (title)}<li><button style:--n={n} onclick={() => pick(title, artist)}><b>{title}</b><span>{artist}</span></button></li>{/each}
          </ul>
        </div>
      {/if}
      {#if party.onStage}
        <div id="liveInfo">
          <progress id="time" max="1" value={party.progress} aria-label="Andamento da música"></progress>
          <p class="spread"><span id="mood">{mood}</span><span id="remaining">{party.remaining}</span></p>
        </div>
      {/if}
      {#if canStart}
        <button id="start" class="primary" data-icon="mic" disabled={party.micOpening} onclick={() => party.startSinging()}>{party.micOpening ? "Abrindo microfone…" : party.micMissing ? "Ligar microfone e começar" : "Começar agora"}</button>
      {/if}
      {#if dare && phase !== "voting"}{#key dare}<p id="dare" class="dare"><span>Desafio</span>{dare}</p>{/key}{/if}
      {#if phase === "calling" && party.myTurn}<button id="drawDare" class="quiet" data-icon="dice" onclick={() => party.send({ t: "dare" })}>{dare ? "Sortear outro desafio" : "Sortear um desafio"}</button>{/if}
      {#if phase === "calling" && song}
        <div class="row support">
          {#if song.owner === party.me && party.here.length > 1}<button id="callPartner" data-icon="duo" onclick={() => choosePartner(song)}>{party.duetLabel(song)}</button>{/if}
          {#if canStart && party.micMissing}<button id="noMic" onclick={() => party.send({ t: "start" })}>Começar sem microfone</button>{/if}
        </div>
      {/if}
      {#if phase === "voting" && !party.myTurn}
        <div id="vote">
          <div id="scores" class="scores" role="group" aria-label="Sua nota, de 1 a 5">
            {#each [1, 2, 3, 4, 5] as score (score)}<button aria-label="Nota {score}" aria-pressed={room.myVote === score} onclick={() => party.send({ t: "vote", score })}>{score}</button>{/each}
          </div>
          <p class="spread muted"><span>Valeu a tentativa</span><span>Arrasou</span></p>
        </div>
      {/if}
      {#if phase === "singing" && !party.myTurn}
        <button id="raise" class="raise" data-icon="light" onclick={() => { if (party.send({ t: "light", on: true })) vibrate(30); }}>Acender a luz</button>
      {/if}
      <div id="voice">
        {#if party.micOpen}<VoiceRibbon id="waves" read={readMic} />{/if}
        <p id="micStatus" role="status">{party.micStatus}</p>
        {#if !(phase === "calling" && party.micMissing)}
          <button id="mic" class={{ primary: party.myTurn && !party.micOpen }} data-icon="mic" disabled={party.micOpening || !party.canRecord} onclick={() => party.toggleMic()}>
            {party.micOpening ? "Abrindo microfone…" : party.micOpen ? "Desligar microfone" : party.myTurn ? "Ligar microfone" : "Testar microfone"}
          </button>
        {/if}
        {#if showMicHint}<p id="micHint" class="muted">{micHint}</p>{/if}
      </div>
      {#if song && (party.isHost || song.owner === party.me)}
        <div class="row" id="commands">
          {#if party.isHost && phase === "singing"}<button id="pause" data-icon={room.paused ? "play" : "pause"} onclick={() => party.send({ t: "pause", on: !room.paused })}>{room.paused ? "Continuar" : "Pausar"}</button>{/if}
          <button id="skip" data-icon="skip" onclick={skip}>{skipArmed ? "Pular mesmo?" : "Pular"}</button>
        </div>
      {/if}
      {#if mixing}
        <div id="mixer" class="mixer">
          {#each [["voice", "Voz"], ["music", "Música"]] as const as [which, text] (which)}
            <label>{text} <input type="range" id="{which}Volume" min="0" max="100" step="5" value={volumes[which]} style:--v="{volumes[which]}%" oninput={(e) => setVolume(which, e.currentTarget.valueAsNumber)} /></label>
          {/each}
        </div>
      {/if}
    </section>
  {/if}
  <MyPoster />
  {#if room.ended}<PartySummary />{/if}
  {#if turn >= 0 && !party.myTurn}
    <p id="myTurn" class="my-turn" role="status">{ahead <= 1 ? "Você canta depois desta" : `Faltam ${ahead} músicas para a sua vez`}: {room.queue[turn]?.title}</p>
  {/if}
</div>
