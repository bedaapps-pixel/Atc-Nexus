/**
 * Ctrl and K finds what a mail or a call names, and the pages open each other and stand as they were left on the way back
 * (T066; p17, p18), in a browser. It serves the pages with the answers of src/made.
 */
import { expect, type Page } from "@playwright/test";
import { BAR, readable, test, wider } from "./made";

const panel = (page: Page) => page.getByRole("complementary");
const title = (page: Page) => panel(page).getByRole("heading", { level: 2 });
const rows = (page: Page) => page.locator(".nx-list tbody th button.hd-open, .nx-list tbody th button.hd-link");
const box = (page: Page) => page.locator(".nx-list .hd-scroll");
const palette = (page: Page) => page.getByRole("dialog");
const hits = (page: Page) => palette(page).getByRole("option");
async function open(page: Page, address: string) {
  await page.goto(address);
  await expect(page.locator(".nx-list tbody th").first()).toBeVisible({ timeout: 20_000 });
}
async function find(page: Page, text: string) {
  await page.keyboard.press("Control+k");
  await palette(page).getByRole("combobox").fill(text);
}
/** One of each kind, as the made-up plant names it. */
const names = (page: Page) =>
  page.evaluate(async () => {
    const said = (path: string) => fetch(path).then((r) => r.json());
    const { rows: orders } = (await said("/api/orders?revision=7&months=6")) as { rows: { ref: string; soLine: string; sec: string }[] };
    const { calls } = (await said("/api/buying?revision=7&months=6")) as { calls: { key: string; supplier: string }[] };
    const { rows: idle } = (await said("/api/materials/idle?revision=7&q=")) as { rows: { code: string }[] };
    const { purchaseOrders } = (await said("/api/find?revision=7&q=p0")) as { purchaseOrders: { rows: { po: string; months: number | null }[] } };
    return {
      order: orders.find((o) => o.soLine && o.sec)!,
      supplier: calls.find((c) => c.key.startsWith("supplier:"))!.supplier,
      idle: idle[0]!.code,
      po: purchaseOrders.rows.find((r) => r.months !== null)!.po,
    };
  });

test("a part of a number is enough, and each kind leads to its place", async ({ page }) => {
  await open(page, "/materials");
  const { order, supplier, idle, po } = await names(page);

  await find(page, order.ref.slice(-5).toLowerCase());
  await expect(hits(page).filter({ hasText: order.ref })).toHaveCount(1);
  await palette(page).getByRole("combobox").fill(order.ref);
  await expect(hits(page).first()).toContainText(order.ref);
  await page.keyboard.press("Enter");
  await expect(title(page)).toContainText(order.ref);
  await expect(page).toHaveURL(/\/orders\?/);

  await find(page, order.soLine);
  await hits(page).filter({ hasText: /^\S+\s+\d+ orders?/ }).filter({ hasText: order.soLine }).first().click();
  await expect(page.locator(".nx-list tbody")).toContainText(order.soLine);

  await find(page, supplier);
  await hits(page).filter({ hasText: supplier }).first().click();
  await expect(page).toHaveURL(/\/procurement\?/);
  await expect(title(page)).toContainText(supplier);

  // The purchase order stands among the deliveries of whoever is asked.
  await find(page, po);
  await hits(page).filter({ hasText: po }).first().click();
  await expect(panel(page)).toContainText(po);

  await find(page, idle);
  await expect(hits(page).filter({ hasText: idle })).toContainText(/in stock, .+ on hold, no open order asks for it$/);
  await hits(page).filter({ hasText: idle }).click();
  await expect(title(page)).toContainText(idle);
  await expect(panel(page)).toContainText("Not requested");
  await expect(panel(page)).toContainText("On hand");
});

test("nothing found says what can be searched for", async ({ page }) => {
  await open(page, "/materials");
  await find(page, "no such thing");
  await expect(hits(page)).toHaveCount(1);
  await expect(hits(page)).toContainText("Nothing has “no such thing” in it. Type a part of an order, SEC item, sales line, purchase order or supplier");
  await readable(page);
});

