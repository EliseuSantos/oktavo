<script lang="ts">
  import { flip } from "svelte/animate";
  import type { RoomState } from "../../../shared/protocol";
  import type { Stage } from "../lib/stage/stage";
  import Badge from "../lib/ui/Badge.svelte";
  import { colorOf } from "../lib/ui/badges";
  import { arrive, slide } from "../lib/ui/motion";
  import VoiceRibbon from "../lib/ui/VoiceRibbon.svelte";
  let { party, code, qr, stage }: { party: RoomState; code: string; qr: string; stage: Stage | null } = $props();

  const singing = $derived(party.phase === "singing");
  const next = $derived(party.queue.slice(0, singing ? 1 : 2)); // during a song the space belongs to the voice
  let line: HTMLElement;
  $effect(() => {
    if (!singing) { line.style.transform = "scaleX(0)"; return; }
    const timer = setInterval(() => { line.style.transform = `scaleX(${stage?.progress() ?? 0})`; }, 250); // steps of a pixel or two: a transition would keep the page animating the whole song
    return () => clearInterval(timer);
  });
  const readVoices = () => party.voices.map((v) => ({ id: v.cid, color: colorOf(v.badge), level: stage?.levelOf(v.cid) ?? 0 }));
</script>

<footer class="bar" id="bar">
  <i id="progress" class="progress-line" aria-hidden="true" bind:this={line}></i>
  <div class="qr">{@html qr}</div>
  <span class="code">{code}</span>
  <div id="nowBadges" class="badges" aria-hidden="true">{#if singing && party.current}{#each party.current.faces as face, i (i)}<Badge {face} />{/each}{/if}</div>
  {#if singing}
    <div id="now" class="now">
      <b id="nowName" class="truncate" role="heading" aria-level="1">{party.current?.name}</b>
      <span id="onAir" class="on-air">{party.mics.length > 1 ? "Dois microfones no ar" : party.mics.length ? "Microfone no ar" : "Microfone fechado"}</span>
    </div>
  {/if}
  {#if party.mics.length}<VoiceRibbon id="heat" read={readVoices} />{/if}
  {#if next.length}<b id="queueTitle" class="muted">A seguir</b>{:else}<b id="queueTitle" hidden></b>{/if}
  <ol id="queue">
    {#each next as s (s.key)}
      <li id="q-{s.key}" animate:flip={slide} in:arrive>
        {#each s.faces as face, i (i)}<Badge {face} />{/each}
        <div><b class="truncate">{s.name}</b><p class="truncate muted">{s.title}</p></div>
      </li>
    {:else}<li class="muted">Peça a próxima no celular</li>{/each}
  </ol>
</footer>
