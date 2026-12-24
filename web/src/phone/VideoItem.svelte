<script lang="ts">
  import type { Video } from "../../../shared/protocol";
  import { useParty } from "./party.svelte";
  let { video }: { video: Video } = $props();
  const party = useParty();
  /** What the person already asked for shows as asked, instead of failing on tap. */
  const queued = $derived(party.room?.queue.some((s) => s.owner === party.me && s.id === video.id) ?? false);
</script>

<li>
  <img src="https://i.ytimg.com/vi/{video.id}/mqdefault.jpg" alt="" loading="lazy" decoding="async" />
  <div><p class="two-lines">{video.title}</p><p class="truncate muted">{video.channel}</p></div>
  <button data-video={video.id} aria-label="Cantar {video.title}" disabled={queued || party.busy === video.id} onclick={() => party.addSong(video.id)}>{queued ? "Na fila" : "Cantar"}</button>
</li>
