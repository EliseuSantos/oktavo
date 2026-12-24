<script lang="ts">
  import { onMount } from "svelte";
  import { createStage, type Stage } from "../lib/stage/stage";
  import FloatingReactions from "../lib/ui/FloatingReactions.svelte";
  import { useParty } from "./party.svelte";
  const party = useParty();
  let { send, now, synced }: Pick<Parameters<typeof createStage>[1], "send" | "now" | "synced"> = $props();
  let video: HTMLElement, reactions: FloatingReactions;

  // The video on this device, for those far from the TV.
  onMount(() => {
    let stage: Stage | null = null, closed = false;
    createStage(video, { send, now, synced, onBlocked: (is) => { party.blocked = is; }, onWaiting: (is) => { party.waiting = is; } }).then((s) => {
      if (closed) return s.destroy();
      stage = s;
      party.attachStage(s);
    }, () => party.say("O vídeo não carregou. Confira a internet e recarregue."));
    party.onReaction = (r) => reactions.launch(r);
    return () => { closed = true; party.onReaction = () => {}; party.attachStage(null); stage?.destroy(); };
  });
</script>

<div id="screen" class="screen">
  <div id="video" bind:this={video}></div>
  <FloatingReactions bind:this={reactions} />
  {#if party.blocked}<button id="blocked" class="primary blocked" onclick={() => party.stage?.unlock()}>Toque para ligar o som</button>{/if}
</div>
