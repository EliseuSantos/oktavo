<script lang="ts">
  import type { RoomState, SongView } from "../../../shared/protocol";
  import Timer from "./Timer.svelte";
  let { party, song, seconds }: { party: RoomState; song: SongView; seconds: number } = $props();
  const bulbs = $derived(Math.min(party.voters, 20));
  const lit = $derived(party.voters ? Math.round((party.votes / party.voters) * bulbs) : 0);
</script>

<section id="voting">
  <h1>Que nota merece?</h1>
  <p class="song" id="voted">{song.name} · {song.title}</p>
  <div id="bulbs" class="bulbs" aria-hidden="true">{#each { length: bulbs }, i}<i class={{ lit: i < lit }}></i>{/each}</div>
  <p><span id="votes">{party.votes} de {party.voters} votaram</span> · <Timer {seconds} /> s</p>
</section>
