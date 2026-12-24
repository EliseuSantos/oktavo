<script lang="ts">
  import { formatScore } from "../lib/ui/format";
  import { useParty } from "./party.svelte";
  import { sharePoster } from "./share";
  const party = useParty();

  /** After singing, the person gets a poster with their name, the song and the score. */
  const mine = $derived(party.room?.history.findLast((h) => party.me !== null && h.people.includes(party.me) && h.score !== null));
  const signature = $derived(mine ? JSON.stringify(mine) : "");
  const fresh = $derived(mine !== undefined && mine === party.room?.history.at(-1)); // just sang: comes before the stage
  let canvas = $state<HTMLCanvasElement>(), failed = $state("");
  /** The audience asked for one more, and the song is not on its way back yet. */
  const encore = $derived(Boolean(mine?.encore && fresh && mine.people[0] === party.me && !party.room?.queue.some((s) => s.id === mine.id) && party.song?.id !== mine.id));

  $effect(() => {
    if (!signature || !canvas) return;
    const target = canvas, wanted = signature;
    import("./poster").then(({ drawPerformance }) => drawPerformance(target, JSON.parse(wanted)))
      .catch((error: unknown) => { failed = wanted; console.warn("poster:", error); });
  });
</script>

{#if mine && !party.myTurn && failed !== signature}
  <section id="poster" class={["poster", { fresh }]} aria-labelledby="posterTitle">
    <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
    <canvas id="posterCanvas" width="1080" height="1350" role="img" aria-label="Cartaz da sua apresentação" bind:this={canvas}></canvas>
    <div>
      <h2 id="posterTitle" class="title">Seu cartaz</h2>
      <p id="posterText" class="muted">{mine.title}, nota {formatScore(mine.score!)}</p>
      {#if encore}<button id="encore" class="primary" disabled={party.busy === "encore"} onclick={() => party.addSong(`https://youtu.be/${mine.id}`, "encore")}>Pediram bis: cantar de novo</button>{/if}
      <button id="sharePoster" onclick={() => canvas && sharePoster(canvas, "palco", (t) => party.say(t))}>Compartilhar</button>
    </div>
  </section>
{/if}
