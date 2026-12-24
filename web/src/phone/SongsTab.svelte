<script lang="ts">
  import { tick } from "svelte";
  import type { Video } from "../../../shared/protocol";
  import { THEMES } from "./ideas";
  import { useParty } from "./party.svelte";
  import { TEST_VIDEO } from "./songbook.svelte";
  import VideoItem from "./VideoItem.svelte";
  const party = useParty();
  const SHOWN = 4;

  let field: HTMLInputElement, form: HTMLFormElement;
  let onYouTube = $state(""); // what to look for there when the server has no search
  let theme = $state(0), shuffle = $state(0);
  const ideas = $derived.by(() => { const list = THEMES[theme]![1]; return Array.from({ length: SHOWN }, (_, k) => list[(shuffle + k) % list.length]!); });
  const isLink = (text: string) => /youtu\.?be/i.test(text);

  const sung = $derived.by(() => {
    const seen = new Set([TEST_VIDEO, ...party.songbook.songs.map((v) => v.id)]), list: Video[] = [];
    for (const v of party.room?.history.toReversed() ?? []) if (!seen.has(v.id) && list.length < 10) { seen.add(v.id); list.push(v); }
    return list;
  });
  $effect(() => { if (party.query === "") onYouTube = ""; });

  function search(event: SubmitEvent) {
    event.preventDefault();
    const text = party.query.trim();
    if (!text) return;
    onYouTube = "";
    if (isLink(text)) party.addSong(text, "search");
    else if (party.room?.canSearch) party.request("search", { t: "search", q: text });
    else onYouTube = text; // takes the search ready to YouTube and receives the link on the way back
  }
  async function sing(title: string, artist: string) {
    party.query = `${title} ${artist}`.trim();
    await tick();
    form.requestSubmit();
    field.scrollIntoView({ block: "center" });
  }
  $effect(() => {
    const text = party.wanted;
    if (!text) return;
    party.wanted = "";
    void sing(text, "");
  });
  async function paste() {
    let text: string;
    try { text = await navigator.clipboard.readText(); } catch { return party.say("Cole o link no campo aí em cima."); }
    if (!isLink(text)) return party.say("O que está copiado não é um link do YouTube.");
    party.addSong(text, "paste");
  }
</script>

<section id="tabSongs" class={["tab", { active: party.tab === "Songs" }]}>
  <h2 class="title">O que você vai cantar?</h2>
  <form id="searchForm" class="row" onsubmit={search} bind:this={form}>
    <input id="q" bind:value={party.query} bind:this={field} aria-label="Nome da música ou link do YouTube" placeholder="Música ou link do YouTube" enterkeyhint="search" autocomplete="off" autocapitalize="off" required />
    <button class="primary" id="search" disabled={party.busy === "search"}>{isLink(party.query) ? "Pôr na fila" : "Buscar"}</button>
  </form>
  {#if onYouTube}
    <div id="noSearch" class="steps">
      <a id="openYouTube" class="button primary" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query={encodeURIComponent(`${onYouTube} karaoke`)}">Procurar “{onYouTube}” no YouTube</a>
      <p class="muted">Lá, escolha o vídeo, toque em Compartilhar e em Copiar link. Depois volte aqui.</p>
      <button id="paste" disabled={party.busy === "paste"} onclick={paste}>Colar link copiado</button>
    </div>
  {/if}
  {#if party.results}
    <ul id="results" class="items">{#each party.results as video (video.id)}<VideoItem {video} />{:else}<li>Nada encontrado. Tente só o nome da música.</li>{/each}</ul>
  {/if}
  <div id="ideasBlock">
    <h2>Sem ideia?</h2>
    <div id="themes" class="themes" role="group" aria-label="Tipo de música">
      {#each THEMES as [name], i (name)}<button aria-pressed={i === theme} onclick={() => { theme = i; shuffle = 0; }}>{name}</button>{/each}
    </div>
    <ul id="ideas" class="ideas">
      {#each ideas as [title, artist], n (title)}<li><button style:--n={n} onclick={() => sing(title, artist)}><b>{title}</b><span>{artist}</span></button></li>{/each}
    </ul>
    <button id="shuffle" data-icon="dice" onclick={() => (shuffle += SHOWN)}>Sortear outras</button>
  </div>
  {#if party.songbook.songs.length}
    <div id="mineBlock"><h2>Suas músicas</h2><ul id="mine" class="items">{#each party.songbook.songs as video (video.id)}<VideoItem {video} />{/each}</ul></div>
  {/if}
  {#if sung.length}
    <div id="sungBlock"><h2>Já cantaram hoje</h2><ul id="sung" class="items">{#each sung as video (video.id)}<VideoItem {video} />{/each}</ul></div>
  {/if}
  {#if !party.song}<button id="testVideo" disabled={party.busy === "test"} onclick={() => party.addSong(TEST_VIDEO, "test")}>Testar som com um vídeo</button>{/if}
</section>
