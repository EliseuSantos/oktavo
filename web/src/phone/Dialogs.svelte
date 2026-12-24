<script lang="ts">
  import { tick } from "svelte";
  import type { PersonView, SongView } from "../../../shared/protocol";
  import Badge from "../lib/ui/Badge.svelte";
  import BadgePicker from "./BadgePicker.svelte";
  import Dialog from "./Dialog.svelte";
  import { useParty } from "./party.svelte";
  const party = useParty();
  const DRAW = "draw"; // the room picks the partner

  let profile: Dialog, person: Dialog, duet: Dialog, sure: Dialog;
  let name = $state(""), badge = $state(0), photo = $state.raw<string | null>(null);
  let chosen = $state.raw<PersonView | null>(null);
  let question = $state({ title: "", text: "", yes: "" });

  async function confirm(title: string, text: string, yes: string) {
    question = { title, text, yes };
    await tick();
    return (await sure.ask()) === "ok";
  }

  export async function editProfile() {
    name = party.name;
    badge = party.self?.badge ?? party.badge;
    photo = party.photo;
    await tick();
    if ((await profile.ask()) === "ok" && name.trim()) party.updateProfile(name.trim(), badge, photo);
  }
  export async function options(p: PersonView) {
    chosen = p;
    await tick();
    const action = await person.ask();
    if (action === "passHost" && party.send({ t: "passHost", id: p.id })) party.say(`${p.name} comanda a festa agora.`);
    if (action === "kick" && (await confirm(`Tirar ${p.name} da festa?`, "As músicas dessa pessoa saem da fila e ela não consegue voltar.", "Tirar"))) party.send({ t: "kick", id: p.id });
  }
  export async function choosePartner(song: SongView) {
    if (song.partner || song.invited) {
      const other = party.nameOf(song.partner ?? song.invited);
      const yes = await confirm(song.partner ? `Cantar sem ${other}?` : `Cancelar o convite para ${other}?`, "Você continua na fila com esta música.", song.partner ? "Cantar sem par" : "Cancelar convite");
      if (yes) party.send({ t: "invite", key: song.key, id: null });
      return;
    }
    const answer = await duet.ask(), others = party.here.filter((p) => p.id !== party.me);
    const id = answer === DRAW ? others[Math.floor(Math.random() * others.length)]?.id : answer;
    if (id && party.send({ t: "invite", key: song.key, id })) party.say(`Convite enviado para ${party.nameOf(id)}.`);
  }
  export async function leave() { if (await confirm("Sair da festa?", "Suas músicas saem da fila.", "Sair")) party.leave(); }
  export async function endParty() {
    if ((await confirm("Encerrar a festa?", "A fila é esvaziada e o resumo aparece para todos. Um novo pedido reabre a festa.", "Encerrar")) && party.send({ t: "endParty" })) party.goTo("Stage");
  }
</script>

<Dialog id="profileDialog" title="Nome e rosto" focusTitle={false} bind:this={profile}>
  <div id="dialogFace" class="face" aria-hidden="true"><Badge face={badge} {photo} /></div>
  <input id="newName" bind:value={name} maxlength="20" autocomplete="nickname" aria-label="Novo nome" required />
  <div><BadgePicker id="dialogBadges" label="Emblema" bind:badge bind:photo /></div>
  <div class="row"><button value="" formnovalidate>Cancelar</button><button value="ok" class="primary">Salvar</button></div>
</Dialog>
<Dialog id="personDialog" title={chosen?.name ?? ""} bind:this={person}>
  <button value="passHost">Passar o comando da festa</button>
  <button value="kick">Tirar da festa</button>
  <button value="" class="quiet">Voltar</button>
</Dialog>
<Dialog id="duetDialog" title="Cantar com quem?" bind:this={duet}>
  <div id="duetList" class="list">{#each party.here.filter((p) => p.id !== party.me) as p (p.id)}<button value={p.id}>{p.name}</button>{/each}</div>
  {#if party.here.length > 2}<button id="drawPartner" value={DRAW} data-icon="dice">Sortear alguém</button>{/if}
  <button value="" class="quiet">Voltar</button>
</Dialog>
<Dialog id="sureDialog" title={question.title} bind:this={sure}>
  <p id="sureText">{question.text}</p>
  <div class="row"><button value="">Voltar</button><button value="ok" class="primary" id="sureYes">{question.yes}</button></div>
</Dialog>
