<script lang="ts">
  import { onMount } from "svelte";
  import type { Result } from "../../../shared/protocol";
  import { prefersReducedMotion } from "../lib/platform";
  import Badge from "../lib/ui/Badge.svelte";
  import { formatScore } from "../lib/ui/format";
  import { throwPetals } from "../lib/ui/petals";
  let { result }: { result: Result } = $props();

  const CLIMB_DELAY = 400, CLIMB_MS = 1500;
  const score = $derived(result.score ?? 0);
  const applause = $derived(result.applause ?? 0);
  let shown = $state(0), petals: HTMLCanvasElement;

  /** The score climbs from zero, so the room can root for it. */
  onMount(() => {
    const from = performance.now(), length = prefersReducedMotion() ? 0 : CLIMB_MS;
    let frame = 0, stopPetals = () => {};
    const climb = (time: number) => {
      const x = length ? Math.min(1, Math.max(0, time - from - CLIMB_DELAY) / length) : 1;
      shown = score * (1 - (1 - x) ** 3);
      if (x < 1) frame = requestAnimationFrame(climb);
    };
    climb(from);
    const timer = setTimeout(() => { if (score >= 3.5) stopPetals = throwPetals(petals, score >= 4.5 ? 110 : 40); }, CLIMB_MS); // when the number stops climbing
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); stopPetals(); };
  });
</script>

<section id="reveal">
  <canvas class="petals" aria-hidden="true" bind:this={petals}></canvas>
  <div id="revealBadges" class="badges" aria-hidden="true">{#each result.faces as face, i (i)}<Badge {face} />{/each}</div>
  <p id="revealName" role="heading" aria-level="1">{result.name}</p>
  <b id="revealScore" class="final-score">{formatScore(shown)}</b>
  <p id="revealPhrase" class="song">{score >= 4.5 ? "Arrasou!" : score >= 3.5 ? "Mandou bem!" : score >= 2.5 ? "Foi com coragem." : "O que vale é cantar."}</p>
  {#if applause}<p id="revealApplause" class="applause">{applause === 1 ? "1 aplauso" : `${applause} aplausos`} da plateia{result.encore ? ", que pediu bis!" : ""}</p>{/if}
</section>
