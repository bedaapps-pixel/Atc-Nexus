/// <reference types="vitest/config" />
import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const backend = process.env.NEXUS_BACKEND_URL ?? "http://127.0.0.1:8000";

// In a file of their own: it keeps its name, and so stays in the browser, when an update changes only our code.
const LIBRARIES = /node_modules\/(react|react-dom|react-router|scheduler|sonner|tailwind-merge|zustand|@floating-ui|@radix-ui|@tanstack\/(query-core|react-query|virtual-core|react-virtual))\//;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    host: true,
    port: 5173,
    proxy: { "/api": { target: backend, changeOrigin: false } },
  },
  preview: { port: 4173, proxy: { "/api": { target: backend, changeOrigin: false } } },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: { output: { manualChunks: (id) => (LIBRARIES.test(id) ? "libraries" : undefined) } },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
