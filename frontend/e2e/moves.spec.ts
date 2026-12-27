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
    const seen = { steps: 0, drawn: 0, bare: 0, open: 0 };
    let stood = b.scrollTop;
    (window as never as { seen: object }).seen = seen;
    new MutationObserver(() => seen.drawn++).observe(b.querySelector("tbody")!, { childList: true });
    document.addEventListener("scroll", () => requestAnimationFrame(() => {
      seen.steps++;
      if (Math.abs(b.scrollTop - stood) >= 8 && !b.querySelector(".nx-glass[data-over]")) seen.open++;
      stood = b.scrollTop;
      const [from, to] = [b.querySelector("thead tr:last-child th")!.getBoundingClientRect().bottom, b.getBoundingClientRect().top + b.clientHeight];
      const rows = [...b.querySelectorAll("tbody tr[data-row]")].map((r) => r.getBoundingClientRect());
      const ends = b.scrollTop + b.clientHeight > b.scrollHeight - 200;
      if (rows[0]!.top > from + 1 || (!ends && rows.at(-1)!.bottom < to - 1)) seen.bare++;
    }), true);
  });
  for (let i = 0; i < 25; i++) {
    await page.mouse.wheel(0, i < 18 ? 120 : -120); // down, and up again
    await page.waitForTimeout(20);
  }
  const seen = await page.evaluate(() => (window as never as { seen: { steps: number; drawn: number; bare: number; open: number } }).seen);
  expect(seen.steps).toBeGreaterThan(10);
  expect(seen.bare).toBe(0);
  expect(seen.open).toBeLessThan(seen.steps / 3); // a pane lies over the rows that run away; a slow machine goes on long after the last turn, and then without it
  expect(seen.drawn).toBeLessThan(seen.steps / 2);
  await expect(room(page).locator("tbody tr:hover")).toHaveCount(1); // once it stands, the row under the mouse is lit again
});

/** A list goes on by itself for a while after a wheel or two fingers: `step` pixels in each picture, also between the press and its end. */
const goesOn = (page: Page, step: number) => room(page).evaluate((b, step) => {
  const goes = () => { b.scrollTop += step; if (b.scrollTop < 60) requestAnimationFrame(goes); };
  goes();
}, step);

test("a press as a list comes to rest opens the row that is seen under it, once", async ({ page }) => {
  await opens(page, "/materials?view=all&months=12");
  const at = (await page.locator(".nx-list tbody .hd-open").nth(4).boundingBox())!;
  await page.mouse.move(at.x + 5, at.y + 3);
  await page.mouse.wheel(0, 1);
  await goesOn(page, 1);
  await page.mouse.down();
  await page.waitForTimeout(40);
  await page.mouse.up();
  await expect(page.locator("#hd-main aside")).toBeVisible();
});

test("a tick as a list comes to rest is one tick, with the mouse and with a finger", async ({ browser }) => {
  for (const hasTouch of [false, true]) {
    const page = await browser.newPage({ hasTouch, viewport: { width: 1280, height: 800 } });
    await opens(page, "/orders?view=all&months=12");
    const box = page.locator(".nx-list tbody .hd-lead input").nth(3);
    await page.mouse.wheel(0, 120);
    await expect.poll(() => room(page).evaluate((b) => b.scrollTop)).toBe(120);
    await expect(page.locator(".nx-glass[data-over]")).toHaveCount(0);
    const at = (await box.boundingBox())!;
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
    await (hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
    await expect(page.locator(".nx-list tbody .hd-lead input:checked")).toHaveCount(1);
    await page.waitForTimeout(300);
    await expect(page.locator(".nx-list tbody .hd-lead input:checked")).toHaveCount(1);
    await page.close();
  }
});

test("the mark that covers the page as it opens does not go on moving unseen", async ({ page }) => {
  await opens(page, "/orders");
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && (a.effect as KeyframeEffect).target?.closest(".nx-curtain")).length)).toBe(0);
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && (a.effect as KeyframeEffect).target?.closest(".hd-side .nx-mark")).length)).toBe(5);
});

/** The rows in sight, and where each stands. */
const places = (page: Page) => room(page).evaluate((b) => {
  const { top, bottom } = b.getBoundingClientRect();
  return [...b.querySelectorAll("tbody tr[data-row]")]
    .map((r) => [Number(r.ariaRowIndex), r.getBoundingClientRect().top - top] as const)
    .filter(([, y]) => y > 60 && y < bottom - top - 60);
});

for (const [at, smaller] of [["/orders?view=all&months=12", false], ["/orders?view=all&months=12", true]] as const)
  test(`once a list stands its rows stay where they are, down and up${smaller ? ", made smaller on the open page" : ""}`, async ({ page }) => {
    await opens(page, at);
    if (smaller) await page.getByRole("button", { name: "Smaller", exact: true }).click();
    // Both ways, among rows that were seen before and among rows that were not.
    for (const [from, step] of [[0, 30], [0, -30], [900, 21], [1500, -30], [0, 30], [6000, -30]] as const) {
      const stands = await room(page).evaluate(async (b, [from, step]) => {
        const next = () => new Promise(requestAnimationFrame);
        if (from) b.scrollTop = from;
        // Also on the way a row goes only as far as the list does, or whoever reads it loses it.
        let [leaps, was] = [0, new Map<Element, number>()];
        for (let i = 0; i < 30; i++) {
          const before = b.scrollTop;
          b.scrollTop += step;
          const by = b.scrollTop - before;
          await next();
          const now = new Map([...b.querySelectorAll("tbody tr[data-row]")].map((r) => [r, r.getBoundingClientRect().top]));
          for (const [r, y] of now) if (was.has(r)) leaps = Math.max(leaps, Math.abs(was.get(r)! - by - y));
          was = now;
        }
        await next();
        return { at: b.scrollTop, leaps };
      }, [from, step] as const);
      const then = await places(page);
      expect(then.length).toBeGreaterThan(3);
      await page.waitForTimeout(500);
      const now = new Map(await places(page));
      const moved = then.map(([row, y]) => Math.abs((now.get(row) ?? Infinity) - y));
      expect(Math.max(...moved), `from ${from} by ${step}`).toBeLessThanOrEqual(1); // a row may end between two pixels
      expect(stands.leaps, `from ${from} by ${step}`).toBeLessThan(90);
    }
  });

test("Home goes to the first row, from wherever the list stands", async ({ page }) => {
  await opens(page, "/orders?view=all&months=12");
  const at = () => room(page).evaluate((b) => b.scrollTop);
  await room(page).focus();
  for (const from of [0.9, 0.5, 0.3]) {
    await room(page).evaluate((b, from) => { b.scrollTop = b.scrollHeight * from; }, from);
    await expect.poll(at).toBeGreaterThan(1000);
    await page.waitForTimeout(300);
    await page.keyboard.press("Home");
    await expect.poll(at, { message: `from ${from} of the list` }).toBe(0);
  }
});
