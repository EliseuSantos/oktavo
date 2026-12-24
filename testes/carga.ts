// Carga: 10 salas cantando ao mesmo tempo, 20 telas cada, todas pelo caminho reserva (o mais pesado). Rodar: bun run carga
const PORTA = 4390, SALAS = 10, TELAS = 20, SEGUNDOS = 10;
const base = `localhost:${PORTA}`, dados = `${process.env.FOTOS ?? "/tmp"}/oktavo-carga`;
const proc = Bun.spawn([process.execPath, "src/server.ts"], { env: { ...process.env, PORT: String(PORTA), DADOS: dados, CONEXOES_POR_IP: "1000" }, stdout: "ignore" });
for (let i = 0; i < 80; i++) { if (await fetch(`http://${base}/`).then((r) => r.ok, () => false)) break; await Bun.sleep(50); }
const atrasos: number[] = [];
let enviados = 0;
async function ligar(oi: object, aoSom?: (b: ArrayBuffer) => void) {
  const ws = new WebSocket(`ws://${base}/ws`);
  ws.binaryType = "arraybuffer";
  let estado: any;
  ws.onmessage = (e) => { if (typeof e.data !== "string") aoSom?.(e.data as ArrayBuffer); else { const m = JSON.parse(e.data); if (m.t === "estado") estado = m; } };
  await new Promise((ok) => (ws.onopen = ok));
  ws.send(JSON.stringify(oi));
  return { ws, enviar: (m: object) => ws.send(JSON.stringify(m)), ver: () => estado };
}
const som = (b: ArrayBuffer) => void atrasos.push(performance.now() - new DataView(b).getFloat64(12));
const salas = await Promise.all(Array.from({ length: SALAS }, async (_, s) => {
  const { codigo, token } = (await (await fetch(`http://${base}/api/salas`, { method: "POST" })).json()) as any;
  await ligar({ t: "tv", codigo, token }, som);
  await Promise.all(Array.from({ length: TELAS - 1 }, (_, i) => ligar({ t: "palco", codigo, tela: `c-tela${i}x` }, som)));
  const cel = await ligar({ t: "entrar", codigo, token: `cantor-da-sala-${s}-000`, nome: `S${s}`, tela: "tv" });
  cel.enviar({ t: "adicionar", link: "aqz-KE-bpKQ" });
  while (cel.ver()?.fase !== "chamada") await Bun.sleep(20);
  cel.enviar({ t: "comecar" });
  cel.enviar({ t: "mic", ligado: true });
  while (cel.ver()?.ouvintes?.length !== TELAS) await Bun.sleep(20);
  cel.enviar({ t: "reserva", para: cel.ver().ouvintes.map((o: any) => o.cid) });
  return cel;
}));
await Bun.sleep(300);
const cpu = () => Number(Bun.spawnSync(["ps", "-o", "time=", "-p", String(proc.pid)]).stdout.toString().trim().split(":").reduce((a, b) => a * 60 + Number(b), 0));
const cpuAntes = cpu(), fim = Date.now() + SEGUNDOS * 1000;
const relogio = setInterval(() => {
  for (const c of salas) { const p = new Uint8Array(488); new DataView(p.buffer).setFloat64(0, performance.now()); c.ws.send(p); enviados++; }
}, 20);
while (Date.now() < fim) await Bun.sleep(100);
clearInterval(relogio);
await Bun.sleep(300);
atrasos.sort((a, b) => a - b);
const p = (q: number) => +atrasos[Math.floor(atrasos.length * q)]!.toFixed(1);
const entregues = atrasos.length / (enviados * TELAS), uso = Math.round(((cpu() - cpuAntes) / SEGUNDOS) * 100);
const mem = Math.round(Number(Bun.spawnSync(["ps", "-o", "rss=", "-p", String(proc.pid)]).stdout.toString()) / 1024);
console.log({ salas: SALAS, telas: SALAS * TELAS, pacotesPorSegundo: Math.round(atrasos.length / SEGUNDOS), entregues, p50: p(0.5), p99: p(0.99), cpuPorCento: uso, memoriaMB: mem });
proc.kill();
process.exit(entregues > 0.99 && p(0.99) < 25 ? 0 : 1);
