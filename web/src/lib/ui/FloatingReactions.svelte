<script lang="ts">
  import type { ServerMessage } from "../../../../shared/protocol";
  import { colorOf } from "./badges";
  import ReactionIcon from "./ReactionIcon.svelte";

  type Reaction = Extract<ServerMessage, { t: "reaction" }>;
  const LIMIT = 24;
  let flying = $state.raw<(Reaction & { id: number })[]>([]);
  let next = 0;
  /** The reaction rises on the screen with the name of who sent it. */
  export function launch(reaction: Reaction) { if (flying.length < LIMIT) flying = [...flying, { ...reaction, id: next++ }]; }
  // They rise by the sides, alternating, so as not to cover the lyrics in the middle.
  const edge = (id: number) => `${id % 4 < 2 ? 1.5 : 4}%`;
</script>

{#each flying as r (r.id)}
  <span class="floating" aria-hidden="true" style:left={r.id % 2 ? null : edge(r.id)} style:right={r.id % 2 ? edge(r.id) : null} style:--gel={colorOf(r.badge)}
    onanimationend={(e) => { if (e.target === e.currentTarget) flying = flying.filter((x) => x !== r); }}>
    <ReactionIcon kind={r.kind} /><b>{r.name}</b>
  </span>
{/each}
