<script lang="ts">
  import type { ClientMessage, RoomState } from "../../../shared/protocol";
  import type { Stage } from "../lib/stage/stage";
  let { party, stage, send, canControl }: { party: RoomState | null; stage: Stage | null; send: (m: ClientMessage) => void; canControl: boolean } = $props();

  const singing = $derived(party?.phase === "singing");
  const canFullscreen = document.fullscreenEnabled;
  let fullscreen = $state(false);
  function toggleFullscreen() {
    (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  }

  let upNext = $state("");
  $effect(() => {
    if (!singing) { upNext = ""; return; }
    const timer = setInterval(() => {
      const next = party?.queue[0];
      upNext = (stage?.remaining() ?? Infinity) >= 20 ? "" : next ? `A seguir: ${next.name}` : "Última da fila. Quem canta depois?";
    }, 500);
    return () => clearInterval(timer);
  });
</script>

<svelte:document onfullscreenchange={() => (fullscreen = document.fullscreenElement !== null)} />

{#if upNext}<p id="upNext" class="up-next">{upNext}</p>{/if}
<div id="controls" class="controls">
  {#if singing && !party?.leader && party?.mics.length}
    <div id="adjust" class="adjust">
      <span class="muted">Voz fora do tempo?</span>
      <button id="later" onclick={() => stage?.adjust(50)}>Atrasar música</button><button id="sooner" onclick={() => stage?.adjust(-50)}>Adiantar música</button>
    </div>
  {/if}
  {#if canControl && singing}<button id="pause" onclick={() => send({ t: "pause", on: !party?.paused })}>{party?.paused ? "Continuar" : "Pausar"}</button>{/if}
  {#if canControl && party?.current}<button id="skip" onclick={() => send({ t: "skip" })}>Pular</button>{/if}
  {#if canFullscreen}<button id="fullscreen" onclick={toggleFullscreen}>{fullscreen ? "Sair da tela cheia" : "Tela cheia"}</button>{/if}
</div>
