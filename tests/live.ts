// Voice, duet and reloads on a published address, with simulated sound. Run: ADDRESS=https://… bun tests/live.ts
import { chromium, type Page } from "playwright-core";
import { HEARD } from "./support";

const base = process.env.ADDRESS!;
const chrome = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
const errors: string[] = [];
async function open(path: string, phone: boolean) {
  const ctx = await chrome.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } });
  ctx.setDefaultTimeout(20_000);
  await ctx.addInitScript(() => {
    if (!navigator.mediaDevices) return;
    navigator.mediaDevices.getUserMedia = async () => {
      const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(), d = a.createMediaStreamDestination();
      o.type = "sawtooth"; g.gain.value = 0.05; o.connect(g).connect(d); o.start(); await a.resume();
      return d.stream;
    };
  });
  const p = await ctx.newPage();
  p.on("console", (m) => { if (m.type() === "error" && m.location().url.startsWith(base)) errors.push(m.text()); });
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(base + path);
  return p;
}
const metrics = (p: Page) => p.evaluate(() => (window as any).oktavo());
const heard = (p: Page) => p.locator("#micStatus").filter({ hasText: HEARD }).waitFor();
const step = (x: string) => console.log("ok ", x);
try {
  const tv = await open("/tv", false);
  await tv.click("#open");
  await tv.locator("#idle").waitFor();
  const code = (await tv.locator("#idle .code").textContent())!;
  step("the stage opens");
  const [ana, bia, caio] = (await Promise.all(["Ana", "Bia", "Caio"].map(async (name) => {
    const p = await open(`/s/${code}?t=tv`, true);
    await p.fill("#name", name);
    await p.click("#door .primary");
    await p.locator("#inside").waitFor();
    return p;
  }))) as [Page, Page, Page];
  await ana.click("[data-tab=Songs]");
  await ana.fill("#q", "https://youtu.be/aqz-KE-bpKQ");
  await ana.click("#search");
  await tv.locator("#singer").filter({ hasText: "Ana" }).waitFor();
  await ana.click("#callPartner");
  await ana.locator("#duetList").getByRole("button", { name: "Bia" }).click();
  await bia.click("#inviteYes");
  await tv.locator("#singer").filter({ hasText: "Ana e Bia" }).waitFor();
  await ana.click("#start");
  await heard(ana);
  await bia.locator("#start, #mic").locator("visible=true").first().click();
  await tv.waitForFunction(() => (window as any).oktavo().levels.filter((n: number) => n > 0.005).length === 2);
  step("duet: both voices on the TV");
  await tv.waitForFunction(() => (window as any).oktavo().position > 1);
  console.log("   ", JSON.stringify(await metrics(tv)).slice(0, 400));
  await caio.click("#raise");
  await tv.locator("#lights i").waitFor({ state: "attached" });
  step("the audience light shows on the TV");
  const before = (await metrics(tv)).position;
  await Promise.all([ana.reload(), caio.reload()]);
  await heard(ana);
  await caio.locator("#lantern").waitFor();
  await tv.reload();
  await tv.waitForFunction((x) => (window as any).oktavo?.()?.position > x, before);
  await heard(ana);
  step("reloading phones and TV mid-song: voice, light and video come back alone");
  await ana.click("#skip");
  await ana.click("#skip");
  await ana.locator("#goToSongs, #vote").first().waitFor({ state: "attached" }).catch(() => {});
  if (errors.length) throw new Error(`console errors: ${errors.join(" | ")}`);
  step("no console errors, with the security policy on");
} catch (e) {
  console.log("FAILED", String(e).slice(0, 400), errors);
  process.exitCode = 1;
} finally { await chrome.close(); }
