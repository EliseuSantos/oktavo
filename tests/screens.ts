// Accessibility (axe, WCAG 2.2 AA), sideways scrolling, cut text and touch targets on each screen and size. Run: bun tests/screens.ts (or only "tv" or "phone", to split in two processes)
import type { Page } from "playwright-core";
import { environment, HEARD } from "./support";

const SHOTS = process.env.SHOTS ?? "/tmp/oktavo-screens";
const axe = await Bun.file("node_modules/axe-core/axe.min.js").text();
const PHONE = [[320, 568], [390, 844], [844, 390], [820, 1180], [1280, 800]] as const;
const TV = [[1280, 720], [1920, 1080], [3840, 2160], [1080, 1920]] as const;
const findings = new Map<string, Set<string>>();
const only = process.argv[2]; // "tv" or "phone"
const t = await environment(only ? `screens-${only}` : "screens", only === "tv" ? 4386 : 4383, SHOTS);
let n = 0;
async function look(p: Page, screen: string, sizes: readonly (readonly [number, number])[], isTv = false) {
  if (only && (only === "tv") !== isTv) return;
  const before = p.viewportSize()!;
  await Bun.sleep(1400); // the curtain and entrances finish before the picture
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await Bun.sleep(!isTv && width >= 900 ? 700 : 120); // on a computer the three sections come in together
    await p.evaluate(axe);
    const r = await p.evaluate(async ({ isTv }) => {
      const a = await (window as any).axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"], resultTypes: ["violations"] });
      const v: string[] = a.violations.flatMap((x: any) => x.nodes.slice(0, 3).map((o: any) => `${x.id} [${x.impact}] ${o.target.join(" ")}${x.id === "color-contrast" ? ` ${o.any[0]?.data?.contrastRatio}` : ""}`));
      const name = (e: Element) => e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}.${e.className} "${e.textContent?.trim().slice(0, 24)}"`;
      const overflow = document.documentElement.scrollWidth - innerWidth;
      if (overflow > 0) v.push(`sideways scrolling of ${overflow}px`);
      if (isTv && document.documentElement.scrollHeight > innerHeight) v.push(`TV scrolls ${document.documentElement.scrollHeight - innerHeight}px`);
      for (const e of document.querySelectorAll("body *")) {
        const b = e.getBoundingClientRect(), s = getComputedStyle(e);
        if (!b.width || s.visibility === "hidden" || s.display === "inline" || (e as any).checkVisibility?.() === false) continue;
        const text = [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim());
        if (text && (e.scrollWidth > e.clientWidth + 1) && s.overflowX !== "visible" && !e.matches(".truncate,.sr-only")) v.push(`cut text ${name(e)}`);
        if (text && b.right > innerWidth + 1) v.push(`off screen ${name(e)}`);
        if (isTv && text && parseFloat(s.fontSize) < Math.min(innerWidth, innerHeight) * 0.018) v.push(`small type on the TV (${s.fontSize}) ${name(e)}`);
        if (!isTv && e.matches("button,input:not([type=range]),a") && Math.max(b.height, e.closest("label")?.getBoundingClientRect().height ?? 0) < 43.5) v.push(`target of ${Math.round(b.height)}px ${name(e)}`);
      }
      return v;
    }, { isTv });
    for (const x of r) (findings.get(`${screen}: ${x}`) ?? findings.set(`${screen}: ${x}`, new Set()).get(`${screen}: ${x}`)!).add(`${width}×${height}`);
    await t.shot(p, `${screen}-${width}x${height}`);
    n++;
  }
  await p.setViewportSize(before);
}
await t.run(async () => {
  const home = await t.page("home", { width: 1280, height: 800 }, false);
  await home.goto(t.base);
  await look(home, "home", PHONE);
  const opening = await t.page("opening", { width: 1280, height: 720 }, false);
  await opening.goto(`${t.base}/tv`);
  await look(opening, "tv-opening", TV, true);
  await opening.close();
  const { p: tv, code } = await t.tv();
  await look(tv, "tv-lobby", TV, true);
  const door = await t.page("port", { width: 390, height: 844 }, true);
  await door.goto(`${t.base}/s/${code}?t=tv`);
  await look(door, "phone-door", PHONE);
  await door.goto(`${t.base}/s/${code}`);
  await look(door, "phone-invited", PHONE); // without the TV's QR it asks where the person is
  const unnamed = await door.locator(".badge-picker button").evaluateAll((b) => b.filter((x) => (x as any).checkVisibility() && !x.ariaLabel).length);
  t.ok(unnamed === 0, "every badge has a name");
  await door.close();
  const ana = await t.person("Ana", code), bia = await t.person("Maria Aparecida Lima", code);
  await look(bia, "phone-empty", PHONE);
  await t.request(ana, "YE7VzlLtp-4");
  await t.request(bia, "R6MlUcmOul8");
  await t.request(bia, "eRsGyueVLvQ");
  await t.tab(ana, "Stage");
  await Promise.all([look(ana, "phone-your-turn", PHONE), look(tv, "tv-calling", TV, true), look(bia, "phone-songs", PHONE)]);
  if (await ana.locator("#start").isVisible()) await ana.click("#start"); else await ana.click("#mic");
  await t.text(ana, "#micStatus", HEARD);
  await t.tab(bia, "Stage");
  await bia.click("#raise");
  await tv.locator("#lights i").waitFor({ state: "attached" });
  await look(bia, "phone-light", PHONE);
  await t.shot(tv, "tv-lights");
  await bia.click("#lantern");
  await Promise.all([look(ana, "phone-singing", PHONE), look(tv, "tv-singing", TV, true), look(bia, "phone-audience", PHONE)]);
  await t.tab(bia, "Queue");
  await look(bia, "phone-queue", PHONE);
  await t.tab(bia, "Stage");
  await t.toEnd(tv);
  await bia.locator("#vote").waitFor();
  await Promise.all([look(bia, "phone-voting", PHONE.slice(0, 3)), look(tv, "tv-voting", TV.slice(1), true)]);
  await bia.getByRole("button", { name: "Nota 4" }).click();
  await Bun.sleep(700);
  await look(tv, "tv-score", TV.slice(1), true);
  await t.tab(ana, "Stage");
  await look(ana, "phone-poster", PHONE);
  await ana.locator("#posterCanvas").evaluate((c: HTMLCanvasElement) => c.toDataURL()).then((d) => Bun.write(`${SHOTS}/poster.png`, Buffer.from(d.split(",")[1]!, "base64")));
  // Keyboard only: everything touchable gets focus, with a visible outline.
  await t.tab(bia, "Songs");
  await bia.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); });
  const seen = new Set<string>(), noOutline: string[] = [];
  for (let i = 0; i < 40; i++) {
    await bia.keyboard.press("Tab");
    const f = await bia.evaluate(() => { const a = document.activeElement!; const s = getComputedStyle(a); return a === document.body ? null : { q: a.id || a.textContent!.trim() || a.className, ok: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2 }; });
    if (!f) continue;
    seen.add(f.q);
    if (!f.ok) noOutline.push(f.q);
  }
  const reachable = await bia.evaluate(() => [...document.querySelectorAll("button,input,a[href]")].filter((e) => (e as any).checkVisibility() && !(e as any).disabled).map((e) => e.id || e.textContent!.trim() || e.className));
  const missed = reachable.filter((x) => !seen.has(x));
  t.ok(!missed.length && !noOutline.length, `the keyboard reaches everything with visible focus (${reachable.length} controls)${[...missed, ...noOutline].join(", ")}`);
  await t.tab(ana, "Queue");
  await ana.click("#end");
  await look(ana, "phone-dialog", PHONE.slice(0, 3));
  await ana.click("#sureYes");
  await tv.locator("#summary").waitFor();
  await Bun.sleep(5000);
  await ana.evaluate(() => { Object.defineProperty(navigator, "canShare", { value: undefined }); }); // no system sheet: the poster is saved instead
  const saved = ana.waitForEvent("download");
  await ana.click("#shareParty");
  await (await saved).saveAs(`${SHOTS}/party-poster.png`);
  await Promise.all([look(tv, "tv-summary", TV, true), look(ana, "phone-summary", PHONE)]);
});
console.log(`${n} combinations of screen and size`);
for (const [a, where] of findings) console.log(`- ${a}  (${[...where].join(", ")})`);
if (findings.size) process.exitCode = 1;
