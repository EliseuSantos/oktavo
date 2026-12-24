<script lang="ts">
  import type { RoomState } from "../../../shared/protocol";
  import { songsSung } from "../lib/ui/format";
  import Awards from "../lib/ui/Awards.svelte";
  import Ranking from "./Ranking.svelte";
  let { party }: { party: RoomState } = $props();
</script>

<section id="summary">
  <div>
    <h1>Que festa!</h1>
    <p id="summaryText" class="song">{party.performed ? songsSung(party.performed) : "Ninguém cantou desta vez."}</p>
    <p class="muted">Um novo pedido no celular reabre a festa.</p>
  </div>
  <Ranking id="podium" kind="podium" people={party.people} />
  <Awards history={party.history} people={party.people} />
</section>
