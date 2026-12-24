<script lang="ts">
  import type { Performance, PersonView } from "../../../../shared/protocol";
  import { awards } from "./awards";
  import Badge from "./Badge.svelte";
  let { history, people }: { history: Performance[]; people: PersonView[] } = $props();
  const list = $derived(awards(history, people));
</script>

{#if list.length}
  <ul id="awards" class="awards" aria-label="Prêmios da noite">
    {#each list as award, n (award.id)}
      <li style:--n={n}>
        <span class="award-title">{award.title}</span>
        <span class="badges" aria-hidden="true">{#each award.faces as face, i (i)}<Badge {face} />{/each}</span>
        <b class="truncate">{award.name}</b>
        <span class="award-detail truncate">{award.detail}</span>
      </li>
    {/each}
  </ul>
{/if}
