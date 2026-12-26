/**
 * Material Explorer by week, by half month and from a later month on (T081), in a browser: the period without a day
 * after the last week of the first month, the two columns that stand still beside fifty others, and that nothing is cut.
 * It serves the page itself with the answers of src/made.
 */
import { expect, type Page } from "@playwright/test";
import { BAR, PHONE, SCREENS, cut, inside, readable, test, wider } from "./made";
import { choose } from "./choose";

/** Twelve months of weeks, each figure as wide as it can be: seven figures below zero, and under it what is missing on a day. */
const largest = (page: Page) =>
  page.addInitScript(() => {
    let made = window.fetch;
    const wide = async (url: RequestInfo | URL, init?: RequestInit) => {
      const answer = await made(url, init);
      if (!/^\/api\/materials\?.*(by|from)=/.test(String(url))) return answer;
      const said = (await answer.json()) as { periods: { first: string; last: string | null }[]; rows: Record<string, unknown>[] };
      const one = said.periods.filter((p) => p.first.startsWith("2026-12"));
      said.periods = Array.from({ length: 12 }, (_, i) => `${2026 + Math.floor((11 + i) / 12)}-${String(((11 + i) % 12) + 1).padStart(2, "0")}`)
        .flatMap((m, i) => one.filter((p) => !i || p.last).map((p) => ({ first: p.first.replace("2026-12", m), last: p.last?.replace("2026-12", m) ?? null })));
      for (const [n, r] of said.rows.entries()) {
        Object.assign(r, { onHand: 9_999_999, held: 9_999_999, opening: 9_999_999, credit: 9_999_999 });
        r.balances = said.periods.map((_, i) => ((i + n) % 3 ? -9_999_999 : 9_999_999));
        r.missed = said.periods.map((p, i) => (n === 1 && p.last && (i + n) % 3 === 0 ? { day: p.last, qty: -9_999_999 } : null));
        r.hangs = said.periods.map(() => false);
      }
      return new Response(JSON.stringify(said), { status: answer.status });
    };
    Object.defineProperty(window, "fetch", { get: () => wide, set: (f: typeof fetch) => (made = f) });
  });
/** Without the tick that stands before them. */
const heads = (page: Page) => page.locator(".nx-list th[scope=col]:not(.hd-lead)");

for (const letters of ["ours", "the system's"] as const)
  for (const width of [1280, 1440])
    test(`by week over twelve months nothing is cut and two columns stand still, on ${width}, in letters of ${letters}`, async ({ page }) => {
      await page.setViewportSize({ width: width - BAR, height: 900 });
      await largest(page);
      await page.goto("/materials?view=all&by=week&months=12");
      await expect(heads(page)).toHaveCount(6 + 49);
      if (letters !== "ours") await wider(page);
      await expect(page.locator(".nx-missed").first()).toBeVisible();
      await expect.poll(() => cut(page)).toEqual([]);
      await inside(page);
      const still = async () => [(await heads(page).nth(0).boundingBox())!.x, (await heads(page).nth(1).boundingBox())!.x];
      const before = await still();
      const box = page.locator(".nx-list .hd-scroll");
      for (const to of [1500, 99_999]) {
        await box.evaluate((b, x) => (b.scrollLeft = x), to);
        await expect.poll(() => cut(page)).toEqual([]);
        expect(await still()).toEqual(before);
      }
      const last = (await heads(page).last().boundingBox())!;
      expect(last.x + last.width).toBeLessThanOrEqual(width - BAR + 0.5);
    });

for (const theme of ["light", "dark"] as const)
  for (const screen of SCREENS)
    test.describe(`${screen.name}, ${theme}`, () => {
      test.use(screen.of);
      test("by week: chosen, read, opened, and Back", async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto("/materials?view=all&months=3");
        if (screen.of === PHONE) await page.getByRole("button", { name: /^Filters/ }).click();
        await choose(page.getByRole("combobox", { name: "Cut the months" }), "By week");
        await expect(page).toHaveURL(/by=week/);
        if (screen.of === PHONE) await page.keyboard.press("Escape");
        await expect(heads(page).filter({ hasText: "No date yet" })).toHaveCount(1);
        await expect(page.getByText(/“No date yet”: Overdue Incoming — Delivery Date Unconfirmed/)).toBeVisible();
        await expect.poll(() => cut(page)).toEqual([]);
        await inside(page);
        await readable(page);
        const row = page.locator("tbody tr").filter({ has: page.getByRole("button", { name: "RM-01", exact: true }) });
        await row.getByRole("button", { name: /^−62\.5/ }).click();
        const panel = page.getByRole("complementary");
        await expect(panel.getByRole("heading", { name: /^Balance at the end of 8–14 Dec 2026/ })).toBeVisible();
        await readable(page, ".hd-panel");
        await inside(page);
        await page.goBack();
        await expect(panel).toBeHidden();
        await expect(page).toHaveURL(/by=week/);
        if (screen.of === PHONE) return; // its menu is behind a button of its own
        // From another page Back brings the same weeks.
        await page.getByRole("navigation").getByRole("link", { name: "Readiness" }).click();
        await expect(page).toHaveURL(/orders/);
        await page.goBack();
        await expect(heads(page).filter({ hasText: "No date yet" })).toHaveCount(1);
      });
    });

test("from a later month on, the first figure is what is carried in", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/materials?view=all&months=3");
  await choose(page.getByRole("combobox", { name: "First month" }), "From Jan 2027");
  await expect(heads(page).nth(5)).toHaveText("Carried in");
  await expect(page.getByText(/Carried in is the balance at the end of December 2026/)).toBeVisible();
  await expect.poll(() => cut(page)).toEqual([]);
  await page.reload();
  await expect(heads(page).nth(5)).toHaveText("Carried in");
  await readable(page);
});
