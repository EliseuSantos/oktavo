<script lang="ts">
  import type { PersonView } from "../../../shared/protocol";
  import Badge from "../lib/ui/Badge.svelte";
  import { formatScore } from "../lib/ui/format";
  let { id, kind, people }: { id: string; kind: "ranking" | "podium"; people: PersonView[] } = $props();
  const best = $derived(people.filter((p) => p.average !== null).sort((a, b) => b.average! - a.average!).slice(0, 3));
</script>

<ol {id} class={kind}>
  {#each best as p (p.id)}
    <li><b>{formatScore(p.average!)}</b>{#if kind === "podium"}<Badge face={p.face} />{/if}<span class="truncate">{p.name}</span></li>
  {/each}
</ol>
