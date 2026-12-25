/** The mark in a real browser: jsdom knows nothing of what moves. */
import { expect, type Page } from "@playwright/test";
import { test } from "./made";

const moving = (page: Page, at = ".hd-side .nx-mark") =>
  page.locator(at).evaluate((mark) => [...new Set(mark.getAnimations({ subtree: true }).map((a) => (a as CSSAnimation).animationName))]);

test("the mark in the menu lives all the time, and stronger under the pointer", async ({ page }) => {
  await page.goto("/overview");
  expect(await moving(page)).toEqual(["nx-part"]);
  await page.locator(".hd-side-top").hover();
  await expect.poll(() => moving(page)).toEqual(["nx-apart"]);
  await page.mouse.move(700, 500);
  await expect.poll(() => moving(page)).toEqual(["nx-part"]);
});
test("what stands over the opening goes by itself and is never in the way", async ({ page }) => {
  await page.goto("/overview");
  const link = page.getByRole("link", { name: "Explorer" });
  await link.waitFor();
  // What a pointer finds at that place is the link itself, from the moment the menu is there: how long a slow machine
  // needs for the page behind it says nothing about the curtain.
  expect(await link.evaluate((a) => { const at = a.getBoundingClientRect(); return a.contains(document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2)); })).toBe(true);
  await link.click();
  await expect(page.locator(".nx-curtain")).toBeHidden({ timeout: 3000 });
});

test.describe("where the computer asks for less movement", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("the mark never moves and nothing stands over the page", async ({ page }) => {
    await page.goto("/overview");
    await page.locator(".hd-side .nx-mark").hover();
    expect(await moving(page)).toEqual([]);
    await expect(page.locator(".nx-curtain")).toBeHidden();
  });
});
