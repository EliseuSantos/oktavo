<script lang="ts">
  import { onMount } from "svelte";
  import type { NearbyStage } from "../../../shared/protocol";
  import { prefersReducedMotion } from "../lib/platform";
  import { readSession } from "../lib/session";
  import microphone from "../lib/ui/microphone.svg";
  import Scenery from "../lib/ui/Scenery.svelte";

  const mine = readSession("phone");
  let code = $state("");
  let beam = $state<HTMLElement>();

  // Stages open on this network, so nobody has to type a code at home.
  let stages = $state.raw<NearbyStage[]>([]), search = $state<"idle" | "looking" | "done">("idle");
  async function findStages(quiet = false) {
    if (!quiet) search = "looking";
    try { stages = ((await (await fetch("/api/nearby")).json()) as { stages: NearbyStage[] }).stages ?? []; } catch { stages = []; }
    search = "done";
  }
  // Keeps looking for a while: someone may be opening the stage on the TV right now.
  onMount(() => {
    void findStages();
    let rounds = 0;
    const timer = setInterval(() => {
      if (++rounds > 15) return clearInterval(timer);
      if (!document.hidden && !stages.length && search !== "looking") void findStages(true);
    }, 8000);
    return () => clearInterval(timer);
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const room = code.trim().toUpperCase();
    location.href = (event.submitter as HTMLButtonElement | null)?.name === "screen" ? `/tv?room=${room}` : `/s/${room}`;
  }

  // The spotlight follows the pointer, on screens with a mouse.
  onMount(() => {
    if (!beam || prefersReducedMotion() || !matchMedia("(hover: hover)").matches) return;
    const light = beam;
    const follow = ({ clientX, clientY }: PointerEvent) => {
      const r = light.parentElement!.getBoundingClientRect(), x = r.left + r.width * 0.66;
      const angle = (-Math.atan2(clientX - x, Math.max(200, clientY)) * 180) / Math.PI;
      light.classList.add("tracking");
      light.style.transform = `rotate(${Math.max(-16, Math.min(16, angle))}deg)`;
    };
    addEventListener("pointermove", follow, { passive: true });
    return () => removeEventListener("pointermove", follow);
  });
</script>

<main class="home">
  <Scenery bind:beam><img class="mic" src={microphone} alt="" /></Scenery>
  <div class="content">
    <span class="logo">Oktav<b>o</b></span>
    <h1>Todo mundo tem uma música</h1>
    <p class="muted">Abra o palco na TV. Cada pessoa entra pelo celular, canta nele e dá nota para os outros. Quem está longe participa de casa.</p>
    <section id="nearby" class="nearby" aria-labelledby="nearbyTitle" aria-live="polite">
      <h2 id="nearbyTitle">Palcos abertos neste Wi-Fi</h2>
      {#if stages.length}
        <ul>
          {#each stages as stage (stage.code)}
            <li><a class="button" href="/s/{stage.code}?t=tv"><b>{stage.host ? `Palco de ${stage.host}` : "Palco aberto"}</b><span>{stage.people === 0 ? "Ninguém entrou ainda" : stage.people === 1 ? "1 pessoa" : `${stage.people} pessoas`} · {stage.code}</span></a></li>
          {/each}
        </ul>
      {:else if search === "done"}<p class="muted">Nenhum palco aberto por aqui. Abra um na TV ou digite o código.</p>{/if}
      <button id="findStages" class="quiet" disabled={search === "looking"} onclick={() => findStages()}>{search === "looking" ? "Procurando…" : "Procurar de novo"}</button>
    </section>
    <p class="row exits">
      <a class="button primary" href="/tv">Abrir o palco nesta tela</a>
      {#if mine}<a id="return" class="button" href="/s/{mine.code}">Voltar para a festa {mine.code}</a>{/if}
    </p>
    <form id="join" onsubmit={submit}>
      <label for="code">Já tem uma sala aberta? Digite o código da TV.</label>
      <div class="row">
        <input id="code" class="code-input" bind:value={code} placeholder="Ex.: K7PQ2" maxlength="5" minlength="5" pattern="[A-Za-z0-9]{'{5}'}" title="5 letras ou números" autocomplete="off" autocapitalize="characters" required />
        <button>Entrar</button>
      </div>
      <button name="screen">Usar este aparelho como TV da sala</button>
    </form>
  </div>
</main>
