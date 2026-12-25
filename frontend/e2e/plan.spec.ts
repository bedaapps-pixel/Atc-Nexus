/**
 * Material Plan (T101, p18), in a browser: that no figure is cut on any width, that it can be read and used without a
 * mouse, and that the way here and back keeps what was chosen. It serves the page with the answers of src/made.
 */
import { expect, type Page } from "@playwright/test";
import { BAR, cut, openMenu, readable, test, wider } from "./made";

/** Every quantity as wide as it can be: seven figures, with two decimals where the page shows them, and below zero where that can be. */
const largest = (page: Page) =>
  page.addInitScript(() => {
    let real = window.fetch;
    const most = 9_999_999.99;
    const wide = async (url: RequestInfo | URL, init?: RequestInit) => {
      const answer = await real(url, init);
      const at = /^\/api\/materials(\/\d+)?(\?|$)/.exec(String(url));
      if (!at) return answer;
      const said = (await answer.json()) as Record<string, Record<string, unknown>[]>;
      if (at[1]) {
        for (const m of said.months!) Object.assign(m, { demand: most, backlog: most, fromStock: most, dated: most, credit: most, gap: most, closing: -most });
        for (const r of said.receipts!) Object.assign(r, { qty: most, used: most, later: most, spare: most });
        for (const n of said.needs!) Object.assign(n, { qty: most, fromStock: most, fromOverdue: most, fromDated: most, uncovered: most });
      } else
        for (const r of said.rows!) {
          Object.assign(r, { older: 9_999_999, credit: 9_999_999 });
          for (const of of ["demand", "dated", "fromStock", "gaps"]) r[of] = (r[of] as unknown[]).map(() => 9_999_999);
          r.balances = (r.balances as unknown[]).map(() => -9_999_999);
        }
      return new Response(JSON.stringify(said), { status: answer.status });
    };
    Object.defineProperty(window, "fetch", { get: () => wide, set: (f: typeof fetch) => (real = f) });
  });
/** One with an older month and a late delivery. */
const ONE = "/plan?open=CR-0015|KG";
const sideways = (page: Page) => page.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll(".nx-page")].map((p) => p.scrollWidth - p.clientWidth)));

for (const theme of ["light", "dark"] as const)
  for (const width of [1440 - BAR, 1280 - BAR, 390])
    test(`no figure is cut and the page does not move sideways on ${width}, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize({ width, height: 900 });
      await largest(page);
      for (const menu of width > 640 ? ["closed", "open"] : ["closed"])
        for (const address of [ONE, "/plan"]) {
          await page.goto(address);
          await expect(page.locator(".nx-list").first()).toContainText(address === ONE ? "9,999,999.99" : "9,999,999");
          await wider(page); // the letters of the system are wider than ours
          if (menu === "open" && address === ONE) await openMenu(page); // and it stays open
          await expect.poll(() => cut(page), `${address}, menu ${menu}`).toEqual([]);
          expect(await sideways(page), `${address}, menu ${menu}`).toBeLessThanOrEqual(0);
          // The gap and the closing balance stand side by side, in sight; the cards of a phone have no head.
          if (address !== ONE || width > 640)
            for (const name of ["Monthly gap", "Closing balance"]) {
              const head = (await page.getByRole("columnheader", { name }).first().boundingBox())!;
              expect(head.x + head.width, `${address}, ${name}, menu ${menu}`).toBeLessThanOrEqual(width + 0.5);
            }
          await readable(page);
        }
    });

test("one press leads here from Material Explorer, and back returns to the same panel", async ({ page }) => {
  await page.goto("/materials?view=all&months=9&q=crepe&open=CR-0015|KG");
  await page.getByRole("complementary").getByRole("link", { name: "Material Plan" }).click();
  await expect(page.getByRole("table", { name: "CR-0015 month by month" }).locator("tbody tr")).toHaveCount(9);
  await page.goBack();
  await expect(page.getByRole("complementary").getByRole("heading", { name: "CR-0015" })).toBeVisible();
  await expect(page).toHaveURL(/q=crepe/);
});

test("the keyboard finds a material, goes to the next, and the address keeps it", async ({ page }) => {
  await page.goto(ONE);
  const choose = page.getByRole("combobox", { name: "Material", exact: true });
  await choose.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("combobox", { name: "Search: Material" })).toBeFocused();
  await page.keyboard.type("om-0001");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("table", { name: "OM-0001 month by month" })).toBeVisible();
  await expect(choose).toBeFocused();
  await page.reload();
  await expect(page.getByRole("table", { name: "OM-0001 month by month" })).toBeVisible();
  await page.getByRole("button", { name: "The next material" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("table", { name: "OM-0001 month by month" })).toBeHidden();
  await expect(page.getByText(/^2 of \d+ that open orders ask for$/)).toBeVisible();
  // The button keeps the keyboard, so that the next press goes on.
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^3 of \d+ that open orders ask for$/)).toBeVisible();
});

test("the list opens a material from the keyboard, and Back finds the list as it was sorted and searched", async ({ page }) => {
  await page.goto("/plan");
  const rows = page.locator("tbody tr:not([aria-hidden])");
  await page.getByRole("searchbox", { name: "Search the materials" }).fill("crepe");
  await expect(page).toHaveURL(/q=crepe/);
  await expect(rows.filter({ hasNotText: /crepe/i })).toHaveCount(0); // drawn a moment after the address
  await page.getByRole("columnheader", { name: "Demand" }).getByRole("button").first().click();
  await expect(page.getByRole("columnheader", { name: "Demand" })).toHaveAttribute("aria-sort", /ending/);
  const before = await rows.allInnerTexts();
  await rows.first().locator("button.hd-open").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("table", { name: / month by month$/ })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("table", { name: "Material Plan" })).toBeVisible();
  await expect.poll(() => rows.allInnerTexts()).toEqual(before);
});

test("the link of a supplier can be hit with a finger", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/plan?open=OM-0001|L");
  const link = page.locator(".nx-press > a").first();
  await expect(link).toBeVisible();
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(24);
});
