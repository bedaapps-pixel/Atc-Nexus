/**
 * Material Explorer as page 17 has it (T072), in a browser: which columns stand still and which are in sight, that no
 * figure is cut, and that each one opens what makes it. It serves the page itself with the answers of src/made, and
 * needs no Nexus. nexus.spec.ts looks at the same page with files of the size of a plant.
 */
import { expect, type Page } from "@playwright/test";
import { BAR, cut, readable, test, wider } from "./made";

/** Every quantity of the list as wide as it can be: seven figures, below zero where that can be. */
const largest = (page: Page) =>
  page.addInitScript(() => {
    let made = window.fetch;
    const wide = async (url: RequestInfo | URL, init?: RequestInit) => {
      const answer = await made(url, init);
      if (!/^\/api\/materials\?/.test(String(url))) return answer;
      const said = (await answer.json()) as { rows: Record<string, unknown>[] };
      for (const r of said.rows) {
        Object.assign(r, { onHand: 9_999_999, held: 9_999_999, opening: 9_999_999, older: 9_999_999 });
        for (const of of ["demand", "incoming"]) r[of] = (r[of] as unknown[]).map(() => 9_999_999);
        r.balances = (r.balances as unknown[]).map(() => -9_999_999);
      }
      return new Response(JSON.stringify(said), { status: answer.status });
    };
    Object.defineProperty(window, "fetch", { get: () => wide, set: (f: typeof fetch) => (made = f) });
  });
/** Without the tick that stands before them. */
const heads = (page: Page) => page.locator("th[scope=col]:not(.hd-lead)");
for (const letters of ["ours", "the system's"] as const)
  test(`two columns stand still and three whole months are in sight on 1440 beside the menu, in letters of ${letters}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440 - BAR, height: 900 });
    await largest(page);
    await page.goto("/materials?view=all");
    await expect(heads(page).nth(20)).toBeAttached();
    if (letters !== "ours") await wider(page);
    await expect(page.locator("tbody .nx-old").first()).toBeVisible();
    await expect.poll(() => cut(page)).toEqual([]);
    const third = (await heads(page).nth(5 + 3 * 3 - 1).boundingBox())!;
    await expect(heads(page).nth(5 + 3 * 3 - 1)).toContainText("Balance");
    expect(third.x + third.width).toBeLessThanOrEqual(1440 - BAR);
    // Moved to the far end: both stay where they were, and the last month is whole.
    const [code, name] = [(await heads(page).nth(0).boundingBox())!, (await heads(page).nth(1).boundingBox())!];
    await page.locator(".nx-list .hd-scroll").evaluate((box) => (box.scrollLeft = 99_999));
    await expect.poll(() => cut(page)).toEqual([]);
    expect([(await heads(page).nth(0).boundingBox())!.x, (await heads(page).nth(1).boundingBox())!.x]).toEqual([code.x, name.x]);
    const last = (await heads(page).last().boundingBox())!;
    expect(last.x + last.width).toBeLessThanOrEqual(1440 - BAR + 0.5);
  });

test("no figure is cut with 3, 6 and 12 months, at 1280 and 1440, with a panel and without", async ({ page }) => {
  await largest(page);
  await page.goto("/materials?view=all");
  for (const width of [1280, 1440])
    for (const months of [3, 6, 12])
      for (const open of ["", "&open=OM-0001|L"]) {
        await page.setViewportSize({ width, height: 900 });
        const go = `/materials?view=all&months=${months}${open}`;
        // Without loading it anew: that takes seconds each time.
        await page.evaluate((to) => { history.pushState(null, "", to); dispatchEvent(new PopStateEvent("popstate")); }, go);
        await expect(heads(page)).toHaveCount(5 + 3 * months + (open ? await page.locator(".hd-panel th[scope=col]").count() : 0));
        await expect.poll(() => cut(page), `${width}, ${months} months, ${open || "no panel"}`).toEqual([]);
      }
});

for (const theme of ["light", "dark"] as const)
  test(`each figure opens what makes it, by mouse and by keyboard, and Back closes it, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/materials?view=all");
    const row = page.locator("tbody tr").filter({ has: page.locator(".nx-old") }).first();
    const demand = row.locator(".nx-fig").first();
    const figure = (await demand.locator("> span").first().innerText()).trim();
    await demand.click();
    const panel = page.getByRole("complementary");
    await expect(panel.getByRole("heading", { name: /^Demand in / })).toBeVisible();
    // In the list a large figure stands without its decimals.
    const total = parseFloat((await panel.locator(".hd-sum > div").last().locator("dd").innerText()).replaceAll(",", ""));
    expect(Math.abs(total - parseFloat(figure.replaceAll(",", "")))).toBeLessThanOrEqual(0.5);
    await expect(panel.getByText(/^Overdue \w+ \d{4}$/).first()).toBeVisible();
    await readable(page);
    await page.goBack();
    await expect(panel).toBeHidden();
    // Back at the figure that was pressed: only then does the next step begin.
    await expect(demand).toBeFocused();
    // The arrow keys go from the code over the copy buttons and the star to the figures.
    await row.locator("button.hd-open").first().focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
    await expect(demand).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(panel.getByRole("heading", { name: /^Incoming in / })).toBeVisible();
    await expect(panel.locator(":focus")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
  });

test("what is in stock and nobody asks for has a view of its own, on a desk and on a phone", async ({ page }) => {
  await page.goto("/materials");
  await page.getByRole("tab", { name: /Not requested/ }).click();
  await expect(page.getByRole("table", { name: "Material Explorer: Not requested" })).toBeVisible();
  await expect(page).toHaveURL(/view=idle/);
  await readable(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByRole("table", { name: "Material Explorer: Not requested" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator("tbody button.hd-open").first().click();
  await expect(page.getByRole("complementary").getByText("Not requested", { exact: true })).toBeVisible();
});
