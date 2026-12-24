<script lang="ts">
  import { onMount } from "svelte";
  import type { Result, RoomState } from "../../../shared/protocol";
  import { connect, type Connection, type Incoming } from "../lib/connection";
  import { isTv, keepAwake, onUserGesture } from "../lib/platform";
  import { createStage, prepareStage, type Stage } from "../lib/stage/stage";
  import { Countdown } from "../lib/ui/countdown.svelte";
  import FloatingReactions from "../lib/ui/FloatingReactions.svelte";
  import Scenery from "../lib/ui/Scenery.svelte";
  import AudienceLights from "./AudienceLights.svelte";
  import BottomBar from "./BottomBar.svelte";
  import Calling from "./Calling.svelte";
  import Controls from "./Controls.svelte";
  import Lobby from "./Lobby.svelte";
  import Reveal from "./Reveal.svelte";
  import { findPlace, forgetParty, guestOf, previousParty, wasOpen } from "./session";
  import Summary from "./Summary.svelte";
  import Voting from "./Voting.svelte";

  const loadQr = () => import("../lib/ui/qr");
  const REVEAL_MS = 5000;
  const saved = previousParty();

  let party = $state.raw<RoomState | null>(null);
  let opening = $state(true), opened = $state(false), busy = $state(false), failure = $state(""), offerNew = $state(saved !== null);
  let code = $state(""), qr = $state("");
  let blocked = $state(false), waiting = $state(false), offline = $state(false), resting = $state(false);
  let revealed = $state.raw<Result | null>(null);
  let origin = $state.raw<DOMRect | null>(null); // where the next singer's badge was when they were called
  const countdown = new Countdown();

  let video: HTMLElement, blockedButton = $state<HTMLButtonElement>(), openButton = $state<HTMLButtonElement>();
  let reactions: FloatingReactions;
  let connection: Connection | null = null, stage = $state.raw<Stage | null>(null), revealTimer: ReturnType<typeof setTimeout> | undefined;

  const song = $derived(party?.current ?? null);
  /** The score keeps the screen for a few seconds before the next singer is called. */
  const scoreFirst = $derived(party?.phase === "calling" && revealed !== null);
  const phase = $derived(!party ? "opening" : party.ended && party.phase === "idle" ? "ended" : party.phase);

  $effect(() => { if (!scoreFirst) document.body.dataset.phase = phase; }); // moves the curtain
  $effect(() => { document.body.classList.toggle("resting", resting); });
  $effect(() => { if (blocked && isTv) blockedButton?.focus(); }); // the remote's OK falls right on the button

  function fail(text: string) { opening = true; busy = false; failure = text; }

  async function open() {
    if (busy) return;
    busy = true;
    failure = "";
    try {
      const [place, { qrSvg }] = await Promise.all([findPlace(), loadQr()]);
      if (!place) return fail("Esse código não é válido.");
      code = place.code;
      qr = qrSvg(`${location.origin}/s/${place.code}?t=${place.screen}`);
      stage ??= await createStage(video, {
        send: (m) => connection?.send(m), now: () => connection?.now() ?? Date.now(), synced: () => connection?.synced() ?? false,
        onBlocked: (is) => { blocked = is; }, onWaiting: (is) => { waiting = is; },
      });
      keepAwake();
      connection = connect(place.code, () => (place.token ? { t: "tv", token: place.token } : { t: "screen", screen: place.screen }), receive);
    } catch {
      fail("Não deu para abrir o palco. Confira a internet e tente de novo.");
    }
  }
  function openNew() { forgetParty(); offerNew = false; void open(); }

  function receive(m: Incoming) {
    stage?.receive(m);
    if (m.t === "state") update(m);
    else if (m.t === "down") offline = true;
    else if (m.t === "hello") offline = false;
    else if (m.t === "reaction") reactions.launch(m);
    else if (m.t === "error") { connection?.stop(); fail(m.message); }
    else if (m.t === "noRoom") {
      if (guestOf) return fail("Essa sala não existe mais. Confira o código.");
      forgetParty();
      location.reload();
    }
  }

  function update(next: RoomState) {
    const before = party;
    if (next.phase === "singing") { clearTimeout(revealTimer); revealed = null; } // the previous score never covers the song
    else if (before && next.result && next.result.score !== null && JSON.stringify(next.result) !== JSON.stringify(before.result)) {
      revealed = next.result;
      clearTimeout(revealTimer);
      revealTimer = setTimeout(() => { revealed = null; }, REVEAL_MS);
    }
    if (next.phase === "calling" && next.current && next.current.key !== before?.current?.key) origin = badgeOf(`#q-${next.current.key}`) ?? badgeOf(`#g-${next.current.owner}`);
    else if (next.phase !== "calling") origin = null;
    connection?.setBusy(next.phase !== "idle");
    opening = false;
    opened = true;
    offerNew = false;
    party = next;
    countdown.start(next.remainingMs);
  }
  function badgeOf(holder: string) {
    const badge = document.querySelector(`${holder} .badge`);
    return badge?.checkVisibility() ? badge.getBoundingClientRect() : null;
  }

  onMount(() => {
    if ((isTv && guestOf) || wasOpen()) void open(); // on a TV, one click less with the remote
    if (isTv) openButton?.focus();
    // Everything the touch will need, fetched while the person reads the screen.
    requestAnimationFrame(() => setTimeout(() => { prepareStage(); void loadQr(); }));

    // Any touch or key on the remote turns the sound on.
    const stopListening = onUserGesture(() => { if (blocked) stage?.unlock(); });
    const onKey = (event: KeyboardEvent) => {
      // With nothing selected, OK stands for the main button on screen.
      if (!isTv || event.key !== "Enter" || document.activeElement?.closest("button, input, a")) return;
      const target = blocked ? blockedButton : opening && !busy ? openButton : undefined;
      if (target) { event.preventDefault(); target.click(); }
    };
    let rest: ReturnType<typeof setTimeout>;
    const wake = () => { resting = false; clearTimeout(rest); rest = setTimeout(() => { resting = true; }, 4000); };
    addEventListener("keydown", onKey);
    for (const type of ["pointermove", "pointerdown", "keydown"]) addEventListener(type, wake, { passive: true });
    Object.assign(window, { oktavo: () => stage?.metrics() }); // diagnostics from the console
    return () => {
      stopListening();
      removeEventListener("keydown", onKey);
      for (const type of ["pointermove", "pointerdown", "keydown"]) removeEventListener(type, wake);
      connection?.stop();
      stage?.destroy();
    };
  });
