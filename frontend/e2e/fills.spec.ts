/** What a page holds reaches from its one edge to the other, on every page and on wide screens (the owner's rule of 25 December 2026). A new page is added here. */
import { expect } from "@playwright/test";
import { inside, test } from "./made";

const PAGES = ["/overview", "/overview?view=weeks", "/materials?view=all", "/materials?view=all&show=map&by=week", "/plan", "/orders?view=all", "/orders?view=all&show=timeline", "/orders/map", "/orders/map?of=P/MO/26559", "/orders/compare", "/materials/compare", "/procurement/compare", "/shortages", "/shortages?view=plans", "/procurement", "/following", "/following?view=materials", "/reports", "/reports/shortages", "/reports/mine", "/tasks", "/tasks?view=notices", "/data/twice", "/data?made=mine", "/data?made=", "/settings", "/settings/rules", "/settings/accounts", "/settings/rights", "/settings/assistant", "/settings/activity", "/settings/errors", "/account", "/guide"];

for (const width of [1440, 1920, 2560])
  test(`nothing is parked at one side at ${width}`, async ({ page }) => {
    test.slow(); // all pages in one
    await page.setViewportSize({ width, height: 945 });
    for (const at of PAGES) {
      await page.goto(at);
      await expect(page.locator("main .hd-loading")).toHaveCount(0);
      await expect(page.locator("main :is(table, [role=grid], form, dl, ol, .hd-empty, .nx-notices ul)").first(), at).toBeVisible();
      // At the top of each thing that holds something, one of them must come near the far edge: a line of words alone may end before it.
      const short = await page.locator("main").first().evaluate((main) => {
        const edge = main.getBoundingClientRect().right;
        const near = 0.06 * main.clientWidth;
        const seen = (of: string) => [...main.querySelectorAll<HTMLElement>(of)].filter((e) => e.offsetParent && e.clientHeight && !e.closest("header, nav, .hd-pagebar, .hd-toolbar, .nx-where, .hd-table-foot, .nx-guide-list, td, th")).map((e) => ({ e, at: e.getBoundingClientRect() }));
        const things = seen("form, dl, ul, ol, .hd-table-wrap, .nx-dates, .hd-drop, .nx-over-box, .nx-band, .nx-plot, .nx-morning").filter(({ e }) => !e.parentElement!.closest(".nx-plot, .nx-morning")); // a chart is one thing, with its axis, and so is the line of the morning with its buttons
        const beside = [...things, ...seen("p, .nx-excel")];
        const reach = (y: number) => Math.max(...beside.filter(({ at }) => at.top <= y + 12 && at.bottom >= y).map(({ at }) => at.right));
        return things.filter(({ at }) => reach(at.top + 4) < edge - near).map(({ e, at }) => `${e.tagName}.${e.className} ends at ${Math.round(at.right)} of ${Math.round(edge)}`);
      });
      expect(short, at).toEqual([]);
      await inside(page);
    }
  });

test("a long list of files does not stretch what stands beside it", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 945 });
  await page.goto("/data?made=");
  const check = page.getByRole("button", { name: "Check the files" });
  await expect(check).toBeVisible();
  const high = (await check.boundingBox())!.height;
  await page.locator('input[type="file"]').setInputFiles(["a", "b", "c", "d", "e"].map((n) => ({ name: `${n}.xlsx`, mimeType: "application/octet-stream", buffer: Buffer.from("made up") })));
  await expect(page.getByText("e.xlsx")).toBeVisible();
  expect((await check.boundingBox())!.height).toBe(high);
});
