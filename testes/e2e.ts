// Festa completa em um Chrome de verdade. Rodar: bun run e2e  (ou: bun testes/e2e.ts festa)
import { ambiente } from "./apoio";

const FOTOS = process.env.FOTOS ?? "/tmp/oktavo-e2e";
const BUNNY = "YE7VzlLtp-4", BUNNY60 = "aqz-KE-bpKQ", SINTEL = "eRsGyueVLvQ", STEEL = "R6MlUcmOul8"; // curtas livres da Blender

const cenarios: Record<string, () => Promise<void>> = {
  async festa() {
    const t = await ambiente("festa", 4391, FOTOS);
    await t.rodar(async () => {
      const inicio = await t.pagina("início", { width: 1280, height: 800 }, false);
      await inicio.goto(t.base);
      await t.foto(inicio, "00-inicio");
      const { p: tv, codigo } = await t.tv();
      await t.foto(tv, "01-tv-espera");
      const ana = await t.pessoa("Ana", codigo), bia = await t.pessoa("Bia", codigo);
      for (const nome of ["Ana", "Bia"]) await tv.locator("#presentes li").getByText(nome, { exact: true }).waitFor();
      t.ok(true, "duas pessoas entram pelo código");
      await t.pedir(ana, BUNNY);
      await t.texto(tv, "#cantor", "Ana");
      await t.pedir(bia, SINTEL);
      await t.foto(ana, "02-celular-sua-vez");
      await t.foto(tv, "03-tv-chamada");
      await ana.click("#comecar");
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      t.ok(true, "um toque liga o microfone, começa e a voz chega à TV");
      await t.aba(bia, "Palco");
      for (const nome of ["Fogo", "Amei", "Bis"]) { await bia.getByRole("button", { name: nome }).click(); await Bun.sleep(280); }
      await tv.locator(".voa").first().waitFor({ state: "attached" });
      await t.foto(tv, "04-tv-cantando");
      await t.foto(ana, "05-celular-no-palco");
      await t.foto(bia, "06-celular-plateia");
      await t.irAoFim(tv);
      await bia.locator("#votar").waitFor();
      await t.foto(bia, "07-celular-votar");
      await t.foto(tv, "08-tv-votacao");
      await bia.getByRole("button", { name: "Nota 4" }).click();
      await t.texto(tv, "#revelaNota", "4,0");
      await Bun.sleep(600);
      await t.foto(tv, "09-tv-nota");
      t.ok(true, "a música acaba, a plateia vota e a TV revela a nota");
      await t.texto(bia, "#cantor", "Você");
      t.ok(!(await ana.locator("body.no-palco").count()), "o palco passa para a próxima e o microfone da Ana fecha");
    });
  },
  async anfitriao() {
    const t = await ambiente("anfitriao", 4392, FOTOS);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.pessoa("Ana", codigo), bia = await t.pessoa("Bia", codigo), caio = await t.pessoa("Caio", codigo, { width: 320, height: 568 });
      await t.pedir(ana, BUNNY);
      for (const v of [BUNNY60, SINTEL, STEEL]) await t.pedir(bia, v);
      await t.aba(bia, "Fila");
      const antes = await bia.locator("#fila .duas").allTextContents();
      await bia.getByRole("button", { name: /^Cantar .* antes$/ }).first().click();
      await bia.waitForFunction((x) => document.querySelector("#fila .duas")?.textContent === x, antes[1]);
      await t.foto(bia, "01-celular-fila");
      t.ok(true, "a pessoa muda a ordem das próprias músicas");
      await t.aba(bia, "Musicas");
      await t.foto(bia, "02-celular-musicas");
      await bia.fill("#q", `https://youtu.be/${SINTEL}`);
      await bia.click("#buscar");
      await t.texto(bia, "#aviso", "Você já pediu essa música");
      t.ok(true, "pedido repetido é recusado com explicação");
      await ana.click("#comecar");
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      await t.irAoFim(tv);
      await bia.locator("#votar").waitFor({ state: "attached" });
      await t.aba(bia, "Palco");
      await bia.getByRole("button", { name: "Nota 5" }).click();
      await caio.getByRole("button", { name: "Nota 4" }).click();
      await t.texto(tv, "#revelaNota", "4,5");
      await t.aba(caio, "Musicas");
      await t.texto(caio, "#cantadas", /./);
      await t.foto(caio, "03-celular-pequeno-musicas");
      t.ok(true, "o que já foi cantado vira sugestão");
      await t.aba(ana, "Fila");
      await t.foto(ana, "04-celular-anfitria");
      await ana.getByRole("button", { name: "Opções para Bia" }).click();
      await t.foto(ana, "05-dialogo-pessoa");
      await ana.getByRole("button", { name: "Tirar da festa" }).click();
      await ana.locator("#dCertezaSim").click();
      await t.texto(bia, "#sumiuTitulo", "retirado");
      await t.texto(ana, "#fila", "Ninguém na fila");
      t.ok(true, "a anfitriã tira alguém, e as músicas dessa pessoa saem");
      await ana.getByRole("button", { name: "Opções para Caio" }).click();
      await ana.getByRole("button", { name: "Passar o comando" }).click();
      await t.aba(caio, "Fila");
      await caio.click("#encerrar");
      await t.foto(caio, "06-dialogo-encerrar");
      await caio.click("#dCertezaSim");
      await tv.locator("#resumo").waitFor();
      await caio.locator("#resumo").waitFor();
      await Bun.sleep(4500);
      await t.foto(tv, "07-tv-resumo");
      await t.foto(caio, "08-celular-resumo");
      t.ok(true, "o comando passa adiante e o novo anfitrião encerra a festa com resumo");
      await ana.click("#mudarNome");
      await ana.fill("#novoNome", "Aninha");
      await ana.getByRole("button", { name: "Salvar" }).click();
      await t.aba(caio, "Fila");
      await t.texto(caio, "#pessoas", "Aninha");
      await ana.click("#sair");
      await ana.click("#dCertezaSim");
      await t.texto(ana, "#sumiuTitulo", "Até a próxima");
      t.ok(true, "trocar o nome e sair");
      for (const [width, height] of [[320, 568], [390, 844], [844, 390], [820, 1180], [1280, 800]] as const) {
        await caio.setViewportSize({ width, height });
        t.ok((await caio.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `sem rolagem lateral em ${width}×${height}`);
      }
    });
  },
  async dueto() {
    const t = await ambiente("dueto", 4388, FOTOS);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv();
      const ana = await t.pessoa("Ana", codigo), bia = await t.pessoa("Bia", codigo, { width: 320, height: 568 }), caio = await t.pessoa("Caio", codigo);
      const vozes = () => tv.evaluate(() => (window as any).oktavo().niveis.filter((n: number) => n > 0.005).length as number);
      await t.pedir(ana, BUNNY);
      await t.aba(ana, "Palco");
      await ana.click("#chamarPar");
      await t.foto(ana, "01-celular-com-quem");
      await ana.locator("#dParLista").getByRole("button", { name: "Bia" }).click();
      await bia.locator("#convite").waitFor();
      await Bun.sleep(300);
      await t.foto(bia, "02-celular-convite");
      await t.foto(tv, "03-tv-convite");
      t.ok(!(await caio.locator("#convite").isVisible()), "o convite aparece só para quem foi chamado");
      await bia.click("#conviteSim");
      await t.texto(tv, "#cantor", "Ana e Bia");
      await t.texto(bia, "#cantor", "Você e Ana");
      await t.foto(tv, "04-tv-dupla");
      t.ok(true, "aceitar forma a dupla na TV e nos celulares");
      await ana.click("#comecar");
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      await bia.locator("#comecar, #mic").locator("visible=true").first().click();
      await t.texto(bia, "#situacaoMic", /A TV está te ouvindo/);
      await tv.waitForFunction(() => (window as any).oktavo().niveis.filter((n: number) => n > 0.005).length === 2);
      await Bun.sleep(500);
      t.ok((await vozes()) === 2, "as duas vozes saem juntas na TV");
      await t.foto(tv, "05-tv-dueto");
      await t.foto(bia, "06-celular-dueto");
      await ana.evaluate(() => { (window as any).__tom.gain.value = 0; });
      await tv.waitForFunction(() => (window as any).oktavo().niveis.filter((n: number) => n > 0.005).length === 1);
      t.ok(true, "uma pessoa calada não corta a voz da outra");
      await t.irAoFim(tv);
      await caio.locator("#votar").waitFor();
      t.ok(!(await bia.locator("#votar").isVisible()) && !(await ana.locator("#votar").isVisible()), "a dupla não vota em si mesma");
      await caio.getByRole("button", { name: "Nota 5" }).click();
      await t.texto(tv, "#revelaNota", "5,0");
      await Bun.sleep(600);
      await t.foto(tv, "07-tv-nota");
      // Convite na fila, recusado e depois desfeito por quem aceitou.
      await t.pedir(caio, SINTEL);
      await t.pedir(ana, STEEL);
      await t.aba(ana, "Fila");
      await ana.locator("#fila").getByRole("button", { name: /^Chamar para dueto/ }).click();
      await ana.locator("#dParLista").getByRole("button", { name: "Bia" }).click();
      await bia.click("#conviteNao");
      await t.texto(ana, "#fila", "Chamar para dueto");
      await ana.locator("#fila").getByRole("button", { name: /^Chamar para dueto/ }).click();
      await ana.locator("#dParLista").getByRole("button", { name: "Bia" }).click();
      await bia.click("#conviteSim");
      await t.aba(bia, "Fila");
      await t.texto(bia, "#fila", "Você e Ana");
      await t.foto(ana, "08-celular-fila-dupla");
      await t.foto(bia, "09-celular-fila-par");
      await bia.getByRole("button", { name: /^Sair do dueto/ }).click();
      await t.texto(ana, "#fila", "Chamar para dueto");
      t.ok(true, "recusar e desistir devolvem a música a quem pediu");
    });
  },
  async casas() {
    const t = await ambiente("casas", 4387, FOTOS);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.pessoa("Ana", codigo), bia = await t.pessoa("Bia", codigo, undefined, true);
      const abrir = bia.locator("#abrirPalco, #entrarPalco, #ativarSom").locator("visible=true");
      if (await abrir.count()) await abrir.first().click();
      await t.pedir(ana, BUNNY);
      await t.aba(ana, "Palco");
      await ana.click("#chamarPar");
      await ana.locator("#dParLista").getByRole("button", { name: "Bia" }).click();
      await bia.click("#conviteSim");
      await t.texto(tv, "#cantor", "Ana e Bia");
      await ana.click("#comecar");
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      await bia.locator("#comecar, #mic").locator("visible=true").first().click();
      await tv.waitForFunction(() => (window as any).oktavo().niveis.filter((n: number) => n > 0.005).length === 2);
      t.ok(true, "a TV da Ana recebe as duas vozes");
      await Bun.sleep(5000);
      const la = await bia.evaluate(() => (window as any).oktavo());
      console.log("    celular da Bia:", JSON.stringify(la).slice(0, 700));
      await t.foto(bia, "01-celular-longe-dueto");
      const [a, b] = await Promise.all([tv, bia].map((p) => p.evaluate(() => (window as any).__player.getCurrentTime() - performance.timeOrigin / 1000 - performance.now() / 1000)));
      console.log("    diferença da música entre as casas:", Math.round((b! - a!) * 1000), "ms");
      t.ok(Math.abs(b! - a!) < 0.04, "as duas casas cantam com a música no mesmo ponto");
    });
  },
  async versoes() {
    const t = await ambiente("versoes", 4413, FOTOS);
    await t.rodar(async () => {
      const { codigo } = await t.tv({ width: 1280, height: 720 });
      const p = await t.pagina("Ana", { width: 390, height: 844 });
      // Como no iPhone que não entrava: o navegador ainda guarda um comum.js de uma versão anterior.
      await p.route((u) => u.pathname === "/comum.js", (r) => r.fulfill({ contentType: "text/javascript", body: "export const velho = 1;" }));
      const pedidos: string[] = []; p.on("request", (r) => pedidos.push(new URL(r.url()).pathname));
      await p.goto(`${t.base}/s/${codigo}?t=tv`);
      await p.fill("#nome", "Ana"); await p.click("#porta .forte"); await p.locator("#dentro").waitFor();
      t.ok(true, "uma cópia antiga guardada não impede a entrada");
      const soltos = pedidos.filter((x) => /\.(js|css|svg)$/.test(x) && !x.startsWith("/v/"));
      const q = await (await p.context().newPage());
      await q.route((u) => u.pathname.endsWith("/mic.js"), (r) => r.fulfill({ contentType: "text/javascript", body: "export const velho = 1;" }));
      await q.goto(`${t.base}/s/${codigo}?t=tv`);
      await q.getByRole("button", { name: "Recarregar" }).waitFor({ timeout: 12_000 });
      t.ok(true, "se a página não ligar, ela avisa e oferece recarregar");
      t.ok(!soltos.length, `todo arquivo da página vem da mesma versão ${soltos.join(" ")}`);
    });
  },
  async foto() {
    const t = await ambiente("foto", 4412, FOTOS);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.pagina("Ana", { width: 390, height: 844 });
      await ana.goto(`${t.base}/s/${codigo}?t=tv`);
      // Uma foto grande e deitada, como a de um celular.
      const png = await ana.evaluate(() => { const c = Object.assign(document.createElement("canvas"), { width: 3000, height: 2000 }), x = c.getContext("2d")!; x.fillStyle = "#3b7"; x.fillRect(0, 0, 3000, 2000); x.fillStyle = "#fc9"; x.beginPath(); x.arc(1500, 900, 500, 0, 7); x.fill(); return c.toDataURL("image/png").split(",")[1]!; });
      await ana.setInputFiles("#arquivoFoto", { name: "eu.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
      await ana.locator("#seloPorta img").waitFor();
      await t.foto(ana, "01-celular-porta");
      await ana.fill("#nome", "Ana"); await ana.click("#porta .forte");
      const carregou = (p: typeof ana, onde: string) => p.waitForFunction((s) => { const i = document.querySelector<HTMLImageElement>(s); return i?.complete && i.naturalWidth === 320; }, `${onde} img`);
      await carregou(tv, "#presentes .selo");
      t.ok(true, "a foto escolhida na entrada aparece na TV");
      await t.foto(tv, "02-tv-sala");
      await t.pedir(ana, BUNNY);
      await carregou(tv, "#selosPalco");
      await Bun.sleep(1500); await t.foto(tv, "03-tv-chamada");
      t.ok(true, "a foto entra em cena com quem canta");
      const url = await tv.locator("#presentes img, #selosPalco img").first().getAttribute("src");
      const manda = (chave: string, corpo: string) => fetch(`${t.base}/foto/${codigo}`, { method: "PUT", headers: { "x-chave": chave }, body: corpo }).then((r) => r.status);
      t.ok((await manda("x".repeat(32), "oi")) === 403 && (await manda(await ana.evaluate(() => localStorage.getItem("oktavo.token")!), "<script>")) === 415, "só quem está na festa manda foto, e só foto");
      await t.aba(ana, "Fila"); await ana.click("#mudarNome"); await t.foto(ana, "04-celular-trocar");
      await ana.locator("#dNome .tirarFoto").click(); await ana.locator("#dNome [value=ok]").click();
      await tv.waitForFunction(() => !document.querySelector("#selosPalco img"));
      t.ok((await fetch(t.base + url)).status === 404, "tirar a foto volta ao emblema e apaga o arquivo");
    });
  },
  async nota() {
    const t = await ambiente("nota", 4411, FOTOS);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.pessoa("Ana", codigo), bia = await t.pessoa("Bia", codigo);
      await t.pedir(ana, BUNNY);
      for (const v of [SINTEL, STEEL]) await t.pedir(bia, v);
      for (const p of [ana, bia]) await t.aba(p, "Palco");
      const vota = async (p: typeof ana) => { await t.irAoFim(tv); await p.getByRole("button", { name: "Nota 5" }).click(); await tv.locator("#revela").waitFor(); };
      await ana.click("#semMic");
      await tv.waitForFunction(() => document.body.dataset.fase === "cantando");
      await vota(bia);
      await bia.locator("#semMic").waitFor();
      t.ok(!(await tv.locator("#chamada").isVisible()), "o próximo espera a nota sair da tela");
      await tv.locator("#chamada").waitFor();
      t.ok(!(await tv.locator("#revela").isVisible()) && (await tv.evaluate(() => document.body.dataset.fase)) === "chamada", "depois da nota, a cortina fecha e o próximo entra em cena");
      await bia.click("#semMic");
      await tv.waitForFunction(() => document.body.dataset.fase === "cantando");
      await vota(ana);
      await bia.click("#semMic");
      await tv.waitForFunction(() => document.body.dataset.fase === "cantando");
      t.ok(!(await tv.locator("#revela").isVisible()), "quem começa logo não tem a música coberta pela nota");
    });
  },
  async reinicio() {
    const t = await ambiente("reinicio", 4393, FOTOS);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv();
      const ana = await t.pessoa("Ana", codigo), bia = await t.pessoa("Bia", codigo);
      await t.pedir(ana, BUNNY);
      await ana.click("#comecar");
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      await Bun.sleep(1500);
      const pos = () => tv.evaluate(() => (window as any).oktavo().pos as number);
      const antes = await pos();
      await t.derrubar();
      await tv.locator("#caiu").waitFor();
      await t.foto(bia, "01-celular-sem-conexao");
      t.ok(true, "a queda aparece na tela");
      await t.subir();
      await tv.locator("#caiu").waitFor({ state: "hidden" });
      await bia.locator("#caiu").waitFor({ state: "hidden" });
      await t.texto(bia, "#cantor", "Ana");
      t.ok((await pos()) > antes, "a música seguiu tocando durante a queda");
      await ana.waitForFunction(() => (window as any).oktavo().pares.includes("connected"));
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      t.ok(true, "a festa e a voz voltam sozinhas");
      await tv.reload();
      await tv.waitForFunction(() => (window as any).oktavo?.()?.pos > 1);
      t.ok(true, "recarregar a TV no meio da música volta sozinha, de onde estava");
    });
  },
  /** O navegador da TV bloqueia o som depois de recarregar: a tela segue e pede um toque. Rodar com SOM_BLOQUEADO=1. */
  async somBloqueado() {
    const t = await ambiente("som-bloqueado", 4397, FOTOS);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.pessoa("Ana", codigo);
      await t.pedir(ana, BUNNY60);
      await t.aba(ana, "Palco");
      await ana.click("#comecar");
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      const ctx = tv.context(), guardado = await tv.evaluate(() => sessionStorage.getItem("oktavo.tv")!);
      await tv.close();
      const nova = await ctx.newPage(); // aba nova: sem nenhum toque nela
      // Consultar a página pelo Playwright conta como toque; por isso ela mesma anota como estava.
      await nova.addInitScript((g) => {
        sessionStorage.setItem("oktavo.tv", g);
        setTimeout(() => ((window as any).__antes = { toque: navigator.userActivation.hasBeenActive, mudo: (window as any).__player?.mudo, som: (window as any).oktavo().saida, pos: (window as any).oktavo().pos, pede: !document.getElementById("travou")!.hidden }), 4000);
      }, guardado);
      await nova.goto(`${t.base}/tv`);
      await Bun.sleep(4300);
      const a = await nova.evaluate(() => (window as any).__antes);
      t.ok(!a.toque && a.mudo && a.som === "suspended" && a.pos > 1 && a.pede, `sem permissão de som, o vídeo volta mudo e a tela pede um toque ${JSON.stringify(a)}`);
      await t.foto(nova, "tv-pede-toque");
      await nova.keyboard.press("Enter");
      await nova.locator("#travou").waitFor({ state: "hidden" });
      await nova.waitForFunction(() => (window as any).oktavo().saida === "running" && !(window as any).__player.mudo);
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      t.ok(true, "uma tecla do controle liga o som e a voz");
    });
  },
  async recarregar() {
    const t = await ambiente("recarregar", 4396, FOTOS);
    await t.rodar(async () => {
      const { p: tv, codigo } = await t.tv();
      const ana = await t.pessoa("Ana", codigo), bia = await t.pessoa("Bia", codigo), caio = await t.pessoa("Caio", codigo, undefined, true);
      await tv.reload();
      await tv.locator("#espera").waitFor();
      t.ok((await tv.locator("#espera .sigla").textContent()) === codigo, "TV recarregada na espera volta à mesma sala, sem toque");
      await t.pedir(ana, BUNNY60);
      await ana.reload();
      await t.texto(ana, "#cantor", "Você");
      t.ok(await ana.locator("#comecar").isVisible(), "recarregar na contagem não perde a vez");
      await ana.click("#comecar");
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      await bia.click("[data-aba=Palco]");
      await bia.click("#acender");
      await bia.locator("#lanterna").waitFor();
      await tv.locator("#luzes i").waitFor({ state: "attached" });
      await Bun.sleep(1500);
      const pos = (p: typeof tv) => p.evaluate(() => (window as any).oktavo?.()?.pos as number);
      const antes = await pos(tv);
      await Promise.all([ana.reload(), bia.reload()]);
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      t.ok(await ana.locator("body.no-palco").count(), "quem canta recarrega e volta ao palco com o microfone aberto");
      await bia.locator("#lanterna").waitFor();
      t.ok((await tv.locator("#luzes i:not(.apaga)").count()) === 1, "a luz de quem recarregou continua acesa");
      await tv.reload();
      await tv.waitForFunction((x) => (window as any).oktavo?.()?.pos > x, antes);
      t.ok((await pos(tv)) < antes + 25, "a TV volta à música no ponto certo");
      await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
      t.ok(true, "a voz volta à TV recarregada");
      await caio.reload();
      await caio.waitForFunction((x) => (window as any).oktavo?.()?.pos > x, antes);
      await Bun.sleep(3500);
      const [a, b] = await Promise.all([pos(tv), pos(caio)]);
      t.ok(Math.abs(a - b) < 0.4, `quem está longe recarrega e volta em sincronia (${Math.round((b - a) * 1000)} ms)`);
      await t.irAoFim(tv);
      await bia.locator("#votar").waitFor();
      await bia.getByRole("button", { name: "Nota 5" }).click();
      await bia.reload();
      await bia.locator("#notas [aria-pressed=true]").waitFor();
      await Promise.all([caio.reload()]);
      await caio.getByRole("button", { name: "Nota 4" }).click();
      await t.texto(tv, "#revelaNota", "4,5");
      t.ok(true, "recarregar na votação mantém o voto e a chance de votar");
      const ctx = ana.context();
      await ana.close();
      const outra = await ctx.newPage();
      await outra.goto(t.base);
      await outra.click("#voltar");
      await t.texto(outra, "#cartazTexto", "4,5");
      t.ok(true, "fechar a aba e voltar pelo início leva à mesma festa");
      const ctv = tv.context();
      await tv.close();
      const tv2 = await ctv.newPage();
      await tv2.goto(`${t.base}/tv`);
      await t.texto(tv2, "#abrir", codigo);
      await t.foto(tv2, "tv-voltar");
      await tv2.click("#abrir");
      await tv2.locator("#espera").waitFor();
      t.ok((await tv2.locator("#espera .sigla").textContent()) === codigo, "a TV fechada oferece voltar para a festa");
    });
  },
};
const quais = process.argv[2] ? [process.argv[2]] : Object.keys(cenarios).filter((q) => q !== "somBloqueado");
await Promise.all(quais.map((q) => cenarios[q]!()));
