/** A page is found as it was left (`useStay` in hooks.ts): in a browser, with the place in the list. The rules one by one: src/stays.test.tsx. */
import { expect, type Page } from "@playwright/test";
import { inside, PHONE, readable, SCREENS, test } from "./made";

const LISTS = ["/orders?view=late&start=come&q=MO", "/procurement?action=late&origin=import&q=a", "/shortages?action=purchase&q=a", "/materials?view=all&q=a", "/reports/requirements?q=a", "/tasks?view=all&q=a", "/settings/activity?q=a"];
const clear = (page: Page) => page.getByRole("button", { name: /^Clear \d+: / });
const goes = async (page: Page, name: string) => {
  if (page.viewportSize()!.width < 900) await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("navigation", { name: "Menu" }).filter({ visible: true }).getByRole("link", { name }).click();
};
/** The address is there before the page is, and until then the menu is still that of the page before: a press on its entry begins that one anew. */
const stands = (page: Page, title: string) => expect(page.locator("#hd-main").getByRole("heading", { level: 1, name: title })).toBeAttached();
const at = (page: Page) => page.evaluate(() => location.pathname + location.search);
const top = (page: Page) => page.locator(".nx-list .hd-scroll").evaluate((e) => e.scrollTop);
const first = (page: Page) => page.locator(".nx-list tbody tr:not([aria-hidden])").evaluateAll((rows) => {
  const under = document.querySelector(".nx-list thead")!.getBoundingClientRect().bottom;
  return rows.find((r) => r.getBoundingClientRect().bottom > under + 4)?.textContent;
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test("the filters, the order and the place in the list are there again, also after a reload", async ({ page }) => {
    await page.goto("/materials?view=all&months=3");
    await page.getByRole("searchbox").fill("a");
    await expect(clear(page)).toHaveText("Clear 1");
    await page.getByRole("columnheader", { name: /^Description/ }).getByRole("button", { name: "Description" }).first().click();
    const list = page.locator(".nx-list .hd-scroll");
    await list.hover();
    await page.mouse.wheel(0, 400);
    await expect.poll(() => top(page)).toBeGreaterThan(200);
    await page.waitForTimeout(300); // the place is written down once the list stands still
    const [was, row] = [await at(page), await first(page)];
    const same = async () => {
      await expect.poll(() => at(page)).toBe(was);
      await expect(page.getByRole("searchbox")).toHaveValue("a");
      await expect(page.locator("th[aria-sort$=ending]")).toContainText("Description");
      await expect.poll(() => first(page)).toBe(row);
    };
    await goes(page, "Procurement");
    await stands(page, "Procurement");
    await goes(page, "Explorer");
    await same();
    await page.reload(); // the page itself, too
    await same();
    await goes(page, "Procurement");
    await stands(page, "Procurement");
    await page.reload();
    await expect(page.locator(".nx-list tbody td").first()).toBeVisible();
    await goes(page, "Explorer");
    await same();
    await clear(page).click();
    await expect(clear(page)).toHaveCount(0);
    await expect(page.getByRole("searchbox")).toHaveValue("");
  });
  test("what is ticked in the head of a column is there again too, and has one button that takes it off", async ({ page }) => {
    await page.goto("/plan");
    const month = page.getByRole("columnheader", { name: "Month Filter: Month" });
    await month.hover();
    await month.getByRole("button", { name: "Filter: Month" }).click();
    await page.waitForTimeout(600); // a second press beside the first is passed over at once
    await page.locator(".hd-float input[type=checkbox]").nth(1).click();
    await page.keyboard.press("Escape");
    await expect(clear(page)).toHaveText("Clear 1");
    await expect(page.getByRole("button", { name: "Clear filters" })).toBeHidden();
    await goes(page, "Procurement");
    await stands(page, "Procurement");
    await goes(page, "Plan");
    await expect(clear(page)).toHaveText("Clear 1");
    await clear(page).click();
    await expect(clear(page)).toHaveCount(0);
  });
  test("a page opened by its address has nothing of the page that stood in the tab before", async ({ page }) => {
    await page.goto("/plan");
    const month = page.getByRole("columnheader", { name: "Month Filter: Month" });
    await month.hover();
    await month.getByRole("button", { name: "Filter: Month" }).click();
    await page.waitForTimeout(600); // a second press beside the first is passed over at once
    await page.locator(".hd-float input[type=checkbox]").nth(1).click();
    await page.keyboard.press("Escape");
    await expect(clear(page)).toHaveText("Clear 1");
    await page.goto("/reports/projection");
    await expect(page.locator(".nx-list tbody td").first()).toBeVisible();
    await expect(page.locator(".nx-list .hd-table-foot")).not.toContainText(/\d of [\d,]+ months/);
    await expect(clear(page)).toHaveCount(0);
    await page.goBack();
    await expect(clear(page)).toHaveText("Clear 1");
  });
  test("the search and the ring lead back to it as the menu does", async ({ page }) => {
    const was = "/orders?view=late&q=MO";
    await page.goto(was);
    await expect(clear(page)).toBeVisible();
    await goes(page, "Procurement");
    await stands(page, "Procurement");
    await expect(page.locator(".nx-groups")).toBeVisible(); // the address is there before the page
    await page.keyboard.press("Control+K");
    await page.getByRole("option", { name: /MO Readiness/ }).first().click();
    await expect.poll(() => at(page)).toBe(was);
    await goes(page, "Procurement");
    await stands(page, "Procurement");
    await expect(page.locator(".nx-groups")).toBeVisible(); // the address is there before the page
    await page.locator(".nx-foot").getByRole("button", { name: /^Actions/ }).click();
    const piece = (name: RegExp) => page.locator(".nx-ring").getByRole("menuitem", { name });
    for (const name of [/^Go to/, /^MO Readiness/]) {
      await expect(piece(name)).toBeVisible();
      let at: Awaited<ReturnType<ReturnType<typeof piece>["boundingBox"]>> = null;
      await expect.poll(async () => (at = await piece(name).boundingBox())).not.toBeNull(); // the pieces change places just then
      const { x, y, width, height } = at!;
      await page.mouse.click(x + width / 2, y + height / 2);
    }
    await expect.poll(() => at(page)).toBe(was);
  });
});