test("material, the orders that wait, one order, its supplier, and back three times", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 620 });
  await open(page, "/materials?view=all&months=9");
  /** All that a person left there. */
  const stands = async () => ({
    address: page.url(),
    title: (await panel(page).count()) ? await title(page).innerText() : "",
    foot: await page.locator(".nx-list .hd-table-foot").innerText(),
    down: await box(page).evaluate((e) => Math.round(e.scrollTop)),
    row: await page.locator(".nx-list tbody tr[data-open]").allInnerTexts(),
  });
  const moved = async () => {
    await box(page).evaluate((e) => e.scrollTo(0, 180));
    await expect.poll(() => box(page).evaluate((e) => e.scrollTop)).toBeGreaterThan(20);
  };
  const all = await page.locator(".nx-list .hd-table-foot").innerText();
  await page.getByRole("searchbox", { name: "Search the materials" }).fill("-0");
  await expect(page).toHaveURL(/q=-0/);
  await expect.poll(() => page.locator(".nx-list .hd-table-foot").innerText()).not.toBe(all); // the address changes first: a row pressed while the list narrows is gone from under the hand
  await moved();

  // The first in sight that orders wait for, on a supplier who can be asked.
  const code = await page.evaluate(async () => {
    const { rows: orders } = (await fetch("/api/orders?revision=7&months=9").then((r) => r.json())) as { rows: { held: { kind: string; material: string }[] }[] };
    const asks = orders.flatMap((o) => o.held.filter((h) => h.kind === "confirm").map((h) => h.material));
    const top = document.querySelector(".nx-list .hd-scroll")!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>(".nx-list tbody th button.hd-open")].find((b) => { const r = b.getBoundingClientRect(); return r.top > top.top + 60 && r.bottom < top.bottom && asks.includes(b.innerText); })!.innerText;
  });
  await rows(page).filter({ hasText: code }).click();
  const wait = panel(page).getByRole("link", { name: "Orders that wait" });
  await expect(wait).toBeVisible();
  const material = await stands();
  expect(material.down).toBeGreaterThan(20);
  expect(material.row).toHaveLength(1);

  await wait.click();
  await expect(page).toHaveURL(/\/orders\?/);
  // The address changes first: until the page of the orders is there, the list and the panel of the materials still stand.
  await expect(panel(page)).toHaveCount(0);
  await expect(page.locator(".nx-list tbody th").first()).toBeVisible();
  expect(new URL(page.url()).searchParams.get("months")).toBe("9");
  const orders = await stands();
  await rows(page).first().click();
  const ask = panel(page).locator("li", { hasText: code }).getByRole("link", { name: /^Open the message to/ });
  await expect(ask.first()).toBeVisible();
  const order = await stands();

  await ask.first().click();
  await expect(page).toHaveURL(/\/procurement\?/);
  await expect(panel(page).getByRole("heading", { name: "Message to send" })).toBeVisible();
  await expect(panel(page)).toContainText(code);

  await page.goBack();
  await expect(ask.first()).toBeVisible();
  await expect.poll(stands).toEqual(order);
  await page.goBack();
  await expect(panel(page)).toHaveCount(0);
  await expect.poll(stands).toEqual(orders);
  await page.goBack();
  await expect(wait).toBeVisible();
  await expect.poll(stands).toEqual(material);
});

test("MO Readiness finds a component by a part of its code, and says why a row is there (p18)", async ({ page }) => {
  await open(page, "/orders");
  const code = await page.evaluate(async () => {
    const { rows: orders } = (await fetch("/api/orders?revision=7&months=6").then((r) => r.json())) as { rows: { held: { material: string }[] }[] };
    return orders.flatMap((o) => o.held).find((h) => h.material.length > 4)!.material;
  });
  await page.getByRole("searchbox", { name: "Search the orders" }).fill(code.slice(0, -1).toLowerCase());
  await expect(page.locator(".hd-table-foot")).toContainText(/orders? asks? for a component with “.+” in its code\./);
  await expect(page.locator(".nx-list tbody th").first()).toBeVisible();
});

test("copying a code does not open the row", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "/materials?view=all");
  const row = page.locator(".nx-list tbody tr").first();
  const code = await row.locator("th button.hd-open").innerText();
  await row.getByRole("button", { name: `Copy ${code}`, exact: true }).click();
  await expect(page.getByText(`${code} is copied.`)).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  await expect(panel(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/open=/);
});

for (const theme of ["light", "dark"] as const)
  for (const width of [1440 - BAR, 390])
    test(`what was found is whole and readable on ${width}, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/materials");
      await expect(page.locator(".nx-list").first()).toContainText(/[A-Z]{2}-\d/, { timeout: 20_000 });
      // On a phone there is no Ctrl and K, but a button.
      if (width > 640) await page.keyboard.press("Control+k");
      else await page.getByRole("button", { name: /search/i }).first().click();
      await wider(page);
      for (const text of ["00", "p0", "a"]) {
        await palette(page).getByRole("combobox").fill(text);
        if (text === "a") break; // one letter alone finds pages, and nothing of the plan
        await expect.poll(() => hits(page).count()).toBeGreaterThan(3);
        const cut = await hits(page).evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
        expect(cut).toEqual([]);
        await readable(page);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
