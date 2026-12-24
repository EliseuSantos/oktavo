<script lang="ts">
  import { flip } from "svelte/animate";
  import type { RoomState } from "../../../shared/protocol";
  import Badge from "../lib/ui/Badge.svelte";
  import { arrive, slide } from "../lib/ui/motion";
  import Ranking from "./Ranking.svelte";
  let { party, code, qr }: { party: RoomState; code: string; qr: string } = $props();
  const SHOWN = 12;
  const here = $derived(party.people.filter((p) => p.present));
</script>

<section id="idle">
  <div class="qr">{@html qr}</div>
  <div>
    <h1 id="headline">{here.length ? "Escolham a próxima" : "Entre pelo celular"}</h1>
    <p>Aponte a câmera ou entre em <b id="address">{location.host}</b></p>
    <p>Código <span class="code">{code}</span></p>
    {#if here.length}
      <ul id="crowd" class="crowd" aria-label="Na sala">
        {#each here.slice(0, SHOWN) as p (p.id)}
          <li id="g-{p.id}" animate:flip={slide} in:arrive><Badge face={p.face} /><span class="truncate">{p.name}</span></li>
        {/each}
        {#if here.length > SHOWN}<li><span>+{here.length - SHOWN}</span></li>{/if}
      </ul>
    {:else}<p id="roomHint" class="muted">Quem entrar primeiro comanda a festa.</p>{/if}
    <Ranking id="ranking" kind="ranking" people={party.people} />
  </div>
</section>
