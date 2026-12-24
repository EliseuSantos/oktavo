<script lang="ts">
  import { onMount } from "svelte";
  import { drawRibbon, type RibbonVoice } from "./ribbon";
  let { id, read }: { id: string; read: () => RibbonVoice[] } = $props();
  let canvas: HTMLCanvasElement;
  onMount(() => drawRibbon(canvas, () => read()));
</script>

<canvas {id} class="ribbon" aria-hidden="true" bind:this={canvas}></canvas>
