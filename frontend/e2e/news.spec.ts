/** “What’s new” (src/News.tsx) in a browser: whole and readable, with its button in sight however much it tells. When it comes and to whom: src/news.test.tsx. */
import { expect, type Page } from "@playwright/test";
import { inside, readable, SCREENS, test } from "./made";

const TITLE = "What’s new";
const news = (page: Page) => page.getByRole("dialog", { name: TITLE });
const fromMenu = async (page: Page, small: boolean) => {
  if (small) await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: /^Account of/ }).click();
  await page.getByRole("menuitem", { name: TITLE }).click();
};
/** The window stands in that of the browser, its button too, and no words are cut or lie over others. */
const stands = async (page: Page) => {
  await expect(news(page)).toBeVisible();
  await expect(news(page).getByRole("button", { name: "Got it" })).toBeInViewport({ ratio: 1 });
  await expect(news(page).getByRole("heading", { name: TITLE })).toBeInViewport({ ratio: 1 });
  await inside(page);
  expect(
    await news(page).evaluate((el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      const out = left < 0 || top < 0 || right > innerWidth || bottom > innerHeight ? ["the window"] : [];
      for (const li of el.querySelectorAll("li")) {
        const sign = li.querySelector(".nx-news-sign")!.getBoundingClientRect();
        for (const part of li.querySelectorAll("b, p, .hd-note")) {
          const at = part.getBoundingClientRect();
          if (at.left < sign.right || at.right > right || part.scrollWidth > part.clientWidth + 1 && getComputedStyle(part).display !== "inline") out.push(part.textContent ?? "");
        }
      }
      return out;
    }),
  ).toEqual([]);
};

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const theme of ["light", "dark"] as const)
      test(`comes by itself, and whole from the menu, ${theme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await page.goto("/orders?made=news");
        await stands(page);
        if (name === "390") expect((await news(page).boundingBox())!.width).toBe(390);
        await expect(news(page).getByRole("heading", { level: 3 }).first()).toBeFocused();
        await readable(page, ".hd-dialog");
        await news(page).getByRole("button", { name: "Got it" }).click();
        await expect(news(page)).toHaveCount(0);
        await fromMenu(page, name === "390");
        await stands(page);
        await readable(page, ".hd-dialog");
        await news(page).getByRole("button", { name: /^Show \d+ more/ }).click();
        const last = news(page).getByRole("listitem").last();
        await last.scrollIntoViewIfNeeded();
        await stands(page);
        await last.getByRole("link").click();
        await expect(news(page)).toHaveCount(0);
        await expect(page).toHaveURL(/\/tasks/);
      });
  });

test("in the largest letters it stands whole", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/orders?made=news");
  await stands(page);
  await page.evaluate(() => { document.documentElement.dataset.text = "larger"; });
  await stands(page);
});

test("the television has a page of its own, and nothing opens over it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/screen?made=news");
  await expect(page.getByRole("toolbar", { name: "Large screen" })).toBeAttached();
  await page.waitForTimeout(1500);
  await expect(news(page)).toHaveCount(0);
});
