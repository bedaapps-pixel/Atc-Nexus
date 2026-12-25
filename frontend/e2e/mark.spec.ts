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
  await page.goto("/overview");
  // From the moment the menu is there, and not from the first byte: a slow machine needs longer than that to begin.
  const link = page.getByRole("link", { name: "Material Explorer" });
  await link.waitFor();
  await link.click({ timeout: 900 });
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
