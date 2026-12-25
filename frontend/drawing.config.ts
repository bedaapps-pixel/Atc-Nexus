import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
export default defineConfig({
  plugins: [react()],
  publicDir: "public",
  define: { "import.meta.env.VITE_ON": '"all"' },
  build: { target: "es2023", outDir: "/tmp/drawing", emptyOutDir: true, assetsInlineLimit: 1e9, cssCodeSplit: false, rollupOptions: { input: "drawing.html", output: { inlineDynamicImports: true } } },
});
