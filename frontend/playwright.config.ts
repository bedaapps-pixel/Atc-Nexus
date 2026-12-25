import { defineConfig } from "@playwright/test";
import { availableParallelism } from "node:os";

/** They need a Nexus that runs, with made-up data of backend/tools/sample.py. The first signs in, uploads and publishes; the others read what it left. */
const FIRST = "nexus.spec.ts";
const AFTER = ["links.spec.ts", "shortages.spec.ts", "xlsx.spec.ts"];

/** `--project nexus`: the running Nexus alone, as a release has it. Without it also every page that is switched on. .github/workflows/ci.yml runs both. */
export default defineConfig({
  testDir: "e2e",
  workers: availableParallelism(),
  timeout: 120_000, // several walk through ten pages in one, and one machine of GitHub is half as fast again as another
  expect: { timeout: 15_000 }, // a list of a plant with its panel needs 8 seconds where four browsers share a slow machine
  reporter: "list",
  use: { baseURL: process.env.NEXUS_URL ?? "http://localhost:8010", viewport: { width: 1440, height: 900 }, trace: "retain-on-failure", launchOptions: { args: ["--font-render-hinting=none"] } /* or letters run together */, actionTimeout: 15_000 },
  projects: [
    { name: "nexus", testMatch: FIRST },
    { name: "after", testMatch: AFTER, dependencies: ["nexus"] },
    { name: "warm", testMatch: "warm.ts" },
    // They serve their pages themselves and share nothing (e2e/made.ts).
    { name: "pages", testIgnore: [FIRST, ...AFTER], fullyParallel: true, dependencies: ["warm"] },
  ],
});
