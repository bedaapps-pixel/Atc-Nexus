/** What moving a long list costs, in a browser: its table draws only when other rows are due, there is never room without rows, and a press on the move is not lost. */
import { expect, type Page } from "@playwright/test";
import { test } from "./made";

const room = (page: Page) => page.locator(".nx-list .hd-scroll");
const opens = async (page: Page, at: string) => {
  await page.goto(at);
  await expect(page.locator(".nx-list tbody th").first()).toBeVisible();
  await expect(page.locator(".nx-curtain")).toBeHidden();
  const box = (await room(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 200);
};

test("the rows of a long list are drawn seldom, and always where somebody looks", async ({ page }) => {
  await opens(page, "/orders?view=all&months=12");
  await room(page).evaluate((b) => {
    const seen = { steps: 0, drawn: 0, bare: 0, lit: 0 };
    (window as never as { seen: object }).seen = seen;
    new MutationObserver(() => seen.drawn++).observe(b.querySelector("tbody")!, { childList: true });
    document.addEventListener("scroll", () => requestAnimationFrame(() => {
      seen.steps++;
      const [from, to] = [b.querySelector("thead tr:last-child th")!.getBoundingClientRect().bottom, b.getBoundingClientRect().top + b.clientHeight];
      const rows = [...b.querySelectorAll("tbody tr[data-row]")].map((r) => r.getBoundingClientRect());
      const ends = b.scrollTop + b.clientHeight > b.scrollHeight - 200;
      if (rows[0]!.top > from + 1 || (!ends && rows.at(-1)!.bottom < to - 1)) seen.bare++;
      if (b.querySelector("tbody tr:hover")) seen.lit++;
    }), true);
  });
  for (let i = 0; i < 25; i++) {
    await page.mouse.wheel(0, 40);
    await page.waitForTimeout(20);
  }
  const seen = await page.evaluate(() => (window as never as { seen: { steps: number; drawn: number; bare: number; lit: number } }).seen);
  expect(seen.steps).toBeGreaterThan(10);
  expect(seen.bare).toBe(0);
  expect(seen.lit).toBeLessThan(seen.steps / 3); // the first steps, before it is known that the list moves
  expect(seen.drawn).toBeLessThan(seen.steps / 2);
  await expect(room(page).locator("tbody tr:hover")).toHaveCount(1); // once it stands, the row under the mouse is lit again
});

test("a press while the list still moves opens the row that is seen under it", async ({ page }) => {
  await opens(page, "/materials?view=all&months=12");
  const open = page.locator(".nx-list tbody .hd-open").nth(4);
  const at = (await open.boundingBox())!;
  await page.mouse.move(at.x + 5, at.y + at.height / 2);
  // As one hand does it: the press comes in the same moment as the last step.
  await room(page).evaluate((b) => { b.scrollTop = 1; });
  await expect(page.locator(".nx-glass[data-over]")).toHaveCount(1);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator("#hd-main aside")).toBeVisible();
});

test("the mark that covers the page as it opens does not go on moving unseen", async ({ page }) => {
  await opens(page, "/orders");
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && (a.effect as KeyframeEffect).target?.closest(".nx-curtain")).length)).toBe(0);
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && (a.effect as KeyframeEffect).target?.closest(".hd-side .nx-mark")).length)).toBe(5);
});
