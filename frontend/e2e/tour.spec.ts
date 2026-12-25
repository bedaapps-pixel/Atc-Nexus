/** The tour of the first sign-in (Tour.tsx) in a browser: what it lights, and that its card stands beside it, whole and readable. When it comes: src/tour.test.tsx. */
import { expect, type Page } from "@playwright/test";
import { inside, readable, SCREENS, test } from "./made";

const TITLES = ["Begin the day here", "See what each order waits for", "Know whom to call and what to buy", "Check how old the figures are", "Find anything, and find help"];
const card = (page: Page) => page.locator(".nx-tour-card");
const begin = async (page: Page) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/overview?made=first");
  await expect(card(page)).toBeVisible({ timeout: 20_000 });
};
/** The place is lit, and the card is in the window and not on it. A list that fills the page leaves no room beside it. */
const stands = (page: Page) =>
  expect(async () => {
    const { light, box, w, h, on } = await page.evaluate(() => {
      const at = (of: string) => document.querySelector(of)!.getBoundingClientRect().toJSON() as DOMRect;
      return { light: at(".nx-tour-light"), box: at(".nx-tour-card"), w: innerWidth, h: innerHeight, on: !!document.querySelector(".nx-tour-light[data-on]") };
    });
    expect(on).toBe(true);
    expect(box.left >= 0 && box.top >= 0 && box.right <= w && box.bottom <= h).toBe(true);
    expect(box.left >= light.right || box.right <= light.left || box.top >= light.bottom || box.bottom <= light.top, "the card stands on what it speaks of").toBe(true);
  }).toPass();

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const theme of ["light", "dark"] as const)
      test(`lights each of the five, ${theme}`, async ({ page }) => {
        test.slow(); // five pages, each looked at whole
        await page.emulateMedia({ colorScheme: theme });
        await begin(page);
        for (const [n, title] of TITLES.entries()) {
          await expect(page.getByRole("dialog", { name: title })).toBeVisible();
          await stands(page);
          await inside(page);
          await readable(page, ".nx-tour");
          await card(page).getByRole("button", { name: n === TITLES.length - 1 ? "Start working" : "Next" }).click();
        }
        await expect(page.locator(".nx-tour")).toHaveCount(0);
        await expect(page).toHaveURL(/\/overview/);
      });
  });

test("a list stands as it was left, and a page that was moved down is moved to what is spoken of", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 650 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const fromMenu = async () => {
    await page.getByRole("button", { name: /^Account of/ }).click();
    await page.getByRole("menuitem", { name: "Show the tour" }).click();
  };
  await page.goto("/orders");
  await page.getByRole("columnheader", { name: /^Product/ }).getByRole("button").first().click();
  await expect(page.locator('th[aria-sort="ascending"]')).toHaveCount(1);
  await fromMenu();
  await stands(page);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/orders$/);
  await expect(page.locator('th[aria-sort="ascending"]')).toHaveCount(1);
  await page.goto("/overview");
  await expect(page.locator(".nx-hero")).toBeVisible();
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, 3000);
  await expect(page.locator(".nx-hero")).not.toBeInViewport();
  await fromMenu();
  await stands(page);
});

test("nothing under it can be pressed or reached by Tab, and Escape ends it", async ({ page }) => {
  await begin(page);
  await expect(card(page).getByRole("button", { name: "Next" })).toBeFocused();
  for (let n = 0; n < 6; n++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement!.closest(".nx-tour"))).toBe(true);
  }
  await expect(page.getByRole("navigation").getByRole("link").first().click({ timeout: 1000 })).rejects.toThrow();
  await page.keyboard.press("Escape");
  await expect(page.locator(".nx-tour")).toHaveCount(0);
});
