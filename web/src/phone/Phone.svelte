<script lang="ts">
  import { onMount, tick } from "svelte";
  import { prepareMicrophone } from "../lib/audio/microphone";
  import { onUserGesture, setAudioSession } from "../lib/platform";
  import { colorOf } from "../lib/ui/badges";
  import Dialogs from "./Dialogs.svelte";
  import Dock from "./Dock.svelte";
  import Door from "./Door.svelte";
  import { PhoneParty, provideParty, vibrate } from "./party.svelte";
  import QueueTab from "./QueueTab.svelte";
  import SongsTab from "./SongsTab.svelte";
  import StageTab from "./StageTab.svelte";
  import StageView from "./StageView.svelte";

  const party = provideParty(new PhoneParty());
  let dialogs = $state<Dialogs>()!, lantern = $state<HTMLButtonElement>();

  const invitation = $derived(party.me ? [party.song, ...(party.room?.queue ?? [])].find((s) => s?.invited === party.me) : undefined);
  const invitedTo = $derived(invitation?.key);
  $effect(() => { if (invitedTo) vibrate(200); });

  $effect(() => {
    document.body.dataset.phase = party.phase; // moves the curtain
    document.body.classList.toggle("on-stage", party.onStage);
    document.body.style.setProperty("--side", String(party.side)); // the section comes in from the side it is on
  });
  // The phone's screen becomes a light for the singer. The room's state decides.
  let wasLit = false;
  $effect(() => {
    if (party.lit) lantern?.focus({ preventScroll: true });
    else if (wasLit) void tick().then(() => document.getElementById("raise")?.focus({ preventScroll: true }));
    wasLit = party.lit;
  });

  onMount(() => {
    requestAnimationFrame(() => setTimeout(prepareMicrophone));
    setAudioSession("playback");
    Object.assign(window, { oktavo: () => ({ ...party.stage?.metrics(), peers: party.mic.connectionStates() }) }); // diagnostics from the console
    return onUserGesture(() => { party.mic.wake(); if (party.blocked) party.stage?.unlock(); });
  });
</script>

<svelte:window onpagehide={() => party.beforeUnload()} />
<svelte:head><title>{party.myTurn ? "É a sua vez! · Oktavo" : "Oktavo · celular"}</title></svelte:head>

<main class="phone">
  <header><a class="logo" href="/">Oktav<b>o</b></a><span id="room" class="code">{party.code}</span></header>
  {#if party.offline}<p id="offline" class="notice" role="status">Sem conexão. Voltando sozinho…</p>
  {:else if party.waiting}<p id="waiting" class="notice" role="status">Esperando o vídeo de quem canta…</p>{/if}

  {#if party.view === "door"}<Door />
  {:else if party.view === "gone"}
    <section id="gone">
      <h1 id="goneTitle">{party.gone.title}</h1>
      <p id="goneText" class="muted">{party.gone.text}</p>
      <a class="button" href="/">Digitar outro código</a>
    </section>
  {:else}
    <div id="inside" class="phone">
      <h1 class="sr-only">Festa no Oktavo</h1>
      {#if party.screen === null}<StageView {...party.link} />{/if}
      {#if invitation}
        <section id="invite" class="invite" role="alert">
          <p id="inviteText">{party.nameOf(invitation.owner)} chamou você para um dueto: {invitation.title}</p>
          <div class="row">
            <button id="inviteYes" class="primary" onclick={() => party.send({ t: "respond", key: invitation.key, accept: true })}>Cantar junto</button>
            <button id="inviteNo" onclick={() => party.send({ t: "respond", key: invitation.key, accept: false })}>Agora não</button>
          </div>
        </section>
      {/if}
      {#if party.room}
        <StageTab choosePartner={(s) => dialogs.choosePartner(s)} />
        <SongsTab />
        <QueueTab choosePartner={(s) => dialogs.choosePartner(s)} options={(p) => dialogs.options(p)} editProfile={() => dialogs.editProfile()} leave={() => dialogs.leave()} endParty={() => dialogs.endParty()} />
      {/if}
    </div>
  {/if}
</main>
{#if party.room}
  <Dock />
  <Dialogs bind:this={dialogs} />
  {#if party.lit}
    <button id="lantern" class="lantern" style:--gel={colorOf(party.self?.badge)} bind:this={lantern} onclick={() => party.send({ t: "light", on: false })}><span>Levante o celular</span><small>Toque para apagar</small></button>
  {/if}
{/if}
{#if party.toast}<div id="toast" class="toast" role="status">{party.toast}</div>{/if}
