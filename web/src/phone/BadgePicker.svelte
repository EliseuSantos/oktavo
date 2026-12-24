<script lang="ts">
  import Badge from "../lib/ui/Badge.svelte";
  import { BADGES } from "../lib/ui/badges";
  import { shrinkPhoto } from "./photo";
  import { useParty } from "./party.svelte";
  /** Badge and photo, on the way in and in the profile dialog. */
  let { id, badge = $bindable(), photo = $bindable(), label }: { id: string; badge: number; photo: string | null; label?: string } = $props();
  const party = useParty();
  let input: HTMLInputElement;

  async function choose() {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try { photo = await shrinkPhoto(file); } catch { party.say("Não consegui abrir essa foto. Tente outra."); }
  }
</script>

<div {id} class="badge-picker" role={label ? "group" : undefined} aria-label={label}>
  {#each BADGES as { name }, i (name)}
    <button type="button" aria-label={name} aria-pressed={badge === i} data-badge={i} onclick={() => (badge = i)}><Badge face={i} /></button>
  {/each}
</div>
<div class="photos">
  <button type="button" class="use-photo" onclick={() => input.click()}>{photo ? "Trocar a foto" : "Usar uma foto"}</button>
  {#if photo}<button type="button" class="drop-photo quiet" onclick={() => (photo = null)}>Voltar ao emblema</button>{/if}
</div>
<input type="file" accept="image/*" aria-label="Escolher foto" hidden bind:this={input} onchange={choose} />
