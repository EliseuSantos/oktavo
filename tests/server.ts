// Runs the real Worker and Durable Objects on this machine, with their own storage folder.
import { mkdirSync } from "node:fs";

export async function startServer(port: number, storage: string, vars: Record<string, string> = {}) {
  mkdirSync(storage, { recursive: true });
  const base = `http://localhost:${port}`;
  const args = ["node_modules/.bin/wrangler", "dev", "--port", String(port), "--inspector-port", String(port + 10_000), "--persist-to", storage, "--log-level", "warn", "--show-interactive-dev-session=false"];
  for (const [k, v] of Object.entries(vars)) args.push("--var", `${k}:${v}`);
  const child = Bun.spawn(args, { env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" }, stdin: "ignore", stdout: process.env.SERVER_LOG ? "inherit" : "ignore", stderr: "inherit" });
  for (let i = 0; ; i++) {
    if (await fetch(base).then((r) => r.ok, () => false)) break;
    if (i > 200) { child.kill(); throw new Error("the server did not start"); }
    await Bun.sleep(100);
  }
  return { base, stop: async () => { child.kill("SIGINT"); await child.exited; } };
}
