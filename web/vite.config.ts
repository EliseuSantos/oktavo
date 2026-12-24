import { svelte } from "@sveltejs/vite-plugin-svelte";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const page = (name: string) => fileURLToPath(new URL(`./${name}.html`, import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [svelte()],
  worker: { format: "es" },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: ["chrome87", "safari15"], // smart TVs from 2020 run Chrome 87
    assetsInlineLimit: 0, // the content policy allows no inline scripts or worklets
    rollupOptions: { input: { index: page("index"), tv: page("tv"), phone: page("phone") } },
  },
});
