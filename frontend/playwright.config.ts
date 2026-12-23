import { defineConfig } from "@playwright/test";

/** Runs in CI against the real thing (scripts/try.sh), with made-up data from backend/tools/sample.py. */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: "list",
  use: { baseURL: process.env.NEXUS_URL ?? "http://localhost:8010", viewport: { width: 1440, height: 900 }, trace: "retain-on-failure", launchOptions: { args: ["--font-render-hinting=none"] } /* or letters run together */, actionTimeout: 15_000 },
});
