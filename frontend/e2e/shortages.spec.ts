/**
 * Shortage Analysis in a browser, on the server and the made-up files. It runs where its switch is on: elsewhere its
 * address leads to Material Explorer, and every test here is left out.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const samples = process.env.NEXUS_SAMPLES!;
const OWN = "Ann-chose-this-2030";
interface Row {
  code: string; uom: string; opening: number | null; demand: number | null; incoming: number | null; shortage: number | null; closing: number | null; waiting: number | null;
  first: string | null; actions: { kind: string; qty: number | null }[];
}

test.describe.configure({ mode: "serial" });
let page: Page;
const faults: string[] = [];
test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-GB", timezoneId: "Asia/Riyadh", reducedMotion: "reduce" })).newPage();
  page.on("pageerror", (e) => faults.push(e.message));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("status of 4") && faults.push(m.text()));
  await signIn();
  await page.goto("/data");
  await expect(page.locator('input[type="file"]')).toBeAttached();
  if (await page.getByText("No plan yet").or(page.getByText("There is no plan")).count() || !(await page.locator(".nx-plan").count())) await publish();
});
test.beforeEach(async () => {
  await page.goto("/shortages");
  await expect(page.getByRole("table").first()).toBeVisible();
  test.skip(!page.url().includes("/shortages"), "Shortage Analysis is not switched on in this build");
});
test.afterAll(() => expect(faults).toEqual([]));

/** Alone on an empty server, or after the other specs, which chose a password of her own. */
async function signIn() {
  await page.goto("/");
  for (const password of [OWN, "Try-Nexus-2030"]) {
    await page.getByLabel(/name/i).first().fill("ann");
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText(/not right|wrong/i).or(page.getByLabel("The password you were given")).or(page.getByRole("navigation").first())).toBeVisible();
    if (!(await page.getByText(/not right|wrong/i).count())) break;
  }
  if (await page.getByLabel("The password you were given").count()) {
    await page.getByLabel("The password you were given").fill("Try-Nexus-2030");
    await page.getByLabel("New password", { exact: true }).fill(OWN);
    await page.getByLabel("New password again").fill(OWN);
    await page.getByRole("button", { name: "Save the password" }).click();
  }
  await expect(page.getByRole("navigation").first()).toBeVisible();
}
async function publish() {
  await page.locator('input[type="file"]').setInputFiles(readdirSync(samples).map((f) => join(samples, f)));
  await page.getByText("Choose a date").click();
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Riyadh" }).format(new Date());
  await page.getByRole("grid").getByRole("button", { name: day, exact: true }).click();
  await page.getByRole("button", { name: "Check the files" }).click();
  await page.getByRole("button", { name: /^Publish the plan of/ }).click({ timeout: 60_000 });
  await expect(page.locator(".nx-plan")).toBeVisible();
}
const ask = <T,>(path: string) => page.evaluate((at) => fetch(at).then((r) => r.json()), path) as Promise<T>;
const table = () => page.getByRole("table", { name: "Shortage Analysis" });
/** Opens the page and waits for its first row. */
async function list(at: string) {
  await page.goto(at);
  await expect(table().locator("tbody td").first()).toBeVisible();
}
const codes = async () => (await table().locator("tbody tr > :first-child").allInnerTexts()).map((t) => t.trim()).filter(Boolean);

/** Every figure and every head in sight is whole, on one line, and the page itself is not moved sideways. */
async function whole(where: string) {
  await expect(async () => {
    const cut = await page.evaluate(() => {
      const list = document.querySelector(".nx-list")!;
      const box = list.querySelector(".hd-scroll")!;
      const covered = parseFloat(getComputedStyle(list, "::after").inlineSize) || 0;
      const edge = box.getBoundingClientRect().left + box.clientWidth - covered;
      const cut: string[] = [];
      for (const cell of list.querySelectorAll("thead th, tbody td, tbody th")) {
        const texts = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        for (let t = texts.nextNode(); t; t = texts.nextNode()) {
          if (t.parentElement!.closest(".nx-one, .hd-sr") || !t.nodeValue!.trim()) continue; // a description is cut on purpose, and whole in its title
          const line = document.createRange();
          line.selectNodeContents(t);
          const at = line.getBoundingClientRect();
          if (at.left >= edge - 1) continue; // wholly out of sight: the list is moved to see it
          let around = t.parentElement!;
          while (around !== cell && getComputedStyle(around).overflowX === "visible") around = around.parentElement!;
          const room = around.getBoundingClientRect();
          const lines = new Set([...line.getClientRects()].map((r) => Math.round(r.top))).size;
          const figure = /^[−<>\d.,\s]+$/.test(t.nodeValue!);
          if (at.right > room.right + 0.5 || at.left < room.left - 0.5 || at.right > edge + 0.5 || (figure && lines > 1)) cut.push(t.nodeValue!);
        }
      }
      return [...cut, ...(document.documentElement.scrollWidth > innerWidth ? ["the page moves sideways"] : [])];
    });
    expect(cut.map((c) => `${where}: ${c}`)).toEqual([]);
  }).toPass({ timeout: 3000 });
}
async function readable(where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
}

for (const scheme of ["light", "dark"] as const)
  test(`is whole and can be read on a desk, a small desk and a phone, ${scheme}`, async () => {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [width, height] of [[1280, 800], [390, 844], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      await list("/shortages");
      await page.evaluate(() => document.fonts.ready);
      await whole(`${width}, ${scheme}`);
      await readable(`${width}, ${scheme}`);
    }
    await page.emulateMedia({ colorScheme: "light" });
  });

