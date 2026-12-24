<script lang="ts">
  import { flushSync } from "svelte";
  import Badge from "../lib/ui/Badge.svelte";
  import Scenery from "../lib/ui/Scenery.svelte";
  import BadgePicker from "./BadgePicker.svelte";
  import { useParty } from "./party.svelte";
  const party = useParty();
  let name = $state(party.name), where = $state<"far" | "tv">(party.screen === null ? "far" : "tv"), badge = $state(party.badge), photo = $state.raw(party.photo);

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const chosen = name.trim();
    if (!chosen) return;
    if (photo !== party.photo) { party.photo = photo; party.photoPending = true; }
    party.badge = badge;
    if (party.askWhere) party.screen = where === "tv" ? "tv" : null;
    flushSync(() => party.enter(chosen)); // the video is born inside this touch, so it may play sound
  }
</script>

<form id="door" onsubmit={submit}>
  <Scenery><div id="doorBadge" class="performer">{#key badge}<Badge face={badge} {photo} />{/key}</div></Scenery>
  <h1>Como vão te chamar no palco?</h1>
  <div class="row">
    <input id="name" bind:value={name} maxlength="20" autocomplete="nickname" aria-label="Seu nome" placeholder="Seu nome" required />
    <button class="primary">Entrar</button>
  </div>
  {#if party.askWhere}
    <fieldset id="where" class="where">
      <legend>Onde você está?</legend>
      <label><input type="radio" name="where" value="far" bind:group={where} /> Longe da TV<small>O vídeo toca aqui</small></label>
      <label><input type="radio" name="where" value="tv" bind:group={where} /> Na frente da TV<small>O celular é o microfone</small></label>
    </fieldset>
  {/if}
  <fieldset class="choice"><legend>Seu emblema no palco</legend><BadgePicker id="badges" bind:badge bind:photo /></fieldset>
</form>
