/** The mark in a real browser: jsdom knows nothing of what moves. */
import { expect, type Page } from "@playwright/test";
import { test } from "./made";

const moving = (page: Page) =>
  page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName).filter((name) => name?.startsWith("nx-")));

test.use({ menu: "open" });
test("the mark is drawn once, stands still beside the figures, and answers the pointer once", async ({ page }) => {
  await page.goto("/overview");
  const mark = page.locator(".hd-side .nx-mark");
  await expect(mark).toHaveAttribute("data-moves", "draws");
  await expect(mark).not.toHaveAttribute("data-moves");
  expect(await moving(page)).toEqual([]);
  await mark.hover();
  await expect.poll(() => moving(page), { intervals: [50] }).toEqual(["nx-run"]);
  await expect.poll(() => moving(page)).toEqual([]);
  await page.getByRole("button", { name: "Make the menu narrow" }).click();
  const folded = page.locator(".hd-side[data-narrow] .nx-mark");
  await expect(folded).toBeVisible();
  expect(await folded.getAttribute("data-moves")).toBeNull();
  await page.mouse.move(700, 500);
  await expect.poll(() => moving(page)).toEqual([]);
});

test.describe("where the computer asks for less movement", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("the mark never moves", async ({ page }) => {
    await page.goto("/overview");
    const mark = page.locator(".hd-side .nx-mark");
    await expect(mark).toHaveAttribute("data-moves", "draws");
    expect(await moving(page)).toEqual([]);
    await mark.hover();
    expect(await moving(page)).toEqual([]);
  });
});
