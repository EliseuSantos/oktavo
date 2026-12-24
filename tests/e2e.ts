// A whole party in a real Chrome. Run: bun run e2e  (or: bun tests/e2e.ts party)
import { environment, HEARD } from "./support";

const SHOTS = process.env.SHOTS ?? "/tmp/oktavo-e2e";
const BUNNY = "YE7VzlLtp-4", BUNNY60 = "aqz-KE-bpKQ", SINTEL = "eRsGyueVLvQ", STEEL = "R6MlUcmOul8"; // free Blender shorts

const scenarios: Record<string, () => Promise<void>> = {
  async party() {
    const t = await environment("party", 4391, SHOTS);
    await t.run(async () => {
      const home = await t.page("home", { width: 1280, height: 800 }, false);
      await home.goto(t.base);
      await t.shot(home, "00-home");
      const { p: tv, code } = await t.tv();
      await t.shot(tv, "01-tv-lobby");
      const ana = await t.person("Ana", code), bia = await t.person("Bia", code);
      for (const name of ["Ana", "Bia"]) await tv.locator("#crowd li").getByText(name, { exact: true }).waitFor();
      t.ok(true, "two people join with the code");
      await t.request(ana, BUNNY);
      await t.text(tv, "#singer", "Ana");
      await t.request(bia, SINTEL);
      await t.shot(ana, "02-phone-your-turn");
      await t.shot(tv, "03-tv-calling");
      await ana.click("#start");
      await t.text(ana, "#micStatus", HEARD);
      t.ok(true, "one tap opens the microphone, starts, and the voice reaches the TV");
      await t.tab(bia, "Stage");
      for (const name of ["Fogo", "Amei", "Bis"]) { await bia.getByRole("button", { name: name }).click(); await Bun.sleep(280); }
      await tv.locator(".floating").first().waitFor({ state: "attached" });
      await t.shot(tv, "04-tv-singing");
      await t.shot(ana, "05-phone-on-stage");
      await t.shot(bia, "06-phone-audience");
      await Bun.sleep(4500);
      const said = await (await fetch(`${t.base}/api/diagnostics/${code}`, { headers: { "x-diagnostics-key": "test-key" } })).json() as string[];
      t.ok(said.some((l) => l.includes('"what":"live"') && l.startsWith("", 9) && l.includes("screen")) && said.some((l) => l.includes('"what":"mic"')), `while someone sings, the screen and the phone report what they measure (${said.length} lines)`);
      t.ok((await fetch(`${t.base}/api/diagnostics/${code}`)).status === 404, "and nobody reads that without the key");
      await t.toEnd(tv);
      await bia.locator("#vote").waitFor();
      await t.shot(bia, "07-phone-voting");
      await t.shot(tv, "08-tv-voting");
      await bia.getByRole("button", { name: "Nota 4" }).click();
      await t.text(tv, "#revealScore", "4,0");
      await Bun.sleep(600);
      await t.shot(tv, "09-tv-score");
      t.ok(true, "the song ends, the audience votes and the TV reveals the score");
      await t.text(bia, "#singer", "Você");
      t.ok(!(await ana.locator("body.on-stage").count()), "the stage goes to the next person and the microphone closes");
    });
  },
  async host() {
    const t = await environment("host", 4392, SHOTS);
    await t.run(async () => {
      const { p: tv, code } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.person("Ana", code), bia = await t.person("Bia", code), caio = await t.person("Caio", code, { width: 320, height: 568 });
      await t.request(ana, BUNNY);
      for (const v of [BUNNY60, SINTEL, STEEL]) await t.request(bia, v);
      await t.tab(bia, "Queue");
      const before = await bia.locator("#queue .two-lines").allTextContents();
      await bia.getByRole("button", { name: /^Cantar .* antes$/ }).first().click();
      await bia.waitForFunction((x) => document.querySelector("#queue .two-lines")?.textContent === x, before[1]);
      await t.shot(bia, "01-phone-queue");
      t.ok(true, "people reorder their own songs");
      await t.tab(bia, "Songs");
      await t.shot(bia, "02-phone-songs");
      await bia.fill("#q", `https://youtu.be/${SINTEL}`);
      await bia.click("#search");
      await t.text(bia, "#toast", "Você já pediu essa música");
      t.ok(true, "a repeated request is refused with an explanation");
      await ana.click("#start");
      await t.text(ana, "#micStatus", HEARD);
      await t.toEnd(tv);
      await bia.locator("#vote").waitFor({ state: "attached" });
      await t.tab(bia, "Stage");
      await bia.getByRole("button", { name: "Nota 5" }).click();
      await caio.getByRole("button", { name: "Nota 4" }).click();
      await t.text(tv, "#revealScore", "4,5");
      await t.tab(caio, "Songs");
      await t.text(caio, "#sung", /./);
      await t.shot(caio, "03-phone-small-songs");
      t.ok(true, "what was already sung becomes a suggestion");
      await t.tab(ana, "Queue");
      await t.shot(ana, "04-phone-host");
      await ana.getByRole("button", { name: "Opções para Bia" }).click();
      await t.shot(ana, "05-dialog-person");
      await ana.getByRole("button", { name: "Tirar da festa" }).click();
      await ana.locator("#sureYes").click();
      await t.text(bia, "#goneTitle", "retirado");
      await t.text(ana, "#queue", "Ninguém na fila");
      t.ok(true, "the host removes someone, and their songs leave too");
      await ana.getByRole("button", { name: "Opções para Caio" }).click();
      await ana.getByRole("button", { name: "Passar o comando" }).click();
      await t.tab(caio, "Queue");
      await caio.click("#end");
      await t.shot(caio, "06-dialog-end");
      await caio.click("#sureYes");
      await tv.locator("#summary").waitFor();
      await caio.locator("#summary").waitFor();
      await Bun.sleep(4500);
      await t.shot(tv, "07-tv-summary");
      await t.shot(caio, "08-phone-summary");
      t.ok(true, "the host role moves on and the new host ends the party with a summary");
      await ana.click("#editProfile");
      await ana.fill("#newName", "Aninha");
      await ana.getByRole("button", { name: "Salvar" }).click();
      await t.tab(caio, "Queue");
      await t.text(caio, "#people", "Aninha");
      await ana.click("#leave");
      await ana.click("#sureYes");
      await t.text(ana, "#goneTitle", "Até a próxima");
      t.ok(true, "changing the name and leaving");
      for (const [width, height] of [[320, 568], [390, 844], [844, 390], [820, 1180], [1280, 800]] as const) {
        await caio.setViewportSize({ width, height });
        t.ok((await caio.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `no sideways scrolling at ${width}×${height}`);
      }
    });
  },
  async duet() {
    const t = await environment("duet", 4388, SHOTS);
    await t.run(async () => {
      const { p: tv, code } = await t.tv();
      const ana = await t.person("Ana", code), bia = await t.person("Bia", code, { width: 320, height: 568 }), caio = await t.person("Caio", code);
      const voices = () => tv.evaluate(() => (window as any).oktavo().levels.filter((n: number) => n > 0.005).length as number);
      await t.request(ana, BUNNY);
      await t.tab(ana, "Stage");
      await ana.click("#callPartner");
      await t.shot(ana, "01-phone-with-whom");
      await ana.locator("#duetList").getByRole("button", { name: "Bia" }).click();
      await bia.locator("#invite").waitFor();
      await Bun.sleep(300);
      await t.shot(bia, "02-phone-invite");
      await t.shot(tv, "03-tv-invite");
      t.ok(!(await caio.locator("#invite").isVisible()), "the invitation shows only to whoever was called");
      await bia.click("#inviteYes");
      await t.text(tv, "#singer", "Ana e Bia");
      await t.text(bia, "#singer", "Você e Ana");
      await t.shot(tv, "04-tv-duet");
      t.ok(true, "accepting forms the duet on the TV and phones");
      await ana.click("#start");
      await t.text(ana, "#micStatus", HEARD);
      await bia.locator("#start, #mic").locator("visible=true").first().click();
      await t.text(bia, "#micStatus", HEARD);
      await tv.waitForFunction(() => (window as any).oktavo().levels.filter((n: number) => n > 0.005).length === 2);
      await Bun.sleep(500);
      t.ok((await voices()) === 2, "both voices come out of the TV together");
      await t.shot(tv, "05-tv-duet-singing");
      await t.shot(bia, "06-phone-duet");
      await ana.evaluate(() => { (window as any).__tone.gain.value = 0; });
      await tv.waitForFunction(() => (window as any).oktavo().levels.filter((n: number) => n > 0.005).length === 1);
      t.ok(true, "a silent person does not cut the other voice");
      await t.toEnd(tv);
      await caio.locator("#vote").waitFor();
      t.ok(!(await bia.locator("#vote").isVisible()) && !(await ana.locator("#vote").isVisible()), "the duet does not vote for itself");
      await caio.getByRole("button", { name: "Nota 5" }).click();
      await t.text(tv, "#revealScore", "5,0");
      await Bun.sleep(600);
      await t.shot(tv, "07-tv-score");
      // An invitation in the queue, refused and later undone by whoever accepted.
      await t.request(caio, SINTEL);
      await t.request(ana, STEEL);
      await t.tab(ana, "Queue");
      await ana.locator("#queue").getByRole("button", { name: /^Chamar para dueto/ }).click();
      await ana.locator("#duetList").getByRole("button", { name: "Bia" }).click();
      await bia.click("#inviteNo");
      await t.text(ana, "#queue", "Chamar para dueto");
      await ana.locator("#queue").getByRole("button", { name: /^Chamar para dueto/ }).click();
      await ana.locator("#duetList").getByRole("button", { name: "Bia" }).click();
      await bia.click("#inviteYes");
      await t.tab(bia, "Queue");
      await t.text(bia, "#queue", "Você e Ana");
      await t.shot(ana, "08-phone-queue-duet");
      await t.shot(bia, "09-phone-queue-partner");
      await bia.getByRole("button", { name: /^Sair do dueto/ }).click();
      await t.text(ana, "#queue", "Chamar para dueto");
      t.ok(true, "refusing and giving up return the song to who asked for it");
    });
  },
  async homes() {
    const t = await environment("homes", 4387, SHOTS);
    await t.run(async () => {
      const { p: tv, code } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.person("Ana", code), bia = await t.person("Bia", code, undefined, true);
      await t.request(ana, BUNNY);
      await t.tab(ana, "Stage");
      await ana.click("#callPartner");
      await ana.locator("#duetList").getByRole("button", { name: "Bia" }).click();
      await bia.click("#inviteYes");
      await t.text(tv, "#singer", "Ana e Bia");
      await ana.click("#start");
      await t.text(ana, "#micStatus", HEARD);
      await bia.locator("#start, #mic").locator("visible=true").first().click();
      await tv.waitForFunction(() => (window as any).oktavo().levels.filter((n: number) => n > 0.005).length === 2);
      t.ok(true, "Ana's TV gets both voices");
      await Bun.sleep(5000);
      const there = await bia.evaluate(() => (window as any).oktavo());
      console.log("    Bia's phone:", JSON.stringify(there).slice(0, 700));
      await t.shot(bia, "01-phone-far-duet");
      const [a, b] = await Promise.all([tv, bia].map((p) => p.evaluate(() => (window as any).__player.getCurrentTime() - performance.timeOrigin / 1000 - performance.now() / 1000)));
      console.log("    music difference between homes:", Math.round((b! - a!) * 1000), "ms");
      t.ok(Math.abs(b! - a!) < 0.04, "both homes sing with the music at the same point");
    });
  },
  async stuck() {
    const t = await environment("stuck", 4413, SHOTS);
    await t.run(async () => {
      const { code } = await t.tv({ width: 1280, height: 720 });
      const p = await t.page("Ana", { width: 390, height: 844 }, true), requested: string[] = [];
      p.on("request", (r) => requested.push(new URL(r.url()).pathname));
      await p.goto(`${t.base}/s/${code}?t=tv`);
      await p.locator("#door").waitFor();
      const loose = requested.filter((x) => /\.(js|css|woff2)$/.test(x) && !x.startsWith("/assets/") && x !== "/boot.js");
      t.ok(!loose.length, `every file has an address of its own version ${loose.join(" ")}`);
      const q = await p.context().newPage();
      await q.route((u) => /\/assets\/phone.*\.js$/.test(u.pathname), (r) => r.fulfill({ contentType: "text/javascript", body: "export const old = 1;" }));
      await q.goto(`${t.base}/s/${code}?t=tv`);
      await q.getByRole("button", { name: "Recarregar" }).waitFor({ timeout: 12_000 });
      t.ok(true, "if the page does not start, it says so and offers a reload");
    });
  },
  async photo() {
    const t = await environment("photo", 4412, SHOTS);
    await t.run(async () => {
      const { p: tv, code } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.page("Ana", { width: 390, height: 844 }, true);
      await ana.goto(`${t.base}/s/${code}?t=tv`);
      // A large landscape photo, like a phone's.
      const png = await ana.evaluate(() => { const c = Object.assign(document.createElement("canvas"), { width: 3000, height: 2000 }), x = c.getContext("2d")!; x.fillStyle = "#3b7"; x.fillRect(0, 0, 3000, 2000); x.fillStyle = "#fc9"; x.beginPath(); x.arc(1500, 900, 500, 0, 7); x.fill(); return c.toDataURL("image/png").split(",")[1]!; });
      await ana.setInputFiles("#door input[type=file]", { name: "eu.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
      await ana.locator("#doorBadge img").waitFor();
      await t.shot(ana, "01-phone-door");
      await ana.fill("#name", "Ana"); await ana.click("#door .primary");
      const loaded = (p: typeof ana, where: string) => p.waitForFunction((s) => { const i = document.querySelector<HTMLImageElement>(s); return i?.complete && i.naturalWidth === 320; }, `${where} img`);
      await loaded(tv, "#crowd .badge");
      t.ok(true, "the photo chosen at the door appears on the TV");
      await t.shot(tv, "02-tv-room");
      await t.request(ana, BUNNY);
      await loaded(tv, "#stageBadges");
      await Bun.sleep(1500); await t.shot(tv, "03-tv-calling");
      t.ok(true, "the photo comes on stage with the singer");
      const url = await tv.locator("#crowd img, #stageBadges img").first().getAttribute("src");
      const upload = (key: string, body: string) => fetch(`${t.base}/photos/${code}`, { method: "PUT", headers: { "x-token": key, origin: t.base }, body: body }).then((r) => r.status);
      t.ok((await upload("x".repeat(32), "oi")) >= 400 && (await upload(await ana.evaluate(() => localStorage.getItem("oktavo.token")!), "<script>")) === 415, "only people in the party upload, and only photos");
      await t.tab(ana, "Queue"); await ana.click("#editProfile"); await t.shot(ana, "04-phone-profile");
      await ana.locator("#profileDialog .drop-photo").click(); await ana.locator("#profileDialog [value=ok]").click();
      await tv.waitForFunction(() => !document.querySelector("#stageBadges img"));
      t.ok((await fetch(t.base + url)).status === 404, "removing the photo returns to the badge and deletes the file");
    });
  },
  async nearby() {
    const t = await environment("nearby", 4416, SHOTS);
    await t.run(async () => {
      const { code } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.person("Ana", code);
      const bia = await t.person("Bia", code); // only to reuse a phone-sized page
      await bia.goto(new URL("/", bia.url()).href);
      await t.text(bia, "#nearby", "Palco de Ana");
      await t.text(bia, "#nearby", code);
      await Bun.sleep(1500);
      await t.shot(bia, "01-home-nearby");
      await bia.locator("#nearby a").click();
      await bia.locator("#inside, #door").first().waitFor();
      t.ok(bia.url().includes(`/s/${code}?t=tv`), "a phone on the same network finds the stage on the home page and walks in, in front of the TV");
      await t.tab(ana, "Queue");
      await ana.click("#discoverable");
      await t.text(ana, "#discoverable", "Mostrar o palco na busca");
      await bia.goto(new URL("/", bia.url()).href);
      await t.text(bia, "#nearby", "Nenhum palco aberto por aqui");
      t.ok(true, "the host hides the stage from the search");
      await t.request(ana, BUNNY);
      await t.tab(ana, "Stage");
      await ana.click("#start");
      await t.text(ana, "#micStatus", HEARD);
      await ana.evaluate(() => { (window as any).__tone.gain.value = 0.012; });
      await t.text(ana, "#micStatus", "Segure o celular perto da boca");
      t.ok(true, "a faint voice gets a hint to hold the phone closer");
      await ana.evaluate(() => { (window as any).__tone.gain.value = 0.3; });
      await t.text(ana, "#micStatus", /direto pelo Wi-Fi, em \d+ ms/);
      t.ok(true, "the singer's phone says the voice goes straight over the Wi-Fi, and how late it arrives");
      await t.shot(ana, "02-phone-route");
    });
  },
  async quick() {
    const t = await environment("quick", 4414, SHOTS);
    await t.run(async () => {
      const { code } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.person("Ana", code);
      const first = ana.locator("#quickPicks button").first(), title = (await first.locator("b").textContent())!;
      await first.click();
      await ana.locator("#tabSongs.active").waitFor();
      await ana.locator("#openYouTube, #results").first().waitFor();
      t.ok((await ana.inputValue("#q")).startsWith(title), "one tap on a blank stage goes straight to looking for that song");
      await t.request(ana, BUNNY);
      t.ok(!(await ana.locator("#quickPicks").isVisible()), "with a song on the way, the suggestions leave the stage");
    });
  },
  async prizes() {
    const t = await environment("prizes", 4415, SHOTS);
    await t.run(async () => {
      const { p: tv, code } = await t.tv({ width: 1920, height: 1080 });
      const ana = await t.person("Ana", code), bia = await t.person("Bia", code), caio = await t.person("Caio", code);
      await t.request(ana, BUNNY);
      await t.request(bia, SINTEL);
      for (const p of [ana, bia, caio]) await t.tab(p, "Stage");
      await ana.click("#drawDare");
      const dare = (await ana.locator("#dare").textContent())!.replace("Desafio", "");
      await t.text(tv, "#dare", dare);
      await t.text(bia, "#dare", dare);
      await Bun.sleep(1800);
      await t.shot(tv, "01-tv-dare");
      await t.shot(ana, "02-phone-dare");
      await ana.click("#drawDare");
      await tv.waitForFunction((old) => !document.querySelector("#dare")?.textContent?.includes(old), dare);
      t.ok(true, "the singer draws a dare, everyone sees it, and drawing again changes it");
      await ana.click("#noMic");
      await tv.waitForFunction(() => document.body.dataset.phase === "singing");
      for (let i = 0; i < 3; i++) { await bia.click("[data-reaction=fire]"); await Bun.sleep(300); }
      for (const p of [bia, caio]) await p.click("[data-reaction=encore]");
      await t.text(ana, "#mood", /aplauso|plateia|gostando/);
      await t.toEnd(tv);
      await bia.getByRole("button", { name: "Nota 5" }).click();
      await tv.locator("#jury i.lit").waitFor();
      t.ok((await tv.locator("#jury i").count()) === 2 && (await tv.locator("#jury i.lit").count()) === 1, "the jury on the TV lights up one face per vote");
      await Bun.sleep(700);
      await t.shot(tv, "03-tv-jury");
      await caio.getByRole("button", { name: "Nota 4" }).click();
      await t.text(tv, "#revealApplause", "5 aplausos da plateia, que pediu bis!");
      await Bun.sleep(2600);
      await t.shot(tv, "04-tv-applause");
      t.ok(true, "the score comes with the audience's applause");
      await ana.click("#encore");
      await t.text(ana, "#toast", "Tá na fila");
      await t.tab(ana, "Queue");
      await t.text(ana, "#queue", "Big Buck Bunny");
      t.ok(!(await ana.locator("#encore").count()), "the audience asks for an encore and one tap puts the song back in the queue");
      await ana.getByRole("button", { name: /Chamar para dueto/ }).click();
      await ana.click("#drawPartner");
      await t.text(ana, "#toast", /Convite enviado para (Bia|Caio)/);
      t.ok(true, "the room draws a duet partner");
      await t.tab(ana, "Stage");
      await bia.locator("#noMic").click();
      await tv.waitForFunction(() => document.body.dataset.phase === "singing");
      await t.toEnd(tv);
      await ana.getByRole("button", { name: "Nota 3" }).click();
      await caio.getByRole("button", { name: "Nota 3" }).click();
      await t.tab(ana, "Queue");
      await ana.click("#end");
      await ana.click("#sureYes");
      await t.text(tv, "#awards", "Nota mais alta");
      await t.text(tv, "#awards", "Mais aplaudido");
      await t.tab(caio, "Stage");
      await t.text(caio, "#awards", "Nota mais alta");
      t.ok(await caio.locator("#shareList").isVisible(), "the set list can be sent from the summary");
      await Bun.sleep(4500);
      await t.shot(tv, "05-tv-awards");
      await caio.locator("#awards").scrollIntoViewIfNeeded();
      await t.shot(caio, "06-phone-awards");
      t.ok(true, "the party ends with the night's prizes on the TV and on the phones");
    });
  },
  async score() {
    const t = await environment("score", 4411, SHOTS);
    await t.run(async () => {
      const { p: tv, code } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.person("Ana", code), bia = await t.person("Bia", code);
      await t.request(ana, BUNNY);
      for (const v of [SINTEL, STEEL]) await t.request(bia, v);
      for (const p of [ana, bia]) await t.tab(p, "Stage");
      const vote = async (p: typeof ana) => { await t.toEnd(tv); await p.getByRole("button", { name: "Nota 5" }).click(); await tv.locator("#reveal").waitFor(); };
      await ana.click("#noMic");
      await tv.waitForFunction(() => document.body.dataset.phase === "singing");
      await vote(bia);
      await bia.locator("#noMic").waitFor();
      t.ok(!(await tv.locator("#calling").isVisible()), "the next singer waits for the score to leave the screen");
      await tv.locator("#calling").waitFor();
      t.ok(!(await tv.locator("#reveal").isVisible()) && (await tv.evaluate(() => document.body.dataset.phase)) === "calling", "after the score the curtain closes and the next singer comes on");
      await bia.click("#noMic");
      await tv.waitForFunction(() => document.body.dataset.phase === "singing");
      await vote(ana);
      await bia.click("#noMic");
      await tv.waitForFunction(() => document.body.dataset.phase === "singing");
      t.ok(!(await tv.locator("#reveal").isVisible()), "whoever starts early does not get the song covered by the score");
    });
  },
  async restart() {
    const t = await environment("restart", 4393, SHOTS);
    await t.run(async () => {
      const { p: tv, code } = await t.tv();
      const ana = await t.person("Ana", code), bia = await t.person("Bia", code);
      await t.request(ana, BUNNY);
      await ana.click("#start");
      await t.text(ana, "#micStatus", HEARD);
      await Bun.sleep(1500);
      const position = () => tv.evaluate(() => (window as any).oktavo().position as number);
      const before = await position();
      await t.stop();
      await tv.locator("#offline").waitFor();
      await t.shot(bia, "01-phone-offline");
      t.ok(true, "the outage shows on screen");
      await t.start();
      await tv.locator("#offline").waitFor({ state: "hidden" });
      await bia.locator("#offline").waitFor({ state: "hidden" });
      await t.text(bia, "#singer", "Ana");
      t.ok((await position()) > before, "the song kept playing during the outage");
      await ana.waitForFunction(() => (window as any).oktavo().peers.includes("connected"));
      await t.text(ana, "#micStatus", HEARD);
      t.ok(true, "the party and the voice come back alone");
      await tv.reload();
      await tv.waitForFunction(() => (window as any).oktavo?.()?.position > 1);
      t.ok(true, "reloading the TV mid-song comes back alone, from where it was");
    });
  },
  /** The TV's browser blocks sound after a reload: the screen carries on and asks for a touch. Run with BLOCK_SOUND=1. */
  async blockedSound() {
    const t = await environment("blocked-sound", 4397, SHOTS);
    await t.run(async () => {
      const { p: tv, code } = await t.tv({ width: 1280, height: 720 });
      const ana = await t.person("Ana", code);
      await t.request(ana, BUNNY60);
      await t.tab(ana, "Stage");
      await ana.click("#start");
      await t.text(ana, "#micStatus", HEARD);
      const ctx = tv.context(), saved = await tv.evaluate(() => sessionStorage.getItem("oktavo.tv")!);
      await tv.close();
      const fresh = await ctx.newPage(); // a new tab: never touched
      // Asking the page through Playwright counts as a touch, so it writes down how it was by itself.
      await fresh.addInitScript((g) => {
        sessionStorage.setItem("oktavo.tv", g);
        setTimeout(() => ((window as any).__before = { touched: navigator.userActivation.hasBeenActive, muted: (window as any).__player?.muted, output: (window as any).oktavo().output, position: (window as any).oktavo().position, asks: document.getElementById("blocked") !== null }), 4000);
      }, saved);
      await fresh.goto(`${t.base}/tv`);
      await Bun.sleep(4300);
      const a = await fresh.evaluate(() => (window as any).__before);
      t.ok(!a.touched && a.muted && a.output === "suspended" && a.position > 1 && a.asks, `without permission for sound the video returns muted and the screen asks for a touch ${JSON.stringify(a)}`);
      await t.shot(fresh, "tv-asks-touch");
      await fresh.keyboard.press("Enter");
      await fresh.locator("#blocked").waitFor({ state: "hidden" });
      await fresh.waitForFunction(() => (window as any).oktavo().output === "running" && !(window as any).__player.muted);
      await t.text(ana, "#micStatus", HEARD);
      t.ok(true, "one key on the remote turns on sound and voice");
    });
  },
  async reload() {
    const t = await environment("reload", 4396, SHOTS);
    await t.run(async () => {
      const { p: tv, code } = await t.tv();
      const ana = await t.person("Ana", code), bia = await t.person("Bia", code), caio = await t.person("Caio", code, undefined, true);
      await tv.reload();
      await tv.locator("#idle").waitFor();
      t.ok((await tv.locator("#idle .code").textContent()) === code, "a TV reloaded in the lobby returns to the same room, untouched");
      await t.request(ana, BUNNY60);
      await ana.reload();
      await t.text(ana, "#singer", "Você");
      t.ok(await ana.locator("#start").isVisible(), "reloading during the countdown keeps the turn");
      await ana.click("#start");
      await t.text(ana, "#micStatus", HEARD);
      await bia.click("[data-tab=Stage]");
      await bia.click("#raise");
      await bia.locator("#lantern").waitFor();
      await tv.locator("#lights i").waitFor({ state: "attached" });
      await Bun.sleep(1500);
      const position = (p: typeof tv) => p.evaluate(() => (window as any).oktavo?.()?.position as number);
      const before = await position(tv);
      await Promise.all([ana.reload(), bia.reload()]);
      await t.text(ana, "#micStatus", HEARD);
      t.ok(await ana.locator("body.on-stage").count(), "the singer reloads and returns to the stage with the microphone open");
      await bia.locator("#lantern").waitFor();
      t.ok((await tv.locator("#lights i:not(.fading)").count()) === 1, "the light of whoever reloaded stays on");
      await tv.reload();
      await tv.waitForFunction((x) => (window as any).oktavo?.()?.position > x, before);
      t.ok((await position(tv)) < before + 25, "the TV returns to the song at the right point");
      await t.text(ana, "#micStatus", HEARD);
      t.ok(true, "the voice returns to the reloaded TV");
      await caio.reload();
      await caio.waitForFunction((x) => (window as any).oktavo?.()?.position > x, before);
      await Bun.sleep(3500);
      const [a, b] = await Promise.all([position(tv), position(caio)]);
      t.ok(Math.abs(a - b) < 0.4, `whoever is far reloads and returns in sync (${Math.round((b - a) * 1000)} ms)`);
      await t.toEnd(tv);
      await bia.locator("#vote").waitFor();
      await bia.getByRole("button", { name: "Nota 5" }).click();
      await bia.reload();
      await bia.locator("#scores [aria-pressed=true]").waitFor();
      await Promise.all([caio.reload()]);
      await caio.getByRole("button", { name: "Nota 4" }).click();
      await t.text(tv, "#revealScore", "4,5");
      t.ok(true, "reloading while voting keeps the vote and the chance to vote");
      const ctx = ana.context();
      await ana.close();
      const again = await ctx.newPage();
      await again.goto(t.base);
      await again.click("#return");
      await t.text(again, "#posterText", "4,5");
      t.ok(true, "closing the tab and returning from the home page leads to the same party");
      const tvContext = tv.context();
      await tv.close();
      const tv2 = await tvContext.newPage();
      await tv2.goto(`${t.base}/tv`);
      await t.text(tv2, "#open", code);
      await t.shot(tv2, "tv-return");
      await tv2.click("#open");
      await tv2.locator("#idle").waitFor();
      t.ok((await tv2.locator("#idle .code").textContent()) === code, "a closed TV offers to return to the party");
    });
  },
};
const chosen = process.argv[2] ? [process.argv[2]] : Object.keys(scenarios).filter((q) => q !== "blockedSound");
await Promise.all(chosen.map((q) => scenarios[q]!()));
