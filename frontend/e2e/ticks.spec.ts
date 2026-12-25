/** Rows that are ticked (A072): what stands over them is whole, can be read and lies over nothing. What it adds up and sends: src/ticks.test.tsx. */
import { expect, type Page } from "@playwright/test";
import { cut, inside, readable, test } from "./made";

const PAGES = ["/orders", "/materials", "/shortages", "/procurement", "/procurement?view=material"];
const box = (page: Page) => page.locator("tbody tr:not(.nx-group) .hd-box");
const tick = async (page: Page, many: number) => {
  for (let i = 0; i < many; i++) await box(page).nth(i).check();
  await expect(page.locator(".hd-bulk strong")).toHaveText(`${many} chosen`);
};

for (const [name, width, size, colorScheme] of [
  ["1440", 1440, "normal", "light"],
  ["1440 in the dark", 1440, "normal", "dark"],
  ["1024", 1024, "normal", "light"],
  ["1280 in the largest letters", 1280, "larger", "light"],
  ["700", 700, "normal", "light"],
] as const)
  test.describe(name, () => {
    test.use({ viewport: { width, height: 800 }, colorScheme });
    test("the bar over ticked rows is whole on every list", async ({ page }) => {
      test.slow(); // five pages in one
      await page.addInitScript((text) => localStorage.setItem("hadi.size", JSON.stringify({ text, room: "compact" })), size);
      for (const at of PAGES) {
        await page.goto(at);
        await tick(page, 4);
        await inside(page);
        await expect(async () => expect(await cut(page), at).toEqual([])).toPass({ timeout: 5000 });
        // It pushes the list down and covers no row of it, and nothing in it lies over anything else.
        const { over, below } = await page.evaluate(() => {
          const of = (e: Element) => e.getBoundingClientRect();
          const bar = document.querySelector(".hd-bulk")!;
          const parts = [...bar.querySelectorAll("strong, dt, dd, button")].map((e) => ({ says: e.textContent, ...of(e).toJSON() }) as DOMRect & { says: string });
          const over = parts.flatMap((a, i) => parts.slice(i + 1).flatMap((b) => (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1 ? [`${a.says} / ${b.says}`] : [])));
          return { over, below: of(document.querySelector(".hd-scroll:has(> table), .nx-room, .hd-table")!).top - of(bar).bottom };
        });
        expect(over, at).toEqual([]);
        expect(below, at).toBeGreaterThanOrEqual(-1);
        expect(await page.locator("tbody tr:not(.nx-group)").count(), at).toBeGreaterThan(3);
        // At 700 a heading of Procurement far below the edge has two lines and is guessed at one until it is drawn: it covers its own button there, with ticks or without.
        if (width > 700) await readable(page);
      }
    });
  });

test("a ticked row of Procurement wears the colour that a ticked row wears elsewhere", async ({ page }) => {
  const colour = async (at: string) => {
    await page.goto(at);
    await tick(page, 1);
    await page.mouse.move(0, 0);
    return page.locator("tbody tr:has(.hd-box:checked):not(.nx-group) > :last-child").evaluate((e) => getComputedStyle(e).backgroundColor);
  };
  expect(await colour("/procurement")).toBe(await colour("/shortages"));
});

test("on paper Procurement has no ticks and no bar", async ({ page }) => {
  await page.goto("/procurement");
  await tick(page, 2);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".hd-bulk")).toBeHidden();
  await expect(page.locator(".nx-groups .hd-box").filter({ visible: true })).toHaveCount(0);
});

test("the space bar ticks, and the focus stays in the list", async ({ page }) => {
  await page.goto("/procurement");
  await box(page).nth(1).focus();
  await page.keyboard.press("Space");
  await expect(page.locator(".hd-bulk strong")).toHaveText("1 chosen");
  await expect(box(page).nth(1)).toBeFocused();
});

test("on paper the other lists have no ticks either, and their columns stand under their heads", async ({ page }) => {
  for (const at of ["/shortages", "/materials"]) {
    await page.goto(at);
    await tick(page, 1);
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".hd-table .hd-box").filter({ visible: true })).toHaveCount(0);
    const [head, cell] = await page.locator(".hd-table").first().evaluate((t) => [t.querySelector("thead th:not(.hd-lead)")!, t.querySelector("tbody tr:has(.hd-box) > :not(.hd-lead)")!].map((e) => { const { left, width } = e.getBoundingClientRect(); return [left, width]; }));
    expect(cell).toEqual(head);
    expect(head![1]).toBeGreaterThan(80); // the code keeps its own width, not that of the ticks
    await page.emulateMedia({ media: "screen" });
  }
});
