/**
 * The Excel files of MO Readiness, the readiness chart, Procurement and Material Plan (T058) on the running Nexus: taken
 * with the button of the page and held against what the page shows. It runs after nexus.spec.ts, and only where the pages
 * are switched on. The file of Shortage Analysis is in shortages.spec.ts, that of Material Explorer in nexus.spec.ts.
 */
import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { signIn } from "./running";
import { choose } from "./choose";

type Row = Record<string, string | number | null>;
const READ = "import sys, json, openpyxl; b = openpyxl.load_workbook(sys.argv[1]); h, *r = b['Data'].values; print(json.dumps([b.sheetnames, [dict(zip(h, x)) for x in r], dict(b['Report Notes'].values)], default=str))";

test.beforeEach(async ({ page }) => {
  await signIn(page);
  const there = await page.getByRole("navigation").getByRole("link").allInnerTexts();
  test.skip(!["Overview", "MO Readiness", "Procurement", "Material Plan"].every((of) => there.includes(of)), "The pages are not switched on in this Nexus");
});

async function written(page: Page, name: string, has = ["Data", "Report Notes"]): Promise<[Row[], Record<string, string>]> {
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  const file = await saved;
  expect(file.suggestedFilename()).toMatch(new RegExp(`^Nexus ${name} \\d{4}-\\d\\d-\\d\\d\\.xlsx$`));
  const path = test.info().outputPath("file.xlsx");
  await file.saveAs(path);
  const [sheets, rows, notes] = JSON.parse(execFileSync("python3", ["-c", READ, path], { encoding: "utf8", maxBuffer: 2 ** 28 })) as [string[], Row[], Record<string, string>];
  expect(sheets).toEqual(has);
  await expect(page.getByText(`${rows.length.toLocaleString("en")} `, { exact: false }).filter({ hasText: /written to Excel\.$/ }).first()).toBeVisible();
  return [rows, notes];
}
const ask = async <T>(page: Page, url: string) => (await (await page.request.get(url)).json()) as T;
/** The first cell of each row in sight, or another one. */
const cells = async (page: Page, table: string, nth = 1) => (await page.getByRole("table", { name: table }).locator(`tbody tr > :nth-child(${nth})`).allInnerTexts()).map((t) => t.trim()).filter(Boolean);

test("MO Readiness: the rows of the view as they are sorted, with the filter in the notes", async ({ page }) => {
  await page.goto("/orders?months=6&view=short");
  const rows = page.getByRole("table").first().locator("tbody tr");
  await expect(rows.first()).toContainText(/MO/);
  await page.getByRole("columnheader").getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("columnheader").getByRole("button", { name: "Start", exact: true }).click(); // the last first
  await expect(page.getByRole("columnheader", { name: /Start/ }).first()).toHaveAttribute("aria-sort", "descending");
  const [file, notes] = await written(page, "MO Readiness");
  const { rows: all } = await ask<{ rows: { ref: string; status: string }[] }>(page, "/api/orders?months=6");
  expect(file.map((r) => r.Order).sort()).toEqual(all.filter((r) => r.status === "short").map((r) => r.ref).sort());
  expect(new Set(file.map((r) => r.State))).toEqual(new Set(["Uncovered Shortage"]));
  const onScreen = (await rows.allInnerTexts()).filter((t) => t.trim());
  expect(onScreen.length).toBeGreaterThan(3);
  for (const [i, text] of onScreen.entries()) expect(text, `row ${i + 1}`).toContain(String(file[i]!.Order));
  expect(notes.Shown).toBe("Uncovered Shortage");
});

test("the readiness chart: all groups, one, and the orders without a group, each with the count of its bars", async ({ page }) => {
  const { rows } = await ask<{ rows: { group: string }[] }>(page, "/api/orders?months=6");
  const one = rows.find((r) => r.group)!.group;
  for (const [group, shown, count] of [
    ["", "All product groups", rows.length],
    [one, `Product group ${one}`, rows.filter((r) => r.group === one).length],
    ["-", "No product group", rows.filter((r) => !r.group).length],
  ] as const) {
    await page.goto(`/overview?${new URLSearchParams({ months: "6", ...(group && { group }) })}`);
    await expect(page.locator(".nx-over-card").first()).toBeVisible();
    if (!count) continue; // nothing to write
    const [file, notes] = await written(page, "Readiness Chart");
    expect([file.length, notes.Shown], shown).toEqual([count, shown]);
  }
});

