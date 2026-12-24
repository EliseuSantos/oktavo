<script lang="ts">
  import { REACTIONS } from "../../../shared/protocol";
  import { REACTION_ART } from "../lib/ui/reactions";
  import ReactionIcon from "../lib/ui/ReactionIcon.svelte";
  import { TABS, useParty } from "./party.svelte";
  const party = useParty();
  const LABELS = { Stage: ["Palco", "stage"], Songs: ["Músicas", "note"], Queue: ["Fila", "queue"] } as const;
  const waiting = $derived(party.room?.queue.length ?? 0);
  let taps = $state<Record<string, number>>({});
</script>

<div id="dock" class={["dock", { vanish: party.lit }]}>
  {#if party.phase === "singing" && !party.myTurn}
    <div id="reactions" class="reactions" role="region" aria-label="Reações">
      {#each REACTIONS as kind (kind)}
        <button class={{ sent: taps[kind] }} data-reaction={kind} onclick={() => { if (party.react(kind)) taps[kind] = (taps[kind] ?? 0) + 1; }}>
          {#key taps[kind]}<ReactionIcon {kind} />{/key}{REACTION_ART[kind].label}
        </button>
      {/each}
    </div>
  {/if}
  <nav class="tabs" aria-label="Seções" style:--tab={TABS.indexOf(party.tab)}>
    {#each TABS as tab (tab)}
      <button data-tab={tab} data-icon={LABELS[tab][1]} aria-current={party.tab === tab ? "page" : undefined} onclick={() => party.goTo(tab)}>
        {LABELS[tab][0]}{#if tab === "Queue" && waiting}<span id="count" class="count">{waiting}</span>{/if}
      </button>
    {/each}
  </nav>
</div>
