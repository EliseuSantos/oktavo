<script lang="ts">
  import type { Snippet } from "svelte";
  let { id, title, children, focusTitle = true }: { id: string; title: string; children: Snippet; focusTitle?: boolean } = $props();
  let dialog: HTMLDialogElement;

  /** Opens and resolves with the value of the chosen button; Esc and "Voltar" resolve empty. */
  export function ask(): Promise<string> {
    dialog.returnValue = "";
    dialog.showModal();
    return new Promise((resolve) => dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true }));
  }
</script>

<dialog {id} aria-labelledby="{id}Title" bind:this={dialog}>
  <form method="dialog">
    <!-- svelte-ignore a11y_autofocus -->
    <h2 id="{id}Title" tabindex="-1" autofocus={focusTitle}>{title}</h2>
    {@render children()}
  </form>
</dialog>
