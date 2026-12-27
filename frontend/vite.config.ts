import react from "@vitejs/plugin-react";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** `npm run made`: every page, with the made-up answers of src/made in place of the server. A build never holds them. */
function madeUp(): Plugin {
  let made = false;
  return {
    name: "made-up-answers",
    config(_, { mode, command }) {
      made = command === "serve" && mode === "made";
      if (!made) return;
      process.env.VITE_ON ??= "all";
      // Of this folder alone, so that several copies of the program with one node_modules do not disturb each other.
      return { cacheDir: join(tmpdir(), "nexus-made", import.meta.dirname.replace(/\W/g, "-")) };
    },
    transformIndexHtml: { order: "pre", handler: (html) => (made ? html.replace("/src/main.tsx", "/src/made/start.tsx").replace(/<link rel="preload"[^>]*>/, "") : html) },
    generateBundle(_, bundle) {
      for (const file of Object.values(bundle))
        if (file.type === "chunk" && file.moduleIds.some((id) => id.includes("/src/made/"))) this.error(`${file.fileName} holds made-up answers of src/made. No page may import them.`);
    },
  };
}

export default defineConfig({
  plugins: [react(), madeUp()],
  // The long table of the library asks for its rows here, and gets them with their real heights (src/rows.ts).
  resolve: { alias: [{ find: /^@tanstack\/react-virtual$/, replacement: join(import.meta.dirname, "src/rows.ts") }] },
  build: {
    target: "es2023",
    sourcemap: false,
    // What others wrote changes seldom, and Nexus several times a day: in a file of its own it stays in the browser over a release.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: "library", test: /node_modules/, tags: ["$initial"] }] } } },
  },
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
  test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"], globals: true, setupFiles: "./src/test-setup.ts", testTimeout: 15_000 },
});
