<script lang="ts">
  import type { RoomState, SongView } from "../../../shared/protocol";
  import Badge from "../lib/ui/Badge.svelte";
  import Timer from "./Timer.svelte";
  let { party, song, seconds }: { party: RoomState; song: SongView; seconds: number } = $props();
  const SHOWN = 16;
  /** The jury: everyone in the room who is not singing. Each face lights up when its vote arrives. */
  const jury = $derived(party.people.filter((p) => p.present && p.id !== song.owner && p.id !== song.partner).slice(0, SHOWN));
  const voted = $derived(new Set(party.voted));
</script>

<section id="voting">
  <h1>Que nota merece?</h1>
  <p class="song" id="voted">{song.name} · {song.title}</p>
  <div id="jury" class="jury" aria-hidden="true">{#each jury as p (p.id)}<i class={{ lit: voted.has(p.id) }}><Badge face={p.face} /></i>{/each}</div>
  <p><span id="votes">{party.votes} de {party.voters} votaram</span> · <Timer {seconds} /> s</p>
</section>
