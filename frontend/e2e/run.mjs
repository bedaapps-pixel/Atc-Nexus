// End-to-end check against a running stack (default http://127.0.0.1:4173).
// Usage: NEXUS_E2E_URL=... NEXUS_OWNER_PASSWORD=... node e2e/run.mjs
// Expects a Super Admin "owner" created with --temporary and the given password.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const BASE = process.env.NEXUS_E2E_URL ?? "http://127.0.0.1:4173";
const OWNER_TEMP = process.env.NEXUS_OWNER_PASSWORD;
const SHOTS = process.env.NEXUS_E2E_SHOTS ?? "e2e/screenshots";
mkdirSync(SHOTS, { recursive: true });

let step = 0;
function ok(cond, msg) {
  step += 1;
  if (!cond) throw new Error(`Step ${step} failed: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

async function see(locator, msg) {
  await locator.first().waitFor({ timeout: 10_000 });
  ok(true, msg);
}

async function signIn(page, username, password) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function setPassword(page, current, next) {
  await page.getByRole("heading", { name: "Set your password" }).waitFor();
  await page.getByLabel("Current password").fill(current);
  await page.getByLabel("New password", { exact: true }).fill(next);
  await page.getByLabel("Repeat new password").fill(next);
  await page.getByRole("button", { name: "Change password" }).click();
}

const browser = await chromium.launch();
try {
  const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const owner = await ownerCtx.newPage();
  const consoleErrors = [];
  owner.on("pageerror", (e) => consoleErrors.push(String(e)));

  console.log("Owner first sign-in");
  await signIn(owner, "owner", "wrong-password-1");
  await see(owner.getByRole("alert").filter({ hasText: "not correct" }), "wrong password is refused");
  await signIn(owner, "owner", OWNER_TEMP);
  await setPassword(owner, OWNER_TEMP, "Owner-Final-Pass-2026");
  await owner.getByRole("navigation", { name: "Main" }).waitFor();
  ok(owner.url() === `${BASE}/`, "forced password change lands on Overview");
  await owner.screenshot({ path: `${SHOTS}/overview-light.png` });

  console.log("Create an engineer");
  await owner.getByRole("link", { name: "Users" }).click();
  await owner.getByRole("button", { name: "New user" }).click();
  const dialog = owner.getByRole("dialog");
  await dialog.getByLabel("Username").fill("eng.one");
  await dialog.getByLabel("Full name").fill("Engineer One");
  await dialog.getByLabel("Department").fill("Planning");
  await dialog.getByLabel("Review and publish data").check();
  await dialog.getByRole("button", { name: "Create user" }).click();
  const temp = (await owner.locator("code").innerText()).trim();
  ok(temp.length === 14, "temporary password shown once");
  await owner.getByRole("button", { name: "Done" }).click();
  await owner.getByText("Engineer One").waitFor();
  await see(owner.getByText("Password pending"), "new account waits for its password change");
  await owner.screenshot({ path: `${SHOTS}/users-light.png` });

  console.log("Engineer signs in");
  const engCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const eng = await engCtx.newPage();
  await signIn(eng, "eng.one", temp);
  await setPassword(eng, temp, "Engineer-Pass-2026");
  await eng.getByRole("navigation", { name: "Main" }).waitFor();
  ok((await eng.getByRole("link", { name: "Users" }).count()) === 0, "engineer does not see administration");
  await eng.goto(`${BASE}/admin/users`);
  await see(eng.getByText("You do not have access to this page"), "direct admin URL shows no access");
  const status = await eng.evaluate(async () => (await fetch("/api/v1/users/")).status);
  ok(status === 403, "admin API refuses the engineer (403)");

  console.log("Theme and palette");
  await eng.goto(`${BASE}/settings`);
  await eng.getByRole("radio", { name: "Dark" }).click();
  ok(await eng.evaluate(() => document.documentElement.classList.contains("dark")), "dark theme applied");
  await eng.getByText("Eligible MO states").waitFor();
  await eng.screenshot({ path: `${SHOTS}/settings-dark.png` });
  await eng.keyboard.press("Control+k");
  await eng.getByRole("combobox", { name: "Search pages" }).fill("shortage");
  await eng.keyboard.press("Enter");
  ok(eng.url().endsWith("/shortages"), "Ctrl+K jumps to Shortage Analysis");
  await eng.reload();
  await eng.getByRole("navigation", { name: "Main" }).waitFor();
  ok(await eng.evaluate(() => document.documentElement.classList.contains("dark")), "theme survives reload");

  console.log("Deactivation ends the engineer's session");
  await owner.reload();
  await owner.getByRole("button", { name: "Actions for Engineer One" }).click();
  await owner.getByRole("menuitem", { name: "Deactivate" }).click();
  await owner.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
  await owner.getByText("was deactivated").waitFor();
  await eng.goto(`${BASE}/settings`);
  await eng.getByRole("heading", { name: "Sign in" }).waitFor();
  ok(true, "deactivated user is returned to sign-in");

  console.log("Activity log");
  await owner.getByRole("link", { name: "Activity Log" }).click();
  await owner.getByRole("cell", { name: "Account deactivated" }).waitFor();
  await see(owner.getByRole("cell", { name: "Sign in" }).first(), "sign-ins are recorded");
  await owner.screenshot({ path: `${SHOTS}/activity-light.png` });

  console.log("Narrow screen");
  const phone = await browser.newContext({ ...devices["Pixel 7"] });
  const mobile = await phone.newPage();
  await signIn(mobile, "owner", "Owner-Final-Pass-2026");
  await mobile.getByRole("button", { name: "Open navigation" }).click();
  await mobile.getByRole("dialog").getByRole("link", { name: "Users" }).click();
  await mobile.getByRole("heading", { name: "Users" }).waitFor();
  await mobile.getByLabel("Show inactive").check();
  await mobile.getByText("Engineer One").waitFor();
  ok(true, "mobile drawer navigation works");
  await mobile.screenshot({ path: `${SHOTS}/users-mobile.png` });

  console.log("Sign out");
  await owner.getByRole("button", { name: /Account menu/ }).click();
  await owner.getByRole("menuitem", { name: "Sign out" }).click();
  await owner.getByRole("heading", { name: "Sign in" }).waitFor();
  ok(true, "sign-out returns to sign-in");
  ok(consoleErrors.length === 0, `no page errors (${consoleErrors.join("; ")})`);
  console.log(`\nE2E passed: ${step} checks`);
} finally {
  await browser.close();
}