test.describe("on a phone", () => {
  test.use(PHONE);
  test("a page is found with its filters, and one press takes them off", async ({ page }) => {
    await page.goto("/orders?view=late&q=MO");
    await expect(clear(page)).toBeVisible();
    await goes(page, "Procurement");
    await stands(page, "Procurement");
    await goes(page, "Readiness");
    await expect.poll(() => at(page)).toBe("/orders?view=late&q=MO");
    await clear(page).click();
    await expect.poll(() => at(page)).toBe("/orders?view=late");
  });
});

for (const { name, of } of [...SCREENS, { name: "768", of: { viewport: { width: 768, height: 1024 } } }, { name: "1920", of: { viewport: { width: 1920, height: 1080 } } }])
  for (const colorScheme of ["light", "dark"] as const)
    test.describe(`${name}, ${colorScheme}`, () => {
      test.use({ ...of, colorScheme });
      test("how many filters are on can be read on every page, and lies over nothing", async ({ page }) => {
        test.slow(); // seven pages in one
        for (const path of LISTS) {
          await page.goto(path);
          await expect(clear(page), path).toBeVisible();
          await page.waitForTimeout(300);
          const { over, lines } = await clear(page).evaluate((e) => {
            const bar = e.closest(".hd-toolbar, .hd-pagebar")!;
            const all = [...bar.querySelectorAll("button, input, a")].filter((x) => x.checkVisibility()).map((x) => ({ x, at: x.getBoundingClientRect() }));
            const mine = e.getBoundingClientRect();
            const over = all.filter(({ x, at }) => !x.contains(e) && !e.contains(x) && at.width && at.left < mine.right - 0.5 && at.right > mine.left + 0.5 && at.top < mine.bottom - 0.5 && at.bottom > mine.top + 0.5).map(({ x }) => x.textContent);
            return { over, lines: Math.round(bar.getBoundingClientRect().height / mine.height) };
          });
          expect(over, path).toEqual([]);
          if (name === "1440" || name === "1920") expect(lines, `${path} stands on one line`).toBe(1);
          await inside(page);
          await readable(page, ".hd-main");
        }
      });
    });