test("shows every column at 1440 beside the open menu", async () => {
  const menu = page.getByRole("button", { name: /menu|sidebar/i }).last();
  await list("/shortages");
  if ((await page.getByRole("navigation").first().boundingBox())!.width < 150) await menu.click();
  await expect.poll(async () => (await page.getByRole("navigation").first().boundingBox())!.width).toBeGreaterThan(150);
  await whole("1440 beside the menu");
  const heads = page.getByRole("columnheader");
  expect(await heads.count()).toBe(11);
  const last = (await heads.last().boundingBox())!;
  expect(last.x + last.width).toBeLessThanOrEqual(1440);
  await menu.click();
});

test("says for each material what Procurement says, in every period", async () => {
  for (const months of [3, 6, 9, 12]) {
    const { rows, lateUnasked } = await ask<{ rows: Row[]; lateUnasked: number }>(`/api/shortages?months=${months}`);
    const { actions, counts } = await ask<{ actions: { code: string; uom: string; n: number | null; action: string; qty: number | null }[]; counts: Record<string, { pairs: number }> }>(`/api/buying?months=${months}`);
    const sums = new Map<string, number | null>();
    for (const a of actions.filter((x) => x.n !== null)) {
      const key = `${a.action} ${a.code}|${a.uom}`;
      const was = sums.get(key);
      sums.set(key, a.qty === null || was === null ? null : (was ?? 0) + a.qty);
    }
    const said = new Map(rows.flatMap((r) => r.actions.filter((a) => a.kind !== "data").map((a) => [`${a.kind} ${r.code}|${r.uom}`, a.qty] as const)));
    expect([...said.keys()].sort()).toEqual([...sums.keys()].sort());
    for (const [key, qty] of said) if (qty === null) expect(sums.get(key), key).toBeNull(); else expect(sums.get(key), key).toBeCloseTo(qty, 6);
    for (const kind of ["purchase", "expedite", "late", "hold", "verify"]) expect([...said.keys()].filter((k) => k.startsWith(`${kind} `)).length + (kind === "late" ? lateUnasked : 0), kind).toBe(counts[kind]!.pairs);
  }
});

test("a group changes the rows and no quantity, and its Excel file has the rows of the screen, not rounded", async () => {
  const { rows, asks } = await ask<{ rows: Row[]; asks: { group: string }[] }>("/api/shortages?months=6");
  const group = asks.find((a) => a.group)?.group;
  await list(`/shortages?group=${encodeURIComponent(group ?? "-")}`);
  await expect(page.getByText("Plant-wide quantities.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Shortage", exact: true }).click(); // sorted, so not in the order of the server
  await expect(page.getByRole("columnheader", { name: /Shortage/ })).not.toHaveAttribute("aria-sort", "none");
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  const file = await saved;
  expect(file.suggestedFilename()).toMatch(/^Nexus Shortage Analysis \d{4}-\d\d-\d\d\.xlsx$/);
  const read = "import sys, json, openpyxl; b = openpyxl.load_workbook(sys.argv[1]); h, *r = b['Data'].values; print(json.dumps([[dict(zip(h, x)) for x in r], dict(b['Report Notes'].values)], default=str))";
  const path = test.info().outputPath("file.xlsx");
  await file.saveAs(path);
  const [inFile, notes] = JSON.parse(execFileSync("python3", ["-c", read, path], { encoding: "utf8" })) as [Record<string, string | number | null>[], Record<string, string>];
  const onScreen = await codes();
  expect(onScreen.length).toBeGreaterThan(1);
  expect(inFile.map((r) => r["Material Code"]).slice(0, onScreen.length)).toEqual(onScreen);
  expect(notes.Shown).toContain(group ? `Product group ${group}` : "No product group");
  const known = (q: number | null) => q ?? "unknown";
  for (const of of inFile) {
    const x = rows.find((r) => r.code === of["Material Code"] && r.uom === of.UoM)!;
    expect([of["Usable Opening"], of["Demand of the Period"], of["Incoming of the Period"], of["Shortage of the Period"], of["Closing Balance"], of["Orders Affected"]], x.code).toEqual([x.opening, x.demand, x.incoming, x.shortage, x.closing, x.waiting].map(known));
    for (const [kind, name] of [["purchase", "Purchase Required"], ["expedite", "Expedite Delivery"], ["late", "Late Delivery"], ["hold", "QC Hold Review"]] as const) {
      const a = x.actions.find((y) => y.kind === kind);
      // Nothing to do of this kind is 0, but where nobody can know it: no balance, or totals that differ.
      const hidden = x.closing === null || (x.actions.some((y) => y.kind === "verify") && (kind === "purchase" || kind === "expedite"));
      expect(of[name], `${x.code}: ${name}`).toEqual(a ? known(a.qty) : hidden ? "unknown" : 0);
    }
  }
});

test("opens a material from the keyboard, and Back finds the list as it was", async () => {
  await list("/shortages?action=purchase");
  const [first] = await codes();
  await table().getByRole("button", { name: first!, exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/materials\?view=all&months=6&open=/);
  await expect(page.getByRole("complementary").getByRole("heading", { name: first! })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/shortages\?action=purchase$/);
  await expect(page.getByRole("combobox", { name: "Action" })).toHaveValue("purchase");
  await expect(table().locator("tbody td").first()).toBeVisible();
  expect((await codes())[0]).toBe(first);
});
