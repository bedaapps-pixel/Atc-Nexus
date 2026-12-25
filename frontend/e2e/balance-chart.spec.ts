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
      said.months.forEach((m, i) => Object.assign(m, { demand: 9_999_999.99, incoming: 9_999_999.99, closing: i % 2 ? -9_999_999.99 : 9_999_999.99 }));
      return new Response(JSON.stringify(said), { status: answer.status });
    };
    Object.defineProperty(window, "fetch", { get: () => wide, set: (f: typeof fetch) => (real = f) });
  });
const PANEL = "/materials?view=all&open=CR-0015|KG";
const chart = (page: Page) => page.getByRole("figure", { name: /^(Below zero at the end of|No month ends)/ });
/** Every word of the chart, and what stands beside the pointer, lies on its card or on the panel around it. */
const outside = (page: Page) =>
  page.evaluate(() => {
    const card = document.querySelector(".hd-chart")!;
    const edge = card.getBoundingClientRect();
    const room = (card.closest(".hd-panel, .nx-page") ?? document.body).getBoundingClientRect();
    const over = (of: Element, box: DOMRect) => { const r = of.getBoundingClientRect(); return r.left < box.left - 0.5 || r.right > box.right + 0.5; };
    return [...[...card.querySelectorAll("text, figcaption, .hd-legend")].filter((t) => over(t, edge)), ...[...card.querySelectorAll(".hd-tip")].filter((t) => over(t, room))].map((t) => t.textContent);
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
          await expect(page.locator(".hd-plot-tip")).toContainText("9,999,999.99");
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
  const said = /Balance (-?[\d.,]+) KG$/.exec((await chart(page).getByRole("button", { name: /^Jan: / }).getAttribute("aria-label"))!)![1]!.replace("-", "−");
  await expect(panel.locator(".hd-sum").first()).toContainText(said);
  await expect(panel.getByRole("table", { name: "CR-0015 month by month" }).locator("tbody tr").nth(1)).toContainText(said);
  await page.goBack();
  await expect(panel).toBeHidden();
});

test("it is on the paper too", async ({ page }) => {
  await page.goto("/plan?open=CR-0015|KG");
  await page.emulateMedia({ media: "print" });
  await expect(chart(page).locator("svg")).toBeVisible();
  await expect(chart(page).getByRole("button", { name: "Show as a table" })).toBeHidden();
});
