<script lang="ts">
  import Awards from "../lib/ui/Awards.svelte";
  import { formatScore, songsSung } from "../lib/ui/format";
  import { useParty } from "./party.svelte";
  import { sharePoster } from "./share";
  const party = useParty();
  const room = $derived(party.room!);

  /** The night's set list as plain text, with the links, to sing it all again another day. */
  async function shareList() {
    const lines = room.history.map((h, i) => `${i + 1}. ${h.title} (${h.name}${h.score === null ? "" : `, nota ${formatScore(h.score)}`})\nhttps://youtu.be/${h.id}`);
    const text = `O que cantamos no Oktavo:\n\n${lines.join("\n\n")}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); party.say("Lista copiada."); }
    } catch (error) { if ((error as Error).name !== "AbortError") party.say("Não consegui copiar a lista."); }
  }
  async function share() {
    const canvas = Object.assign(document.createElement("canvas"), { width: 1080, height: 1350 });
    const { drawParty } = await import("./poster");
    await drawParty(canvas, room);
    await sharePoster(canvas, "festa", (t) => party.say(t));
  }
</script>

<section id="summary">
  <h2 class="title">Festa encerrada</h2>
  <p id="summaryText" class="muted">{room.performed ? `${songsSung(room.performed)}.` : "Ninguém cantou desta vez."}</p>
  <Awards history={room.history} people={room.people} />
  <ol id="summaryList" class="items">
    {#each room.history as h, i (i)}
      <li><div><p class="truncate">{h.title}</p><p class="muted">{h.name}</p></div>{#if h.score !== null}<b>{formatScore(h.score)}</b>{/if}</li>
    {/each}
  </ol>
  {#if room.performed}
    <div class="row footer">
      <button id="shareParty" onclick={share}>Compartilhar o cartaz</button>
      <button id="shareList" onclick={shareList}>Enviar a lista de músicas</button>
    </div>
  {/if}
</section>
