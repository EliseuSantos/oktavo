<script lang="ts">
  let { seconds, giant = false }: { seconds: number; giant?: boolean } = $props();
</script>

<!-- Only the last seconds beat. -->
{#key giant && seconds <= 5 ? seconds : 0}<span class={["timer", { giant, beat: giant && seconds <= 5 }]} aria-hidden={giant}>{seconds}</span>{/key}
