<script lang="ts">
  import type { ReactionKind } from "../../../../shared/protocol";
  import { REACTION_ART } from "./reactions";
  let { kind }: { kind: ReactionKind } = $props();
</script>

<span class="icon"><svg viewBox="0 0 48 48" aria-hidden="true">{@html REACTION_ART[kind].art}</svg></span>
