/**
 * MO Readiness and the panel of an order (T060, T061) in a browser, switched on and with the made-up answers of
 * src/made.
 */
import { expect, type Page } from "@playwright/test";
import { inside, PHONE, readable, test } from "./made";
import { choose } from "./choose";

const box = (page: Page) => page.locator(".nx-list .hd-scroll");
const panel = (page: Page) => page.getByRole("complementary");
const open = async (page: Page, path: string) => {
  await page.goto(path);
  await expect(page.locator(".nx-list tbody th").or(panel(page).getByRole("heading", { name: "More about it" })).first()).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
};
/** The columns in sight. The last one may lie in part under the fade at the edge (edge.ts), and is then left out; any other that is cut is marked. */
const heads = (page: Page) =>
  box(page).evaluate((e) => {
    const { left, right } = e.getBoundingClientRect();
    const faded = e.closest(".nx-list")!.hasAttribute("data-more");
    return [...e.querySelectorAll("thead th")].flatMap((th) => {
      const [r, said] = [th.getBoundingClientRect(), th.textContent!.trim()];
      return !said || r.left >= right - 1 || (faded && r.right > right + 1) ? [] : [r.right > right + 1 || r.left < left - 1 ? `${said}, cut` : said];
    });
  });
/** The rows that stand whole between the head and the foot of the list. */
const whole = (page: Page) =>
  box(page).evaluate((e) => {
    const { top, bottom } = e.getBoundingClientRect();
    const head = e.querySelector("thead")!.getBoundingClientRect().height;
    return [...e.querySelectorAll("tbody tr")].filter((r) => { const b = r.getBoundingClientRect(); return r.querySelector("th") && b.top >= top + head - 1 && b.bottom <= bottom + 1; }).length;
  });
