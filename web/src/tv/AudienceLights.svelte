<script lang="ts">
  import type { PersonView } from "../../../shared/protocol";
  import { fade } from "svelte/transition";
  import { colorOf } from "../lib/ui/badges";
  let { lights, people }: { lights: string[]; people: PersonView[] } = $props();
  const LIMIT = 40;

  /** The place comes from the person: their light always returns to the same spot, at its own pace. */
  function place(id: string) {
    const h = parseInt(id, 16) || 0;
    return `left:${6 + (h % 881) / 10}%;--rise:${(h >>> 9) % 9}vh;--pace:${2.2 + ((h >>> 5) % 12) / 10}s;--gel:${colorOf(people.find((p) => p.id === id)?.badge)}`;
  }
</script>

<!-- One light per phone raised in the audience. -->
<div id="lights" class="lights" aria-hidden="true">
  {#each lights.slice(0, LIMIT) as id (id)}
    <i out:fade={{ duration: 600 }} style={place(id)}></i>
  {/each}
</div>
