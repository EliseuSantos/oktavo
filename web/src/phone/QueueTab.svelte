<script lang="ts">
  import { flip } from "svelte/animate";
  import type { PersonView, SongView } from "../../../shared/protocol";
  import Badge from "../lib/ui/Badge.svelte";
  import { formatScore } from "../lib/ui/format";
  import { arrive, slide } from "../lib/ui/motion";
  import { useParty } from "./party.svelte";
  type Props = { choosePartner: (song: SongView) => void; options: (person: PersonView) => void; editProfile: () => void; leave: () => void; endParty: () => void };
  let { choosePartner, options, editProfile, leave, endParty }: Props = $props();
  const party = useParty();
  const room = $derived(party.room!), others = $derived(party.here.some((p) => p.id !== party.me));
  const myNext = $derived(room.queue.find((s) => s.owner === party.me)?.key);
  const people = $derived(room.people.filter((p) => p.present || p.songs));

  const isMine = (s: SongView) => s.owner === party.me;

  async function invite() {
    const url = `${location.origin}/s/${party.code}`;
    try {
      if (navigator.share) await navigator.share({ title: "Oktavo", text: "Vem cantar com a gente", url });
      else { await navigator.clipboard.writeText(url); party.say("Link copiado."); }
    } catch (error) { if ((error as Error).name !== "AbortError") party.say(`Mande este link: ${url}`); }
  }
</script>

<div id="tabQueue" class={["tab", { active: party.tab === "Queue" }]}>
  <section>
    <h2 class="title">Fila</h2>
    <ol id="queue" class="items">
      {#each room.queue as s (s.key)}
        <li class="request" id="m-{s.key}" animate:flip={slide} in:arrive>
          <span class="badges">{#each s.faces as face, i (i)}<Badge {face} />{/each}</span>
          <div><p class="two-lines">{s.title}</p><p class={party.sings(s) ? "mine" : "muted"}>{party.singerName(s)}</p></div>
          {#if isMine(s) || party.isHost || s.partner === party.me}
            <div class="actions">
              {#if isMine(s) && others}<button aria-label="{party.duetLabel(s)}: {s.title}" onclick={() => choosePartner(s)}>{party.duetLabel(s)}</button>{/if}
              {#if s.partner === party.me}<button aria-label="Sair do dueto: {s.title}" onclick={() => party.send({ t: "respond", key: s.key, accept: false })}>Sair do dueto</button>{/if}
              {#if isMine(s) && s.key !== myNext}<button aria-label="Cantar {s.title} antes" onclick={() => party.send({ t: "promote", key: s.key })}>Cantar antes</button>{/if}
              {#if isMine(s) || party.isHost}<button aria-label="Tirar {s.title}" onclick={() => party.send({ t: "remove", key: s.key })}>Tirar</button>{/if}
            </div>
          {/if}
        </li>
      {:else}<li class="muted">Ninguém na fila. A próxima pode ser sua.</li>{/each}
    </ol>
  </section>
  <section>
    <h2>Na sala</h2>
    <ul id="people" class="items">
      {#each people as p (p.id)}
        <li id="p-{p.id}" animate:flip={slide} in:arrive>
          <Badge face={p.face} />
          <div>
            <p>{p.name}{p.id === party.me ? " (você)" : ""}</p>
            {#if p.id === room.host}<p class="muted">Comanda a festa</p>{:else if !p.present}<p class="muted">Saiu por enquanto</p>{/if}
          </div>
          {#if p.average !== null}<b>Média {formatScore(p.average)}</b>{/if}
          {#if party.isHost && p.id !== party.me}<button aria-label="Opções para {p.name}" onclick={() => options(p)}>Opções</button>{/if}
        </li>
      {/each}
    </ul>
  </section>
  <section class="row footer">
    <button id="share" onclick={invite}>Chamar alguém de longe</button>
    <button id="switch" onclick={() => party.switchScreen()}>{party.screen === null ? "Estou na frente da TV" : "Ver neste aparelho"}</button>
  </section>
  <section class="discreet">
    <button id="editProfile" onclick={editProfile}>Trocar nome ou emblema</button>
    <button id="leave" onclick={leave}>Sair da festa</button>
    {#if party.isHost}<button id="discoverable" onclick={() => party.send({ t: "discoverable", on: !room.discoverable })}>{room.discoverable ? "Esconder o palco da busca" : "Mostrar o palco na busca"}</button>{/if}
    {#if party.isHost && !(room.ended && !party.song)}<button id="end" onclick={endParty}>Encerrar a festa</button>{/if}
  </section>
</div>
