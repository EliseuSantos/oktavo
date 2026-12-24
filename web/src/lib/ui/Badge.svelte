<script lang="ts">
  import type { Face } from "../../../../shared/protocol";
  import { badgeSvg, colorOf, parseFace } from "./badges";
  /** `photo` overrides the picture that comes with the face: used before it is sent. */
  let { face, photo }: { face: Face | undefined; photo?: string | null } = $props();
  const parsed = $derived(parseFace(face));
  const picture = $derived(photo === undefined ? parsed.photo : photo);
  let failed = $state<string | null>(null);
</script>

<!-- The badge stays underneath: if the picture fails, that is what appears. -->
<span class="badge" style:--gel={picture ? colorOf(face) : undefined}>
  {@html badgeSvg(parsed.badge)}
  {#if picture && picture !== failed}<img src={picture} alt="" onerror={() => (failed = picture)} />{/if}
</span>