test("Procurement: the actions of the page in their order, and a filter changes no figure (I05)", async ({ page }) => {
  interface Action { action: string; origin: string | null }
  const { actions } = await ask<{ actions: Action[] }>(page, "/api/buying?months=6");
  const lines = page.locator(".nx-groups tbody tr:not(.nx-group)");
  const key = (r: Row) => JSON.stringify([r.Action, r["Material Code"], r.UoM, r.PO, r["Source Row"]]);
  await page.goto("/procurement?months=6");
  await expect(lines).toHaveCount(actions.length);
  const [every] = await written(page, "Procurement");
  expect(every).toHaveLength(actions.length);
  const of = new Map(every.map((r) => [key(r), r]));
  const filters = [...new Set(actions.flatMap((a) => [`action=${a.action}`, ...(a.origin ? [`origin=${a.origin}`] : [])]))];
  expect(filters.length).toBeGreaterThan(2);
  for (const at of [...filters, "view=material", `view=material&${filters[0]}`]) {
    await page.goto(`/procurement?months=6&${at}`);
    await expect(lines.first()).toBeAttached();
    await expect(page.locator(".hd-loading")).toHaveCount(0);
    const [file, notes] = await written(page, "Procurement");
    await expect(lines).toHaveCount(file.length);
    expect(notes.Shown).toMatch(at.startsWith("view") ? /^By Material/ : /^By Supplier/);
    for (const r of file) expect(r, at).toEqual(of.get(key(r)));
    const seen = await lines.allTextContents();
    if (!at.startsWith("view")) for (const [i, r] of file.entries()) expect(seen[i], `${at}, row ${i + 1}`).toContain(String(r["Material Code"]));
  }
});

test("Material Plan: a row for each material and month, as the list has them, and the months of one", async ({ page }) => {
  await page.goto("/plan?months=6");
  await expect(page.getByRole("table", { name: "Material Plan" }).locator("tbody td").first()).toBeVisible();
  const { rows } = await ask<{ rows: { code: string; uom: string; demand: number[] | null }[] }>(page, "/api/materials?months=6");
  const [file] = await written(page, "Material Plan");
  expect(file).toHaveLength(rows.length * 6);
  const seen = await cells(page, "Material Plan");
  expect(seen.length).toBeGreaterThan(3);
  for (const [i, code] of seen.entries()) expect(code).toContain(String(file[i]!["Material Code"]));
  const one = rows.find((r) => r.demand)!;
  await page.goto(`/plan?months=6&open=${encodeURIComponent(`${one.code}|${one.uom}`)}`);
  await expect(page.getByRole("table", { name: `${one.code} month by month` })).toBeVisible();
  const [months, notes] = await written(page, "Material Plan");
  expect(months.map((r) => r.Demand)).toEqual(one.demand);
  expect(notes.Shown).toBe(`${one.code}, ${one.uom}`);
});

test("a report: its columns, its rows and their order are those of the page, also of one that comes in parts (T111, T114)", async ({ page }) => {
  await page.goto("/reports");
  await page.getByRole("link", { name: "Purchase review" }).click();
  const heads = async (name: string) => { await expect(page.getByRole("table", { name }).locator("tbody td").first()).toBeVisible(); return (await page.getByRole("table", { name }).getByRole("columnheader").allInnerTexts()).map((h) => h.trim()).filter((h) => h && h !== "Details"); };
  const buy = await heads("Purchase review");
  const [file] = await written(page, "Purchase review");
  expect(buy.every((h) => h in file[0]!)).toBe(true);
  const seen = await page.getByRole("table", { name: "Purchase review" }).locator("tbody .hd-open").allInnerTexts();
  expect(seen.length).toBeGreaterThan(3);
  for (const [i, code] of seen.entries()) expect(code).toContain(String(file[i]!.Material));

  await choose(page.getByRole("combobox", { name: "Report", exact: true }), "Requirements");
  const all = await heads("Requirements");
  const total = page.getByText(/^1 to \d+ of [\d,]+ requirements$/);
  await expect(total).toBeVisible();
  const whole = await total.innerText();
  await page.getByRole("columnheader").getByRole("button", { name: "Needs", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: /Needs/ })).toHaveAttribute("aria-sort", "ascending");
  await page.getByRole("button", { name: /^Filters/ }).click();
  await choose(page.getByRole("combobox", { name: "State" }), "Uncovered Shortage");
  await page.keyboard.press("Escape");
  await expect.poll(() => total.innerText()).not.toBe(whole);
  const many = Number((await total.innerText()).replace(/^.* of /, "").replace(/\D/g, ""));
  const [lines, notes] = await written(page, "Requirements", ["Data", "Sources", "Report Notes"]);
  expect(lines).toHaveLength(many);
  expect(all.every((h) => h in lines[0]!)).toBe(true);
  expect(new Set(lines.map((r) => r.State))).toEqual(new Set(["Uncovered Shortage"]));
  const first = await page.getByRole("table", { name: "Requirements" }).locator("tbody .hd-open").allInnerTexts();
  expect(first.length).toBeGreaterThan(3);
  for (const [i, said] of first.entries()) expect(said.replace(/,/g, "")).toContain(`${lines[i]!.Order}\nrow ${lines[i]!["Source Row"]}`);
  // From stock, late, dated and uncovered come to the need (R050).
  for (const r of lines) expect(["From stock", "Late, no date", "Dated", "Uncovered"].reduce((sum, h) => sum + Number(r[h]), 0)).toBeCloseTo(Number(r.Needs), 6);
  expect(notes.Shown).toBe("State: Uncovered Shortage");
});
