/** The mark in a real browser: jsdom knows nothing of what moves. */
import { expect, type Page } from "@playwright/test";
import { test } from "./made";

const moving = (page: Page, at = ".hd-side .nx-mark") =>
  page.locator(at).evaluate((mark) => [...new Set(mark.getAnimations({ subtree: true }).map((a) => (a as CSSAnimation).animationName))]);

test.use({ menu: "open" });
test("the mark in the menu lives all the time, open and folded, and stronger under the pointer", async ({ page }) => {
  await page.goto("/overview");
  expect(await moving(page)).toEqual(["nx-part"]);
  await page.locator(".hd-side-top").hover();
  await expect.poll(() => moving(page)).toEqual(["nx-apart"]);
  await page.getByRole("button", { name: "Make the menu narrow" }).click();
  await page.mouse.move(700, 500);
  await expect(page.locator(".hd-side[data-narrow] .nx-mark")).toBeVisible();
  await expect.poll(() => moving(page)).toEqual(["nx-part"]);
});
test("what stands over the opening goes by itself and is never in the way", async ({ page }) => {
  // Held as it is at first, so that the press comes under it however slow the machine is.
  await page.addInitScript(() => {
    const held = new CSSStyleSheet();
    held.replaceSync(".nx-curtain { animation-play-state: paused !important; }");
    document.adoptedStyleSheets = [held];
  });
  await page.goto("/overview");
  const curtain = page.locator(".nx-curtain");
  await expect(curtain).toBeVisible();
  await page.getByRole("link", { name: "Material Explorer" }).click();
  await expect(page).toHaveURL(/\/materials/);
  await expect(curtain).toBeVisible();
  await page.evaluate(() => { document.adoptedStyleSheets = []; });
  await expect(curtain).toBeHidden({ timeout: 3000 });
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
