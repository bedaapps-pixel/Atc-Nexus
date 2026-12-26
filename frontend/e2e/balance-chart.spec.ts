/** The chart of a material, in a browser: whole on every width with the largest figures, read and pressed without a mouse, light, dark and on paper. */
import { expect, type Page } from "@playwright/test";
import { BAR, inside, readable, test, wider } from "./made";

/** Seven figures with two decimals, above and below zero. */
const largest = (page: Page) =>
  page.addInitScript(() => {
    let real = window.fetch;
    const wide = async (url: RequestInfo | URL, init?: RequestInit) => {
      const answer = await real(url, init);
      if (!/^\/api\/materials\/\d+(\?|$)/.test(String(url))) return answer;
      const said = (await answer.json()) as { months: Record<string, unknown>[] };
      said.months.forEach((m, i) => Object.assign(m, { demand: 9_999_999.99, dated: 9_999_999.99, credit: 9_999_999.99, incoming: 9_999_999.99, closing: i % 2 ? -9_999_999.99 : 9_999_999.99 }));
      return new Response(JSON.stringify(said), { status: answer.status });
    };
    Object.defineProperty(window, "fetch", { get: () => wide, set: (f: typeof fetch) => (real = f) });
  });
const PANEL = "/materials?view=all&open=CR-0015|KG";
const chart = (page: Page) => page.getByRole("figure", { name: /^(Below zero at the end of|No month ends)/ });
/** Whatever stands out of the card: a word, the axis, or what stands beside the pointer. What moves in its frame may. */
const outside = (page: Page) =>
  page.evaluate(() => {
    const card = document.querySelector(".nx-plot")!;
    const edge = card.getBoundingClientRect();
    const words = [...card.querySelectorAll("figcaption > *, .hd-legend > li, .nx-plot-axis > li, .nx-plot-tip, .nx-plot-tip *, .nx-plot-frame")];
    return words.filter((t) => { const r = t.getBoundingClientRect(); return r.left < edge.left - 0.5 || r.right > edge.right + 0.5; }).map((t) => t.textContent);
  });

