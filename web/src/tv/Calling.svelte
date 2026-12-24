<script lang="ts">
  import { onMount } from "svelte";
  import { DARES } from "../../../shared/dares";
  import type { PersonView, SongView } from "../../../shared/protocol";
  import { prefersReducedMotion } from "../lib/platform";
  import Badge from "../lib/ui/Badge.svelte";
  import Timer from "./Timer.svelte";
  let { song, people, origin, seconds }: { song: SongView; people: PersonView[]; origin: DOMRect | null; seconds: number } = $props();

  let badges: HTMLElement;
  const dare = $derived(song.dare == null ? undefined : DARES[song.dare]);
  const invited = $derived(song.invited && people.find((p) => p.id === song.invited)?.name);
  /** The name goes up letter by letter, in sequence. */
  const words = $derived.by(() => { let n = 0; return song.name.split(" ").map((word) => [...word].map((letter) => ({ letter, n: n++ }))); });

  /** The badge leaves where it was, in the room or in the queue, and flies to the centre of the stage. */
  onMount(() => {
    const badge = badges.firstElementChild;
    if (!origin?.width || !badge || prefersReducedMotion()) return;
    const to = badge.getBoundingClientRect(), x = origin.left + origin.width / 2 - to.left - to.width / 2, y = origin.top + origin.height / 2 - to.top - to.height / 2;
    badge.animate([
      { transform: `translate(${x}px, ${y}px) scale(${origin.width / to.width})`, easing: "cubic-bezier(.5,0,.2,1)" },
      { transform: `translate(${x * 0.12}px, ${y * 0.12 - to.height * 0.5}px) scale(1.12) rotate(${x < 0 ? 14 : -14}deg)`, offset: 0.72, easing: "cubic-bezier(.3,0,.3,1)" },
      { transform: "none" },
    ], { duration: 1150, fill: "backwards" });
  });
</script>

<section id="calling" class={{ dared: dare }}>
  <p>Agora no palco</p>
  <div id="stageBadges" class="badges" aria-hidden="true" bind:this={badges}>{#each song.faces as face, i (i)}<Badge {face} />{/each}</div>
  {#key song.name}
    <h1 id="singer" aria-label={song.name}>{#each words as word, w}{w ? " " : ""}<span>{#each word as { letter, n }}<i style:--n={n}>{letter}</i>{/each}</span>{/each}</h1>
  {/key}
  <p class="song" id="song">{song.title}</p>
  {#if dare}{#key dare}<p id="dare" class="dare"><span>Desafio</span>{dare}</p>{/key}{/if}
  <p id="instruction" hidden={Boolean(dare)}>{invited ? `${invited}, aceite o convite no seu celular` : song.partner ? "Liguem os dois microfones" : "Pegue o celular e ligue o microfone"}</p>
  <Timer {seconds} giant />
</section>
