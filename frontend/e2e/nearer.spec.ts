/** Into the time of a chart, in a browser: by a real wheel, two fingers and the keyboard, and the page never caught on its way. */
import { expect, type Page } from "@playwright/test";
import { inside, PHONE, readable, test } from "./made";

const PANEL = "/materials?view=all&open=BM-0170|PC";
const chart = (page: Page) => page.locator(".nx-plot");
const steps = (page: Page) => page.getByRole("group", { name: "Time in sight" }).locator("li");
const bars = (page: Page) => chart(page).getByRole("button", { name: /: Demand / });
/** The pointer comes to one of the bars and moves on it. */
async function over(page: Page, name: RegExp) {
  const box = (await chart(page).getByRole("button", { name }).boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x - 4, y);
  await page.mouse.move(x, y);
}

test("the wheel goes into a month down to its days and out again, and the drawing never moves away from under it", async ({ page }) => {
  await page.goto(PANEL);
  await expect(bars(page)).toHaveCount(6);
  await over(page, /^Feb: /);
  const stands = () => page.locator(".nx-plot-frame").evaluate((f) => Math.round(f.getBoundingClientRect().top));
  const top = await stands();
  for (const [i, count] of [8, 8, 28].entries()) {
    await page.mouse.wheel(0, -100);
    await expect(steps(page)).toHaveCount(i + 2);
    await expect(bars(page)).toHaveCount(count);
    expect(await stands()).toBe(top);
    // What was pointed at is in sight.
    await expect(chart(page).getByRole("button", { name: /^(1|1–15|1–7|15) Feb: / }).last()).toBeInViewport();
    await page.waitForTimeout(350);
  }
  await page.mouse.wheel(0, 100);
  await expect(steps(page)).toHaveCount(3);
  await page.waitForTimeout(350);
  await page.getByRole("button", { name: "All 6 months" }).click();
  await expect(bars(page)).toHaveCount(6);
});

test("a page that is scrolled goes on over the chart, and past it when there is no further step", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 620 });
  await page.goto("/overview?view=weeks");
  const box = page.locator(".nx-hz");
  await expect(box.locator("svg").first()).toBeVisible();
  const scrolled = () => page.locator(".nx-scroll").first().evaluate((s) => s.scrollTop);
  // The pointer rests over the page and the wheel turns: the chart comes under it and does not stop the page.
  await page.mouse.move(700, 300);
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 60); await page.waitForTimeout(300); }
  const far = await scrolled();
  expect(far).toBeGreaterThan(200);
  await page.mouse.wheel(0, -60);
  await expect.poll(scrolled).toBeLessThan(far);
  await expect(steps(page)).toHaveCount(1);
  // It is at its whole: a turn out is the page's own, also when the pointer moved.
  await page.waitForTimeout(400);
  const before = await scrolled();
  await page.mouse.move(705, 303);
  await page.mouse.move(710, 306);
  await page.mouse.wheel(0, 60);
  await expect.poll(scrolled).toBeGreaterThan(before);
  // The pointer moves on it, and then the wheel goes in.
  await page.waitForTimeout(400);
  await page.mouse.move(715, 303);
  await page.mouse.move(720, 306);
  const stands = await scrolled();
  await page.mouse.wheel(0, -60);
  await expect(page.getByRole("slider", { name: "Day" })).toBeVisible();
  await expect(steps(page)).toHaveCount(2);
  expect(Math.abs((await scrolled()) - stands)).toBeLessThan(2);
});

test("by the keyboard alone: into a month, along its days, to the sum of one, and out", async ({ page }) => {
  await page.goto(PANEL);
  await chart(page).getByRole("button", { name: /^Feb: / }).focus();
  for (const count of [3, 4]) {
    await page.keyboard.press("+");
    await expect(steps(page)).toHaveCount(count - 1);
    await expect(chart(page).locator("svg :focus"), "the place stays with the keyboard").toHaveCount(1);
  }
  await page.keyboard.press("+");
  await expect(bars(page)).toHaveCount(28);
  await expect(chart(page).locator("svg :focus")).toHaveAttribute("aria-label", /Feb: Demand/);
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  const sum = page.getByRole("heading", { name: "Balance at the end of 27 Feb 2027, in PC" });
  await expect(sum).toBeInViewport();
  await expect(page.locator(".hd-sum").first()).toContainText("−2");
  // The link leads there again.
  await page.reload();
  await expect(sum).toBeVisible();
  await expect(bars(page)).toHaveCount(28);
  await expect(chart(page).getByRole("button", { name: /^27 Feb: / })).toBeInViewport();
  // And out again to the whole: the keyboard stays on the drawing at each step.
  await chart(page).getByRole("button", { name: /^27 Feb: / }).focus();
  for (const count of [3, 2, 1]) {
    await page.keyboard.press("-");
    await expect(steps(page)).toHaveCount(count);
    await expect(chart(page).locator("svg :focus")).toHaveAttribute("aria-label", /Feb/);
  }
});

for (const theme of ["light", "dark"] as const)
  test(`the days are read on every width, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    for (const width of [1440, 1280, 390, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${PANEL}&part=balance:2027-02-27:day`);
      await expect(bars(page)).toHaveCount(28);
      await inside(page);
      await readable(page);
      await page.goto("/overview?view=weeks&near=2027-01.1.day");
      const days = page.locator(".nx-hz");
      await expect(page.getByRole("slider", { name: "Day" })).toBeVisible();
      await expect(page.locator(".nx-over-rows[data-old]")).toHaveCount(0);
      await inside(page);
      await readable(page);
      // On a computer a month stands whole, without moving in its frame.
      if (width > 900) expect(await days.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
    }
  });

test("two fingers go in and out on a phone, and one finger still moves the page", async ({ browser, served }) => {
  const context = await browser.newContext({ ...PHONE, baseURL: served });
  const page = await context.newPage();
  await page.goto(PANEL);
  const frame = page.locator(".nx-plot-frame");
  await frame.evaluate((f) => f.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(1200);
  const box = (await frame.boundingBox())!;
  const hand = await context.newCDPSession(page);
  const [x, y] = [box.x + box.width * 0.45, box.y + 90];
  const pinch = async (...wide: number[]) => {
    const at = (d: number) => [{ x: x - d, y }, { x: x + d, y }];
    await hand.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(wide[0]!) });
    for (const d of wide.slice(1)) await hand.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(d) });
    await hand.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await pinch(20, 26, 34, 40);
  await expect(steps(page)).toHaveCount(2);
  await pinch(40, 32, 24, 18);
  await expect(steps(page)).toHaveCount(1);
  expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
  const body = page.locator(".hd-panel-body");
  const before = await body.evaluate((b) => b.scrollTop);
  await hand.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let up = 20; up <= 160; up += 20) await hand.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - up }] });
  await hand.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => body.evaluate((b) => b.scrollTop)).toBeGreaterThan(before + 60);
  await expect(steps(page)).toHaveCount(1);
  await context.close();
});

test("on the paper the days stand whole, without the buttons", async ({ page }) => {
  await page.goto("/overview?view=weeks&near=2027-01.1.day");
  await expect(page.getByRole("slider", { name: "Day" })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Into this time" })).toBeHidden();
  await expect(page.getByRole("group", { name: "Time in sight" })).toContainText("Jan 2027");
});
