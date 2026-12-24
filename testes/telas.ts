// Acessibilidade (axe, WCAG 2.2 AA), rolagem lateral, texto cortado e alvos de toque em cada tela e tamanho. Rodar: bun run telas (ou só "tv" ou "celular", para dividir em dois processos)
import type { Page } from "playwright-core";
import { ambiente } from "./apoio";

const FOTOS = process.env.FOTOS ?? "/tmp/oktavo-telas";
const axe = await Bun.file("node_modules/axe-core/axe.min.js").text();
const CELULAR = [[320, 568], [390, 844], [844, 390], [820, 1180], [1280, 800]] as const;
const TV = [[1280, 720], [1920, 1080], [3840, 2160], [1080, 1920]] as const;
const achados = new Map<string, Set<string>>();
const so = process.argv[2]; // "tv" ou "celular"
const t = await ambiente(so ? `telas-${so}` : "telas", so === "tv" ? 4386 : 4383, FOTOS);
let n = 0;
async function ver(p: Page, tela: string, tamanhos: readonly (readonly [number, number])[], ehTv = false) {
  if (so && (so === "tv") !== ehTv) return;
  const antes = p.viewportSize()!;
  await Bun.sleep(1400); // a cortina e as entradas terminam antes da foto
  for (const [width, height] of tamanhos) {
    await p.setViewportSize({ width, height });
    await Bun.sleep(!ehTv && width >= 900 ? 700 : 120); // no computador, as três seções entram em cena juntas
    await p.evaluate(axe);
    const r = await p.evaluate(async ({ ehTv }) => {
      const a = await (window as any).axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"], resultTypes: ["violations"] });
      const v: string[] = a.violations.flatMap((x: any) => x.nodes.slice(0, 3).map((o: any) => `${x.id} [${x.impact}] ${o.target.join(" ")}${x.id === "color-contrast" ? ` ${o.any[0]?.data?.contrastRatio}` : ""}`));
      const nome = (e: Element) => e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}.${e.className} "${e.textContent?.trim().slice(0, 24)}"`;
      const larg = document.documentElement.scrollWidth - innerWidth;
      if (larg > 0) v.push(`rolagem lateral de ${larg}px`);
      if (ehTv && document.documentElement.scrollHeight > innerHeight) v.push(`TV rola ${document.documentElement.scrollHeight - innerHeight}px`);
      for (const e of document.querySelectorAll("body *")) {
        const b = e.getBoundingClientRect(), s = getComputedStyle(e);
        if (!b.width || s.visibility === "hidden" || s.display === "inline" || (e as any).checkVisibility?.() === false) continue;
        const texto = [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim());
        if (texto && (e.scrollWidth > e.clientWidth + 1) && s.overflowX !== "visible" && !e.matches(".corta,.so-leitor")) v.push(`texto cortado ${nome(e)}`);
        if (texto && b.right > innerWidth + 1) v.push(`fora da tela ${nome(e)}`);
        if (ehTv && texto && parseFloat(s.fontSize) < Math.min(innerWidth, innerHeight) * 0.018) v.push(`letra pequena na TV (${s.fontSize}) ${nome(e)}`);
        if (!ehTv && e.matches("button,input:not([type=range]),a") && Math.max(b.height, e.closest("label")?.getBoundingClientRect().height ?? 0) < 43.5) v.push(`alvo de ${Math.round(b.height)}px ${nome(e)}`);
      }
      return v;
    }, { ehTv });
    for (const x of r) (achados.get(`${tela}: ${x}`) ?? achados.set(`${tela}: ${x}`, new Set()).get(`${tela}: ${x}`)!).add(`${width}×${height}`);
    await t.foto(p, `${tela}-${width}x${height}`);
    n++;
  }
  await p.setViewportSize(antes);
}
await t.rodar(async () => {
  const inicio = await t.pagina("início", { width: 1280, height: 800 }, false);
  await inicio.goto(t.base);
  await ver(inicio, "inicio", CELULAR);
  const abertura = await t.pagina("abertura", { width: 1280, height: 720 }, false);
  await abertura.goto(`${t.base}/tv`);
  await ver(abertura, "tv-abertura", TV, true);
  await abertura.close();
  const { p: tv, codigo } = await t.tv();
  await ver(tv, "tv-espera", TV, true);
  const porta = await t.pagina("porta", { width: 390, height: 844 }, true);
  await porta.goto(`${t.base}/s/${codigo}?t=tv`);
  await ver(porta, "cel-porta", CELULAR);
  await porta.goto(`${t.base}/s/${codigo}`);
  await ver(porta, "cel-convite", CELULAR); // sem o QR da TV, pergunta onde a pessoa está
  const curtas = await porta.locator(".emblemas button").evaluateAll((b) => b.filter((x) => (x as any).checkVisibility() && !x.ariaLabel).length);
  t.ok(curtas === 0, "todo emblema tem nome");
  await porta.close();
  const ana = await t.pessoa("Ana", codigo), bia = await t.pessoa("Maria Aparecida Lima", codigo);
  await ver(bia, "cel-vazio", CELULAR);
  await t.pedir(ana, "YE7VzlLtp-4");
  await t.pedir(bia, "R6MlUcmOul8");
  await t.pedir(bia, "eRsGyueVLvQ");
  await t.aba(ana, "Palco");
  await Promise.all([ver(ana, "cel-suavez", CELULAR), ver(tv, "tv-chamada", TV, true), ver(bia, "cel-musicas", CELULAR)]);
  if (await ana.locator("#comecar").isVisible()) await ana.click("#comecar"); else await ana.click("#mic");
  await t.texto(ana, "#situacaoMic", /A TV está te ouvindo/);
  await t.aba(bia, "Palco");
  await bia.click("#acender");
  await tv.locator("#luzes i").waitFor({ state: "attached" });
  await ver(bia, "cel-luz", CELULAR);
  await t.foto(tv, "tv-luzes");
  await bia.click("#lanterna");
  await Promise.all([ver(ana, "cel-cantando", CELULAR), ver(tv, "tv-cantando", TV, true), ver(bia, "cel-plateia", CELULAR)]);
  await t.aba(bia, "Fila");
  await ver(bia, "cel-fila", CELULAR);
  await t.aba(bia, "Palco");
  await t.irAoFim(tv);
  await bia.locator("#votar").waitFor();
  await Promise.all([ver(bia, "cel-votar", CELULAR.slice(0, 3)), ver(tv, "tv-votar", TV.slice(1), true)]);
  await bia.getByRole("button", { name: "Nota 4" }).click();
  await Bun.sleep(700);
  await ver(tv, "tv-nota", TV.slice(1), true);
  await t.aba(ana, "Palco");
  await ver(ana, "cel-cartaz", CELULAR);
  await ana.locator("#cartazTela").evaluate((c: HTMLCanvasElement) => c.toDataURL()).then((d) => Bun.write(`${FOTOS}/cartaz.png`, Buffer.from(d.split(",")[1]!, "base64")));
  // Só com teclado: tudo o que se toca recebe foco, com contorno visível.
  await t.aba(bia, "Musicas");
  await bia.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); });
  const vistos = new Set<string>(), semContorno: string[] = [];
  for (let i = 0; i < 40; i++) {
    await bia.keyboard.press("Tab");
    const f = await bia.evaluate(() => { const a = document.activeElement!; const s = getComputedStyle(a); return a === document.body ? null : { q: a.id || a.textContent!.trim() || a.className, ok: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2 }; });
    if (!f) continue;
    vistos.add(f.q);
    if (!f.ok) semContorno.push(f.q);
  }
  const tocaveis = await bia.evaluate(() => [...document.querySelectorAll("button,input,a[href]")].filter((e) => (e as any).checkVisibility() && !(e as any).disabled).map((e) => e.id || e.textContent!.trim() || e.className));
  const fora = tocaveis.filter((x) => !vistos.has(x));
  t.ok(!fora.length && !semContorno.length, `teclado alcança tudo com foco visível (${tocaveis.length} controles)${[...fora, ...semContorno].join(", ")}`);
  await t.aba(ana, "Fila");
  await ana.click("#encerrar");
  await ver(ana, "cel-dialogo", CELULAR.slice(0, 3));
  await ana.click("#dCertezaSim");
  await tv.locator("#resumo").waitFor();
  await Bun.sleep(5000);
  await ana.evaluate(async () => {
    const { cartazFesta } = await import("/cartaz.js" as string), c = Object.assign(document.createElement("canvas"), { width: 1080, height: 1350 });
    await cartazFesta(c, { cantadas: 7, historico: [["Ana", 4.8, 0], ["Maria Aparecida Lima", 4.5, 3], ["Bia e Caio", 4.1, 8], ["Duda", 3.9, 10], ["Edu", null, 7], ["Fê", 3.2, 6], ["Gui", 2.9, 1]].map(([nome, nota, k]) => ({ nome, nota, selos: [k], titulo: "Uma música com nome bem comprido, ao vivo (karaokê)" })) });
    return c.toDataURL();
  }).then((d) => Bun.write(`${FOTOS}/cartaz-festa.png`, Buffer.from(d.split(",")[1]!, "base64")));
  await Promise.all([ver(tv, "tv-resumo", TV, true), ver(ana, "cel-resumo", CELULAR)]);
});
console.log(`${n} combinações de tela e tamanho`);
for (const [a, onde] of achados) console.log(`- ${a}  (${[...onde].join(", ")})`);
if (achados.size) process.exitCode = 1;
