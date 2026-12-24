<script lang="ts">
  import type { Snippet } from "svelte";
  /** `children` stand behind the curtain; `front` in front of it. */
  let { children, front, beam = $bindable() }: { children?: Snippet; front?: Snippet; beam?: HTMLElement } = $props();
</script>

<div class="scenery" aria-hidden="true">
  <div class="backdrop"></div><div class="beam" bind:this={beam}></div>
  {@render children?.()}
  <div class="curtain left"></div><div class="curtain right"></div>
  {@render front?.()}
  <div class="valance"></div>
</div>