</script>

<main class="scene" id="scene">
  <div id="video" bind:this={video}></div>
  <Scenery>{#snippet front()}<div class="spotlight a"></div><div class="spotlight b"></div>{/snippet}</Scenery>
  <AudienceLights lights={party?.lights ?? []} people={party?.people ?? []} />
  <FloatingReactions bind:this={reactions} />
  {#if offline}<p id="offline" class="notice" role="status">Sem conexão. Voltando sozinho…</p>
  {:else if waiting}<p id="waiting" class="notice" role="status">Esperando o vídeo de quem canta…</p>{/if}
  {#if blocked}<button id="blocked" class="primary blocked" bind:this={blockedButton}>{isTv ? "Aperte OK para ligar o som" : "Toque para ligar o som"}</button>{/if}

  {#if opening}
    <section id="opening">
      <span class="logo">Oktav<b>o</b></span>
      <h1>O palco é nesta tela</h1>
      <p class="muted">Ligue o som. Depois, cada um entra pelo celular.</p>
      <button id="open" class="primary" bind:this={openButton} disabled={busy} onclick={open}>{saved && offerNew ? `Voltar para a festa ${saved.code}` : "Abrir o palco"}</button>
      {#if offerNew}<button id="openNew" disabled={busy} onclick={openNew}>Abrir uma festa nova</button>{/if}
      <p id="failure" role="alert">{failure}</p>
    </section>
  {:else if party}
    {#if phase === "idle"}<Lobby {party} {code} {qr} />
    {:else if phase === "ended"}<Summary {party} />
    {:else if phase === "calling" && song && !scoreFirst}<Calling {song} people={party.people} {origin} seconds={countdown.seconds} />
    {:else if phase === "voting" && song}<Voting {party} {song} seconds={countdown.seconds} />{/if}
  {/if}
  {#if revealed}{#key revealed}<Reveal result={revealed} />{/key}{/if}
  <Controls {party} {stage} send={(m) => connection?.send(m)} canControl={!guestOf} />
</main>
{#if opened && party && party.phase !== "idle"}<BottomBar {party} {code} {qr} {stage} />{/if}