/** A figure or a head that is cut says something else than it should. */
const cut = (page: Page, of: string) =>
  page.locator(of).evaluateAll((all) => all.filter((e) => (e as HTMLElement).offsetWidth > 0 && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
const EVERY = ["SEC item, order", "Product", "Quantity", "Start", "State", "What holds it", "Can start", "Days late"];

for (const theme of ["light", "dark"] as const)
  test.describe(`at a desk, ${theme}`, () => {
    test.use({ colorScheme: theme, menu: "open", viewport: { width: 1440, height: 900 } });

    test("every column is in sight with the menu open, and whole columns only beside a panel", async ({ page }) => {
      await open(page, "/orders");
      expect(await heads(page)).toEqual(EVERY);
      expect(await cut(page, ".nx-list thead th, .nx-list td[data-kind=number], .nx-list .nx-why")).toEqual([]);
      await inside(page);
      await readable(page);
      await open(page, "/orders?view=data&open=P/MO/26013");
      const beside = await heads(page);
      expect(beside).toEqual(EVERY.slice(0, beside.length));
      expect(beside.length).toBeGreaterThanOrEqual(4);
      await inside(page);
      // The panel stands beside the list and covers nothing of it.
      const [left, right] = [await box(page).boundingBox(), await panel(page).boundingBox()];
      expect(left!.x + left!.width).toBeLessThanOrEqual(right!.x + 1);
      await readable(page);
    });
  });

for (const menu of ["open", "closed"] as const)
  test.describe(`1280 by 720, the menu ${menu}`, () => {
    test.use({ menu, viewport: { width: 1280, height: 720 } });
    test("shows eight rows or more, and nothing moves sideways", async ({ page }) => {
      await open(page, "/orders");
      expect(await whole(page)).toBeGreaterThanOrEqual(8); // nine until names took two lines (A055)
      const seen = await heads(page);
      expect(seen).toEqual(EVERY.slice(0, seen.length));
      expect(seen).toContain("What holds it");
      await inside(page);
    });
  });

test.describe("on a desk", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("one of Overview's links, a filter, a row and Back", async ({ page }) => {
    await open(page, "/orders?view=data&unconfirmed=1");
    await expect(page.getByRole("button", { name: /^Delivery date unconfirmed 103$/ })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".hd-table-foot")).toContainText("103 orders");
    await choose(page.getByRole("combobox", { name: "Start" }), "old");
    await expect(page).toHaveURL(/start=old/);
    await expect(page.locator(".hd-table-foot")).not.toContainText("103 orders");
    const left = await page.locator(".hd-table-foot").innerText();
    await page.locator(".nx-list tbody th button").first().click();
    await expect(panel(page)).toBeVisible();
    await panel(page).getByRole("link", { name: /^Open the message to/ }).first().click();
    await expect(page).toHaveURL(/\/procurement/);
    await page.goBack();
    await expect(panel(page)).toBeVisible();
    await page.goBack();
    await expect(panel(page)).toHaveCount(0);
    expect(await page.locator(".hd-table-foot").innerText()).toBe(left);
    await expect(page).toHaveURL(/start=old/);
  });

  test("the reason of 12 orders, by keyboard", async ({ page }) => {
    await open(page, "/orders?view=ready");
    const ticks = page.locator(".nx-list tbody").getByRole("checkbox");
    for (let i = 0; i < 12; i++) { await ticks.nth(i).focus(); await page.keyboard.press("Space"); }
    await page.getByRole("button", { name: "Say why 12 orders did not start" }).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Why did 12 orders not start?" });
    await expect(dialog).toBeVisible();
    await readable(page);
    await dialog.getByRole("radio", { name: "Postponed" }).focus();
    await page.keyboard.press("Space");
    await dialog.getByRole("button", { name: "Write it for 12 orders" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("The reason of 12 orders is written.")).toBeVisible();
    await expect(dialog).toHaveCount(0);
  });

  test("order panel: opens by key, leads to a part and back, closes with Escape", async ({ page }) => {
    await open(page, "/orders");
    const parent = await page.evaluate(async () => {
      const { rows } = (await (await fetch("/api/orders?revision=7&months=6")).json()) as { rows: { ref: string; n: number; parentN: number | null }[] };
      const part = rows.find((r) => r.parentN !== null && rows.some((o) => o.n === r.parentN))!;
      return { ref: rows.find((r) => r.n === part.parentN)!.ref, part: part.ref };
    });
    const row = page.locator(".nx-list tbody th button", { hasText: parent.ref });
    await page.getByRole("searchbox", { name: "Search the orders" }).fill(parent.ref);
    await expect(page).toHaveURL(/q=/);
    await row.focus();
    await page.keyboard.press("Enter");
    await expect(panel(page).getByRole("heading", { name: "Made for it" })).toBeVisible();
    await panel(page).getByRole("button", { name: parent.part }).click();
    await expect(panel(page).getByRole("heading", { name: "It is a part of" })).toBeVisible();
    await page.goBack();
    await expect(panel(page).getByRole("heading", { name: "Made for it" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/\bsteps?\b/i);
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    await expect(row).toBeVisible();
  });
});

for (const theme of ["light", "dark"] as const)
  test.describe(`on a phone, ${theme}`, () => {
    test.use({ ...PHONE, colorScheme: theme });

    test("order, state and what holds it stand first, and nothing is cut off", async ({ page }) => {
      await open(page, "/orders?view=data");
      const first = page.locator(".nx-list tbody tr").first();
      await expect(first).toContainText(/P\/MO\/\d+/);
      await expect(first).toContainText("Data Issue");
      await expect(first).toContainText(/late/);
      expect(await whole(page)).toBeGreaterThanOrEqual(5);
      await inside(page);
      await readable(page);
    });

    test("order panel: it takes the place of the list, with the way back on top", async ({ page }) => {
      await open(page, "/orders?view=data");
      const first = page.locator(".nx-list tbody th button").first();
      const ref = /P\/\w+\/\d+/.exec(await first.innerText())![0];
      await first.click();
      await expect(panel(page).getByText(ref, { exact: true })).toBeVisible();
      await expect(box(page)).toBeHidden();
      const back = page.getByRole("button", { name: "Back to the list" });
      expect((await back.boundingBox())!.y).toBeLessThan((await panel(page).boundingBox())!.y);
      await expect(panel(page).getByRole("heading", { name: "More about it" })).toBeVisible();
      await inside(page);
      expect(await cut(page, ".hd-panel td, .hd-panel th, .hd-panel p, .hd-panel li")).toEqual([]);
      await readable(page);
      // Five figures of seven digits have their room too.
      await page.locator(".nx-shares td span").evaluateAll((all) => all.forEach((e) => { e.textContent = "1,234,567"; }));
      expect(await cut(page, ".nx-shares, .nx-shares td")).toEqual([]);
      await inside(page);
      await back.click();
      await expect(panel(page)).toHaveCount(0);
      await expect(first).toBeVisible();
      await expect(page).toHaveURL(/view=data$/);
    });
  });
