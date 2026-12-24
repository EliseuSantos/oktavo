import { svelte } from "@sveltejs/vite-plugin-svelte";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const page = (name: string) => fileURLToPath(new URL(`./${name}.html`, import.meta.url));

/**
 * Smart TVs from 2020 run Chrome 87. It knows private methods, but the compiler lowers whole classes for it, which made
 * Svelte's core 10% larger and slower. So nothing is lowered, and the build fails if something it cannot read shows up.
 */
function readableByOldTvs(): Plugin {
  const unreadable = (node: unknown): string | null => {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) { for (const n of node) { const found = unreadable(n); if (found) return found; } return null; }
    const n = node as Record<string, unknown> & { type?: string; left?: { type?: string } };
    if (n.type === "StaticBlock") return "class static block";
    if (n.type === "BinaryExpression" && n.left?.type === "PrivateIdentifier") return "#field in object";
    if (/^(Function|ArrowFunction|MethodDefinition)/.test(n.type ?? "")) depth++;
    if (n.type === "AwaitExpression" && depth === 0) return "top-level await";
    let found: string | null = null;
    for (const key in n) if (key !== "type" && (found = unreadable(n[key]))) break;
    if (/^(Function|ArrowFunction|MethodDefinition)/.test(n.type ?? "")) depth--;
    return found;
  };
  let depth = 0;
  return {
    name: "readable-by-old-tvs",
    generateBundle(_, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== "chunk") continue;
        depth = 0;
        const found = unreadable(this.parse(file.code));
        if (found) this.error(`${file.fileName}: ${found} does not run on Chrome 87`);
      }
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [svelte(), readableByOldTvs()],
  worker: { format: "es" },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: "es2022",
    cssTarget: ["chrome87", "safari15"],
    assetsInlineLimit: 0, // the content policy allows no inline scripts or worklets
    rollupOptions: { input: { index: page("index"), tv: page("tv"), phone: page("phone") } },
  },
});