for (const theme of ["light", "dark"] as const)
  for (const width of [1440 - BAR, 1280 - BAR, 390, 360])
    test(`the largest figures stand whole in it on ${width}, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize({ width, height: 900 });
      await largest(page);
      for (const address of [PANEL, "/plan?open=CR-0015|KG"]) {
        await page.goto(address);
        await expect(chart(page)).toBeVisible();
        await wider(page);
        const months = chart(page).getByRole("button", { name: /: Demand / });
        for (const month of [months.first(), months.last()]) {
          await month.hover();
          await expect(page.locator(".nx-plot-tip")).toContainText("9,999,999.99");
          await expect.poll(() => outside(page), `${address}, ${await month.getAttribute("aria-label")}`).toEqual([]);
        }
        await inside(page);
        await readable(page);
      }
    });

test("a month opens what makes its balance, from the keyboard too, and Back closes the panel as before", async ({ page }) => {
  await page.goto("/materials?view=all");
  await page.getByRole("button", { name: "CR-0015", exact: true }).click();
  const panel = page.getByRole("complementary");
  await chart(page).getByRole("button", { name: /^Jan: / }).focus();
  await page.keyboard.press("Enter");
  const sum = panel.getByRole("heading", { name: "Balance at the end of January 2027, in KG" });
  await expect(sum).toBeInViewport();
  // The figure of the chart is the one of the sum and of the table.
  const said = /Balance (−?[\d.,]+) KG$/.exec((await chart(page).getByRole("button", { name: /^Jan: / }).getAttribute("aria-label"))!)![1]!;
  await expect(panel.locator(".hd-sum").first()).toContainText(said);
  await expect(panel.getByRole("table", { name: "CR-0015 month by month" }).locator("tbody tr").nth(1)).toContainText(said);
  await page.goBack();
  await expect(panel).toBeHidden();
});

test("it is on the paper too", async ({ page }) => {
  await page.goto("/plan?open=CR-0015|KG");
  await page.emulateMedia({ media: "print" });
  await expect(chart(page).locator(".nx-plot-frame svg")).toBeVisible();
  await expect(chart(page).getByRole("button", { name: "Show as a table" })).toBeHidden();
  // A browser leaves out what stands behind words, and the marks of the legend with it, unless it is told.
  for (const mark of await chart(page).locator(".hd-legend i").all()) expect(await mark.evaluate((i) => getComputedStyle(i).printColorAdjust)).toBe("exact");
});

test("printed from a dark screen, the line above zero is dark on the paper", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/plan?open=CR-0015|KG");
  await expect(chart(page).locator(".nx-plot-frame svg")).toBeVisible();
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  expect(await chart(page).locator('.nx-plot-line[data-look="rest"]').first().evaluate((l) => getComputedStyle(l).stroke)).toBe("rgb(0, 0, 0)");
});
test("all weeks fill the width of a sheet with their axis, and stand on the screen again after it", async ({ page }) => {
  await page.goto("/materials?view=all&by=week&months=3&open=RM-01|KG");
  await expect(chart(page)).toBeVisible();
  const drawn = () => chart(page).evaluate((c) => {
    const [svg, card] = [c.querySelector(".nx-plot-frame svg")!, c.getBoundingClientRect()];
    const r = svg.getBoundingClientRect();
    const words = [...svg.querySelectorAll("text")].filter((t) => { const w = t.getBoundingClientRect(); return w.left < card.left || w.right > card.right || w.bottom > r.bottom + 1; });
    return { share: r.width / card.width, inside: r.right <= card.right, cut: words.length, axis: svg.textContent.includes("−100") };
  });
  const before = await drawn();
  await page.evaluate(() => { dispatchEvent(new Event("beforeprint")); });
  await page.emulateMedia({ media: "print" });
  const sheet = await drawn();
  expect(sheet.share).toBeGreaterThan(0.93);
  expect(sheet).toMatchObject({ inside: true, cut: 0, axis: true });
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => { dispatchEvent(new Event("afterprint")); });
  await expect.poll(drawn).toEqual(before);
});

/** Letters that stand out of the plot at either end, and those of a table that are broken inside a word or cut. */
for (const width of [1440, 390, 360])
  test(`the first and the last week are whole, and so is the table of the chart, on ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/materials?view=all&by=week&months=3&open=RM-01|KG");
    await expect(chart(page)).toBeVisible();
    await wider(page);
    expect(await chart(page).locator(".nx-plot-frame svg").evaluate((s) => { const r = s.getBoundingClientRect(); return [...s.querySelectorAll("text")].filter((t) => { const w = t.getBoundingClientRect(); return w.left < r.left - 0.5 || w.right > r.right + 0.5; }).map((t) => t.textContent); })).toEqual([]);
    await chart(page).getByRole("button", { name: "Show as a table" }).click();
    for (const cell of await chart(page).locator("tbody :is(th, td)").all()) expect(await cell.evaluate((c) => { const all = document.createRange(); all.selectNodeContents(c); return [all.getClientRects().length, c.scrollWidth <= c.clientWidth + 1]; })).toEqual([1, true]);
    await inside(page);
  });

for (const width of [390, 360])
  test(`a finger hits each week on ${width}, and the axis stays while they move`, async ({ browser, served }) => {
    const page = await (await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true, baseURL: served })).newPage();
    await page.goto("/materials?view=all&by=week&months=3&open=RM-01|KG");
    const weeks = chart(page).getByRole("button", { name: /: Demand / });
    await expect(weeks).toHaveCount(13);
    for (const week of await weeks.all()) expect((await week.boundingBox())!.width).toBeGreaterThanOrEqual(43.9);
    const axis = page.locator(".nx-plot-axis");
    const before = await axis.boundingBox();
    await weeks.last().scrollIntoViewIfNeeded();
    expect((await axis.boundingBox())!.x).toBe(before!.x);
    await inside(page);
    await weeks.last().tap();
    await expect(page.getByRole("heading", { name: /^Balance at the end of 22–28 Feb 2027/ })).toBeInViewport();
    await page.context().close();
  });
