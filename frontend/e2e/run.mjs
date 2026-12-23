// End-to-end check against a running stack (default http://127.0.0.1:4173).
// Usage: NEXUS_E2E_URL=... NEXUS_OWNER_PASSWORD=... node e2e/run.mjs
// Expects a Super Admin "owner" created with --temporary and the given password, a running worker,
// and NEXUS_E2E_WORKBOOKS pointing at the output of scripts/make-sample-workbooks.py.
import { createRequire } from "node:module";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const BASE = process.env.NEXUS_E2E_URL ?? "http://127.0.0.1:4173";
const OWNER_TEMP = process.env.NEXUS_OWNER_PASSWORD;
const SHOTS = process.env.NEXUS_E2E_SHOTS ?? "e2e/screenshots";
const WORKBOOKS = process.env.NEXUS_E2E_WORKBOOKS;
if (!WORKBOOKS) throw new Error("Set NEXUS_E2E_WORKBOOKS (python scripts/make-sample-workbooks.py DIR).");
const workbookSet = (name) => readdirSync(join(WORKBOOKS, name)).map((f) => join(WORKBOOKS, name, f));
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
  await owner.getByRole("link", { name: "Users & Permissions" }).click();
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
  await owner.getByText("Engineer One", { exact: true }).waitFor();
  await see(owner.getByText("Password pending"), "new account waits for its password change");
  await owner.screenshot({ path: `${SHOTS}/users-light.png` });

  console.log("Engineer signs in");
  const engCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const eng = await engCtx.newPage();
  await signIn(eng, "eng.one", temp);
  await setPassword(eng, temp, "Engineer-Pass-2026");
  await eng.getByRole("navigation", { name: "Main" }).waitFor();
  ok((await eng.getByRole("link", { name: "Users & Permissions" }).count()) === 0, "engineer does not see administration");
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
  await eng.getByRole("combobox", { name: "Search" }).fill("shortage");
  await eng.keyboard.press("Enter");
  ok(eng.url().endsWith("/shortages"), "Ctrl+K jumps to Shortage Analysis");
  await eng.reload();
  await eng.getByRole("navigation", { name: "Main" }).waitFor();
  ok(await eng.evaluate(() => document.documentElement.classList.contains("dark")), "theme survives reload");

  console.log("Data Center: upload, preview, publish");
  await owner.goto(`${BASE}/data-center/quality`);
  await see(owner.getByRole("main").getByText("No published data"), "owner sees that nothing is published yet");
  await eng.getByRole("link", { name: "Data Center" }).click();
  await eng.getByLabel("Workbooks").setInputFiles(workbookSet("set1"));
  await eng.getByRole("button", { name: /Upload and calculate/ }).click();
  await eng.getByText("Detected workbooks").waitFor({ timeout: 60_000 });
  await see(eng.getByText("Manufacturing orders").filter({ visible: true }), "roles detected from columns");
  await see(eng.getByText("This will be the first publication."), "preview compares with active data");
  await see(eng.getByText("Validation report"), "validation report listed");
  await eng.screenshot({ path: `${SHOTS}/data-center-preview-dark.png`, fullPage: true });
  await eng.getByRole("button", { name: /^Publish$/ }).click();
  await eng.getByRole("dialog").getByRole("button", { name: "Publish to everyone" }).click();
  await see(eng.getByText("Published as revision 1."), "first publication is revision 1");
  await see(eng.getByText("This is the active data for everyone since", { exact: false }), "and says that everyone sees it");
  await see(eng.getByTestId("freshness"), "the menu shows the active snapshot");

  console.log("Data quality bound to the revision");
  await owner.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await see(owner.getByText("Newer planning data is available"), "open tab is told newer data exists");
  await owner.getByRole("button", { name: /Refresh data/ }).click();
  await see(owner.getByRole("cell", { name: "P/MO/00002" }).first(), "D54 line issue is listed with its order");
  await owner.screenshot({ path: `${SHOTS}/data-quality-light.png`, fullPage: true });

  console.log("Second publication reuses classification");
  await eng.getByRole("button", { name: "New upload" }).click();
  await eng.getByLabel("Workbooks").setInputFiles(workbookSet("set2"));
  await eng.getByRole("button", { name: /Upload and calculate/ }).click();
  await eng.getByText("Detected workbooks").waitFor({ timeout: 60_000 });
  await see(eng.getByText(/reference from the active snapshot was reused/), "classification reused from active");
  await see(eng.getByText(/orders change readiness/), "changes against active are shown");
  await eng.getByRole("button", { name: /^Publish$/ }).click();
  await eng.getByRole("dialog").getByRole("button", { name: "Publish to everyone" }).click();
  await see(eng.getByText("Published as revision 2."), "second publication is revision 2");

  console.log("Restore");
  await owner.goto(`${BASE}/data-center/history`);
  await owner.getByRole("button", { name: /Restore/ }).click();
  await owner.getByRole("dialog").getByRole("button", { name: /Restore/ }).click();
  await see(owner.getByText("Restored").first(), "restore is recorded as an activation");
  await see(owner.getByRole("cell", { name: "1", exact: true }), "history lists publications");
  await owner.screenshot({ path: `${SHOTS}/snapshot-history-light.png`, fullPage: true });
  await eng.goto(`${BASE}/data-center/history`);
  ok((await eng.getByRole("button", { name: /Restore/ }).count()) === 0, "engineer cannot restore");

  console.log("Planning screens");
  await owner.getByRole("link", { name: "Material Plan" }).click();
  await owner.locator("tbody tr").first().waitFor();
  const balance = owner.getByRole("button", { name: / balance: / }).first();
  await balance.click();
  const panel = owner.getByRole("dialog");
  await see(panel.getByText("Closing balance"), "a balance opens its calculation");
  await panel.getByRole("button", { name: /^Open material/ }).click();
  await see(panel.getByRole("heading", { name: "Allocation" }), "drill-down reaches the material");
  await panel.getByRole("button", { name: "Back" }).click();
  await see(panel.getByText("Closing balance"), "Back returns to the calculation");
  await owner.keyboard.press("Escape");
  await panel.waitFor({ state: "detached" });
  await owner.waitForFunction(() => / balance: /.test(document.activeElement?.getAttribute("aria-label") ?? ""));
  ok(true, "closing the panel returns focus to the quantity");
  const short = owner.getByRole("group", { name: "Filter by condition" }).getByRole("button", { name: /^\d+ Short$/ });
  const shortCount = Number((await short.innerText()).match(/\d+/)[0]);
  await short.click();
  await owner.waitForURL(/flag=short/);
  await owner.waitForFunction((n) => document.querySelectorAll("tbody tr").length === n, shortCount);
  ok(shortCount > 0, `the Short count lists exactly its ${shortCount} materials`);
  await short.click();
  await owner.getByLabel("View by").selectOption("week");
  await see(owner.getByRole("columnheader", { name: /W1/ }), "weekly view");
  await owner.reload();
  ok((await owner.getByLabel("View by").inputValue()) === "week", "filters survive a reload");
  await owner.screenshot({ path: `${SHOTS}/material-plan-light.png` });
  await owner.getByRole("checkbox", { name: /^Select (?!all)/ }).first().check();
  await see(owner.getByRole("status").filter({ hasText: "1 selected" }).getByRole("button", { name: "Copy codes" }), "a chosen row offers to copy its code");
  await owner.getByRole("button", { name: "Stock only" }).click();
  await see(owner.getByText("Not part of any planning total", { exact: false }), "stock-only materials are separate");
  await owner.goto(`${BASE}/explorer?search=RM-01&sort=-on_hand`);
  await owner.waitForURL(`${BASE}/material-plan?search=RM-01&sort=-on_hand`);
  ok((await owner.getByRole("searchbox", { name: "Search materials" }).inputValue()) === "RM-01", "the address of the former Material Explorer leads here with its search");
  await eng.goto(`${BASE}/shortages`);
  await eng.locator("tbody tr").first().waitFor();
  await eng.screenshot({ path: `${SHOTS}/shortages-dark.png` });

  console.log("Overview");
  await owner.getByRole("link", { name: "Overview" }).click();
  const figures = owner.getByRole("list", { name: "Orders by readiness" });
  await see(owner.getByRole("list", { name: "What to do first" }), "the first steps are listed");
  await owner.screenshot({ path: `${SHOTS}/overview-light.png`, fullPage: true });
  const figure = figures.getByRole("link", { name: /ready now/ });
  const readyOrders = Number((await figure.innerText()).match(/\d+/)[0]);
  await figure.click();
  await owner.waitForURL(/mo-readiness.*status=ready_now/);
  await owner.getByRole("heading", { level: 1, name: "MO Readiness" }).waitFor();
  await owner.locator("tbody tr").first().waitFor();
  ok(readyOrders > 0 && (await owner.locator("tbody tr").count()) === readyOrders, `the figure opens exactly its ${readyOrders} orders`);
  await eng.goto(`${BASE}/`);
  await see(eng.getByRole("list", { name: "What to do first" }), "every user has the Overview");
  await eng.screenshot({ path: `${SHOTS}/overview-dark.png`, fullPage: true });

  console.log("Search, favorites and quick filters");
  const find = async (text, group) => {
    await owner.keyboard.press("Control+k");
    await owner.getByRole("combobox", { name: "Search" }).fill(text);
    const options = owner.getByRole("listbox", { name: "Results" }).getByRole("group", { name: group }).getByRole("option");
    await options.first().waitFor({ timeout: 10_000 });
    return options.first();
  };
  await (await find("P/MO/00002", "Manufacturing orders")).click();
  await see(owner.getByRole("dialog", { name: "P/MO/00002" }), "Ctrl+K opens an order with its details");
  const star = owner.getByRole("button", { name: "Favorite P/MO/00002" });
  await star.click();
  await owner.waitForFunction(() => document.querySelector('[aria-label="Favorite P/MO/00002"]')?.getAttribute("aria-pressed") === "true");
  await owner.keyboard.press("Escape");
  await (await find("Test Vendor", "Suppliers")).click();
  await see(owner.getByRole("dialog", { name: "Test Vendor" }).getByRole("button", { name: "RM-01" }), "a supplier shows its open receipts");
  await owner.keyboard.press("Escape");
  await (await find("RM-01", "Materials")).click();
  await see(owner.getByRole("heading", { name: "RM-01" }), "a material opens on a page of its own");
  await owner.keyboard.press("Control+k");
  await see(owner.getByRole("group", { name: "Favorites" }).getByRole("option", { name: /P\/MO\/00002/ }), "favorites are one step away");
  await owner.screenshot({ path: `${SHOTS}/palette-light.png` });
  await owner.keyboard.press("Escape");
  await owner.goto(`${BASE}/`);
  await see(owner.getByRole("heading", { name: "My favorites" }), "and listed on the Overview");
  const quick = owner.getByRole("list", { name: "What to do first" }).getByRole("link", { name: /One blocking material/ });
  const waiting = Number((await quick.innerText()).match(/(\d+)\s+orders?/)[1]);
  await quick.click();
  await owner.waitForURL(/one_blocker=1/);
  await owner.getByRole("columnheader", { name: /Remaining material/ }).waitFor();
  ok(waiting === (await owner.locator("tbody tr").getByRole("button", { name: /^Details for/ }).count()), `last missing material lists the ${waiting} orders counted`);
  await owner.screenshot({ path: `${SHOTS}/last-missing-light.png` });

  console.log("Procurement follow-up and tasks");
  await owner.getByRole("link", { name: "Procurement Follow-up" }).click();
  await owner.getByRole("button", { name: /^Details for/ }).first().click();
  await see(owner.getByText("Next step"), "a follow-up line says what to do next");
  await owner.getByRole("checkbox", { name: "Most waiting orders first" }).click();
  await owner.waitForURL(/sort=-affected_count/);
  await see(owner.getByText(/different orders that count on these lines/), "suppliers are ranked by waiting orders");
  await owner.getByRole("checkbox", { name: "Most waiting orders first" }).click();
  await owner.getByRole("button", { name: /^Create task for/ }).first().click();
  await owner.getByLabel("Assign to").selectOption({ label: "Engineer One" });
  const taskTitle = await owner.getByLabel("Title").inputValue();
  await owner.getByRole("button", { name: "Create task", exact: true }).click();
  await see(owner.getByRole("button", { name: "With Engineer One" }), "the line shows who has its task");
  await owner.screenshot({ path: `${SHOTS}/procurement-light.png` });
  await eng.goto(`${BASE}/`);
  await eng.getByRole("button", { name: /^Notifications, \d+ unread/ }).click();
  await eng.getByRole("button", { name: /Plant Owner assigned you/ }).click();
  await see(eng.getByRole("dialog").getByRole("textbox", { name: "Comment" }), "a notification opens the assigned task");
  await eng.getByRole("textbox", { name: "Comment" }).fill("Called the supplier");
  await eng.getByRole("button", { name: "Make wider" }).click();
  await eng.getByRole("button", { name: "Make narrower" }).click();
  ok((await eng.getByRole("textbox", { name: "Comment" }).inputValue()) === "Called the supplier", "changing the width of the details keeps what was typed");
  await eng.getByRole("button", { name: "Add comment" }).click();
  await see(eng.getByText("Called the supplier").last(), "the engineer sees and comments on the task");
  await eng.screenshot({ path: `${SHOTS}/task-dark.png` });
  await eng.getByRole("button", { name: "Complete task" }).click();
  await see(eng.getByText("Engineer One completed the task."), "the person holding it completes it");
  await owner.goto(`${BASE}/tasks?view=completed`);
  await owner.getByRole("button", { name: /^Notifications, \d+ unread/ }).click();
  await see(owner.getByRole("button", { name: /Engineer One commented on/ }), "the creator is told about the comment");
  await owner.getByRole("button", { name: "Mark all as read" }).click();
  await see(owner.getByRole("button", { name: "Notifications", exact: true }), "notifications can be marked as read");
  await owner.keyboard.press("Escape");
  await see(owner.getByRole("button", { name: taskTitle }), "completed tasks are kept");

  console.log("Reports and Excel");
  const excel = async (page, name) => {
    const [file] = await Promise.all([page.waitForEvent("download", { timeout: 20_000 }), page.getByRole("button", { name: "Excel" }).click()]);
    const head = readFileSync(await file.path()).subarray(0, 2).toString();
    ok(head === "PK" && file.suggestedFilename().startsWith(name), `${file.suggestedFilename()} downloads`);
  };
  await owner.goto(`${BASE}/shortages?last=2`);
  await owner.locator("tbody tr").first().waitFor();
  await excel(owner, "Shortage Analysis");
  await owner.getByRole("link", { name: "Reports", exact: true }).click();
  await owner.getByRole("button", { name: "Procurement Meeting" }).click();
  await see(owner.getByRole("rowheader").first(), "the meeting list has a section per supplier");
  await owner.getByLabel("Group rows by").selectOption({ label: "Group by action" });
  await owner.getByRole("button", { name: /^Columns/ }).click();
  await owner.getByRole("checkbox", { name: "Order List" }).click();
  await owner.keyboard.press("Escape");
  await see(owner.getByRole("columnheader", { name: "Order List" }), "a chosen column appears in the preview");
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await owner.getByLabel("Name").fill("Monday meeting");
  await owner.getByRole("dialog").getByRole("button", { name: "Save report" }).click();
  await see(owner.getByRole("heading", { name: "Monday meeting" }), "a personal report is saved");
  await owner.reload();
  await see(owner.getByRole("columnheader", { name: "Order List" }), "it opens again with its own columns");
  await excel(owner, "Monday meeting");
  await see(owner.getByRole("link", { name: /Monday meeting/ }), "the file stays available for a day");
  await owner.screenshot({ path: `${SHOTS}/reports-light.png` });
  await eng.goto(`${BASE}/reports`);
  await eng.getByRole("region", { name: "Report preview" }).waitFor();
  ok((await eng.getByText("Monday meeting").count()) === 0, "other users do not see it");
  await eng.screenshot({ path: `${SHOTS}/reports-dark.png` });

  console.log("Global exclusions");
  await owner.getByRole("link", { name: "MO Readiness" }).click();
  await owner.getByRole("group", { name: "Filter by readiness" }).getByRole("button", { name: /Data issue/ }).click();
  await owner.waitForURL(/status=data_issue/);
  const orderRow = owner.getByRole("row").filter({ has: owner.getByRole("button", { name: "P/MO/00002", exact: true }) });
  await see(orderRow.getByRole("button", { name: "RM-01" }), "blocking material is listed on its order");
  const split = owner.getByRole("group", { name: "Data issue by cause" }).getByRole("button");
  await split.first().click();
  await owner.waitForURL(/cause=/);
  await see(owner.getByRole("columnheader", { name: /Data issue cause/ }), "data issues are split by cause");
  await split.first().click();
  await owner.waitForURL((url) => !url.search.includes("cause="));
  await owner.screenshot({ path: `${SHOTS}/mo-readiness-light.png` });
  await owner.goto(`${BASE}/exclusions`);
  await owner.getByRole("button", { name: "Exclude materials" }).click();
  await owner.getByLabel("Exact code").fill("RM-01");
  await owner.getByRole("button", { name: "Find", exact: true }).click();
  await owner.getByLabel("Reason").fill("Issued in bulk");
  await owner.getByRole("button", { name: "Exclude 1 material" }).click();
  await see(owner.getByRole("cell", { name: "Issued in bulk" }), "exclusion is listed with its reason");
  await owner.goto(`${BASE}/mo-readiness?search=P/MO/00002`);
  await owner.getByText("1 excluded").first().waitFor({ timeout: 20_000 });
  ok((await orderRow.getByRole("button", { name: "RM-01" }).count()) === 0, "worker re-assessed the order without the excluded material");
  await eng.goto(`${BASE}/exclusions`);
  await see(eng.getByText("Issued in bulk"), "other users see the exclusion");
  ok((await eng.getByRole("button", { name: "Exclude materials" }).count()) === 0, "without the permission the list is read-only");
  await owner.goto(`${BASE}/exclusions`);
  await owner.getByRole("button", { name: /Include .* again/ }).click();
  await owner.getByLabel("Reason").fill("Now tracked");
  await owner.getByRole("dialog").getByRole("button", { name: "Include material again" }).click();
  await see(owner.getByText("Nothing is excluded"), "exclusion can be reversed");

  console.log("Stock transfer comparison");
  const readiness = (page, ref) => page.getByRole("row").filter({ has: page.getByRole("button", { name: ref, exact: true }) });
  await owner.goto(`${BASE}/mo-readiness?search=P/MO/00004`);
  await owner.getByRole("button", { name: "P/MO/00004", exact: true }).click();
  await panel.getByRole("button", { name: "Compare a transfer" }).click();
  await panel.getByRole("button", { name: "Compare with P/PCON/00003" }).click();
  const effect = panel.getByRole("region", { name: "Effect of the transfer" });
  await see(effect.getByRole("row").filter({ hasText: "Receives" }).getByText("Ready now"), "the receiving order would become ready");
  await see(effect.getByRole("row").filter({ hasText: "Gives" }).getByText("missing 0 → 4"), "the giving order would miss the stock");
  await effect.scrollIntoViewIfNeeded();
  await owner.screenshot({ path: `${SHOTS}/transfer-light.png` });
  await panel.getByRole("button", { name: "Create task" }).last().click();
  await owner.getByRole("dialog", { name: "New task" }).getByRole("button", { name: "Create task" }).click();
  await see(owner.getByText("Task assigned to Plant Owner."), "the comparison can be handed over as a task");
  await owner.waitForFunction(() => !!document.activeElement?.closest("[role=dialog]")); // Back in the panel once the form is gone.
  await owner.keyboard.press("Escape");
  await owner.getByRole("dialog").waitFor({ state: "hidden" });

  console.log("Overlap approval");
  await owner.getByRole("link", { name: "Overlap Review" }).click();
  await owner.getByRole("button", { name: "Approve overlap of RM-03" }).click();
  await owner.getByLabel("Proof").fill("Planning note 7");
  await see(owner.getByText("P/PCON/00003 will need 2 instead of 6 KG."), "the effect is shown before approving");
  await owner.screenshot({ path: `${SHOTS}/overlap-approve-light.png` });
  await owner.getByRole("dialog").getByRole("button", { name: "Approve overlap" }).click();
  await owner.getByText("In the numbers").waitFor({ timeout: 30_000 });
  ok(true, "the worker recalculated and the tab moved on by itself");
  await owner.screenshot({ path: `${SHOTS}/overlap-light.png`, fullPage: true });
  await owner.goto(`${BASE}/mo-readiness?search=P/MO/00004`);
  await see(readiness(owner, "P/MO/00004").getByText("Ready now"), "the MO is ready without the double demand");
  await eng.goto(`${BASE}/overlap-review`);
  await see(eng.getByText("Planning note 7"), "other users see the approval and its proof");
  ok((await eng.getByRole("button", { name: /Approve overlap|Remove approval/ }).count()) === 0, "without the permission the page is read-only");
  await eng.screenshot({ path: `${SHOTS}/overlap-dark.png`, fullPage: true });
  await owner.goto(`${BASE}/overlap-review`);
  await owner.getByRole("button", { name: /^Remove approval/ }).click();
  await owner.getByLabel("Reason").fill("Separate units after all");
  await owner.getByRole("dialog").getByRole("button", { name: "Remove approval" }).click();
  await owner.getByText("The planning numbers are up to date.").waitFor({ timeout: 30_000 });
  await see(owner.getByRole("heading", { name: "Removed approvals" }), "an approval can be taken back");

  console.log("Deactivation ends the engineer's session");
  await owner.goto(`${BASE}/admin/users`);
  await owner.getByRole("button", { name: "Actions for Engineer One" }).click();
  await owner.getByRole("menuitem", { name: "Deactivate" }).click();
  await owner.getByRole("dialog").getByRole("button", { name: "Deactivate account" }).click();
  await owner.getByText("was deactivated").waitFor();
  await eng.goto(`${BASE}/settings`);
  await eng.getByRole("heading", { name: "Sign in" }).waitFor();
  ok(true, "deactivated user is returned to sign-in");

  console.log("Activity log");
  await owner.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Users & Permissions" }).click();
  await owner.getByRole("link", { name: "Activity Log" }).click();
  await owner.getByRole("cell", { name: "Account deactivated" }).waitFor();
  await see(owner.getByRole("cell", { name: "Sign in" }).first(), "sign-ins are recorded");
  await see(owner.getByRole("cell", { name: "Data published" }).first(), "publications are recorded");
  await see(owner.getByRole("cell", { name: "Snapshot restored" }).first(), "restores are recorded");
  await owner.screenshot({ path: `${SHOTS}/activity-light.png` });

  console.log("Keyboard only");
  await owner.goto(`${BASE}/mo-readiness`);
  await owner.locator("tbody button").first().waitFor();
  const focused = () => owner.evaluate(() => {
    const e = document.activeElement;
    return { text: (e?.getAttribute("aria-label") ?? e?.textContent ?? "").trim(), inDialog: !!e?.closest("[role=dialog]"), ring: !!e?.matches(":focus-visible") };
  });
  await owner.keyboard.press("Tab");
  ok((await focused()).text === "Skip to content", "the first Tab offers to skip the menu");
  await owner.keyboard.press("Enter");
  let inTable = false;
  for (let i = 0; i < 60 && !inTable; i++) {
    await owner.keyboard.press("Tab");
    inTable = await owner.evaluate(() => !!document.activeElement?.closest("tbody") && document.activeElement.tagName === "BUTTON");
  }
  const opener = await focused();
  ok(inTable && opener.ring, "Tab reaches the first order and shows where it is");
  await owner.keyboard.press("Enter");
  await owner.getByRole("dialog").waitFor();
  await owner.waitForFunction(() => !!document.activeElement?.closest("[role=dialog]"));
  ok(true, "Enter opens the details beside the table and moves there");
  const other = owner.locator("tbody tr").last().getByRole("button").first();
  const otherName = await other.innerText();
  await other.click();
  await see(owner.getByRole("dialog", { name: otherName }), "the table stays usable and another order replaces the first");
  await owner.keyboard.press("Escape");
  await owner.getByRole("dialog").waitFor({ state: "hidden" });
  await owner.setViewportSize({ width: 1280, height: 800 });
  await owner.getByRole("button", { name: opener.text, exact: true }).focus();
  await owner.keyboard.press("Enter");
  await owner.getByRole("dialog").waitFor();
  await owner.waitForFunction(() => !!document.activeElement?.closest("[role=dialog]"));
  for (let i = 0; i < 25; i++) await owner.keyboard.press("Tab");
  ok((await focused()).inDialog, "on a smaller screen it covers the page and Tab stays inside");
  await owner.keyboard.press("Escape");
  await owner.getByRole("dialog").waitFor({ state: "hidden" });
  for (let i = 0; i < 20 && (await focused()).text !== opener.text; i++) await owner.waitForTimeout(50); // Focus moves just after the panel is gone.
  ok((await focused()).text === opener.text, "Escape closes it and returns to the same order");

  // From the Overview into the orders, so that Back leaves the page with a task half written.
  await owner.goto(`${BASE}/`);
  await owner.getByRole("link", { name: "MO Readiness" }).first().click();
  await owner.locator("tbody button").first().click();
  await owner.getByRole("dialog").getByRole("button", { name: "Create task" }).click();
  await owner.getByRole("dialog", { name: "New task" }).waitFor();
  await owner.goBack();
  await owner.getByRole("list", { name: "What to do first" }).waitFor();
  await owner.goForward();
  await owner.locator("tbody button").first().click();
  await owner.getByRole("dialog").getByRole("button", { name: "Create task" }).waitFor();
  ok(await owner.getByRole("dialog", { name: "New task" }).count() === 0, "a task left with Back does not return on the next record");
  await owner.keyboard.press("Escape");
  await owner.getByRole("dialog").waitFor({ state: "hidden" });

  console.log("Narrow screen");
  const phone = await browser.newContext({ ...devices["Pixel 7"] });
  const mobile = await phone.newPage();
  await signIn(mobile, "owner", "Owner-Final-Pass-2026");
  await mobile.getByRole("button", { name: "Open navigation" }).click();
  await mobile.getByRole("dialog").getByRole("link", { name: "Users & Permissions" }).click();
  await mobile.getByRole("heading", { name: "Users & Permissions" }).waitFor();
  await mobile.getByLabel("Show inactive").check();
  await mobile.getByText("Engineer One", { exact: true }).waitFor();
  ok(true, "mobile drawer navigation works");
  await mobile.screenshot({ path: `${SHOTS}/users-mobile.png` });
  await mobile.goto(`${BASE}/data-center`);
  await see(mobile.getByText("Recent uploads"), "Data Center works on a phone");
  await mobile.screenshot({ path: `${SHOTS}/data-center-mobile.png`, fullPage: true });

  await mobile.goto(`${BASE}/`);
  await see(mobile.getByRole("list", { name: "What to do first" }), "the Overview works on a phone");
  ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "and fits its width");
  await mobile.screenshot({ path: `${SHOTS}/overview-mobile.png`, fullPage: true });
  for (const path of ["material-plan", "overlap-review", "shortages", "procurement", "tasks", "reports", "material-plan?scope=stock_only", "data-center", "data-center/quality", "data-center/history", "exclusions", "admin/users", "admin/activity", "settings", "settings/errors"]) {
    await mobile.goto(`${BASE}/${path}`);
    await mobile.getByRole("heading", { level: 1 }).waitFor();
    await mobile.waitForLoadState("networkidle");
    ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `/${path} fits a phone`);
  }
  await mobile.goto(`${BASE}/mo-readiness`);
  await mobile.locator("tbody button").first().click();
  await see(mobile.getByRole("dialog").getByText("Expected ready"), "order details open on a phone");
  await mobile.screenshot({ path: `${SHOTS}/order-mobile.png` });

  await mobile.goto(`${BASE}/reports?report=projected-inventory`);
  await see(mobile.getByRole("region", { name: "Report preview" }), "reports open on a phone");
  ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "without sideways page scrolling");
  await mobile.screenshot({ path: `${SHOTS}/reports-mobile.png` });

  console.log("Profile photo");
  await owner.goto(`${BASE}/settings`);
  const onScreen = () => owner.locator('aside img[src*="/photos/"]').first();
  const picture = await owner.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 900; c.height = 600;
    const g = c.getContext("2d");
    g.fillStyle = "#2b6cb0"; g.fillRect(0, 0, 900, 600);
    g.fillStyle = "#f6e05e"; g.beginPath(); g.arc(450, 300, 220, 0, 7); g.fill();
    return c.toDataURL("image/png").split(",")[1];
  });
  await owner.getByLabel("Photo of Plant Owner").setInputFiles({ name: "me.svg", mimeType: "image/png", buffer: Buffer.from("<svg/>") });
  await see(owner.getByText("Choose a JPEG, PNG or WebP picture."), "a file that is not a picture is refused");
  await owner.getByLabel("Photo of Plant Owner").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: Buffer.from(picture, "base64") });
  await see(onScreen(), "a photo appears in the menu");
  ok(await onScreen().evaluate(async (img) => { await img.decode(); return img.naturalWidth === 256 && img.naturalHeight === 256; }), "as a small square");
  await owner.screenshot({ path: `${SHOTS}/settings-photo.png` });
  await owner.goto(`${BASE}/admin/users`);
  await see(owner.locator('tbody img[src*="/photos/"]'), "and in the list of users");

  console.log("Error monitoring");
  await owner.goto(`${BASE}/settings`);
  await owner.evaluate(() => setTimeout(() => { throw new RangeError("Browser check: value 12 is out of range"); }));
  await owner.waitForResponse((r) => r.url().endsWith("/errors/browser") && r.status() === 204);
  ok(consoleErrors.splice(0).length === 1, "a failure in the browser is sent");
  await owner.reload();
  await see(owner.getByText("1 open"), "Settings counts the open error");
  await owner.getByRole("link", { name: "View errors" }).click();
  await owner.getByRole("button", { name: "RangeError" }).click();
  await see(owner.getByRole("dialog").getByText("Browser check: value 12 is out of range"), "its details open");
  await owner.screenshot({ path: `${SHOTS}/error-detail.png` });
  await owner.getByRole("button", { name: "Mark as resolved" }).click();
  await see(owner.getByText("No open errors"), "and it can be resolved");
  await owner.getByRole("button", { name: /^Notifications, / }).click();
  await see(owner.getByText("A new error was recorded"), "administrators are notified");
  await owner.keyboard.press("Escape");

  console.log("Update of the site while it is open");
  await owner.goto(`${BASE}/settings`);
  await owner.route(/assets\/ActivityPage/, (r) => r.fulfill({ status: 404, body: "" }), { times: 1 });
  await owner.route("**/index.html", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<script src=/assets/index-newer.js>" }), { times: 1 });
  await owner.getByRole("button", { name: "Activity Log" }).click();
  await owner.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Activity Log" }).click();
  await see(owner.getByRole("cell", { name: "Error resolved" }), "a screen whose file is gone loads after one reload");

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
