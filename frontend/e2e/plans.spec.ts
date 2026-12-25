/** “Earlier plans” of Shortage Analysis (T142) in a browser: how it stands on each screen, light and dark, and the slider under a hand and by keyboard. */
import { expect, type Page } from "@playwright/test";
import { cut, inside, readable, SCREENS, test } from "./made";

const there = async (page: Page) => {
  await expect(page.locator(".nx-strip, main .hd-empty").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("main .hd-loading")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
};
/** Nothing of the strip is cut, and no two letterings of its drawing lie over each other. */
const strip = (page: Page) =>
  page.evaluate(() => {
    const out = [...document.querySelectorAll<HTMLElement>(".nx-strip, .nx-strip *")].filter((e) => !e.closest("svg, .hd-sr") && getComputedStyle(e).display !== "inline" && e.scrollWidth > e.clientWidth + 1).map((e) => `cut: ${e.textContent!.slice(0, 40)}`);
    const texts = [...document.querySelectorAll(".nx-strip .nx-plan-steps svg text")].map((t) => ({ says: t.textContent, at: t.getBoundingClientRect() }));
    texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => {
      if (Math.min(a.at.right, b.at.right) - Math.max(a.at.left, b.at.left) > 0.5 && Math.min(a.at.bottom, b.at.bottom) - Math.max(a.at.top, b.at.top) > 3) out.push(`“${a.says}” over “${b.says}”`);
    }));
    return out;
  });

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const colorScheme of ["light", "dark"] as const)
      test(`stands whole and can be read, ${colorScheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        for (const at of ["", "&moved=solved", "&plan=2026-12-07T06:05:00Z&moved=better", "&plan=2026-11-19T06:05:00Z", "&open=CW-0315%7CKG", "&q=no+such+thing", "&made=long", "&made=alone", "&made=empty"]) {
          await page.goto(`/shortages?view=plans${at}`);
          await there(page);
          if (at.includes("open")) await expect(page.locator("[role=complementary] table, aside table").first()).toBeVisible();
          await inside(page);
          expect(await strip(page), at).toEqual([]);
          await expect(async () => expect(await cut(page), at).toEqual([])).toPass({ timeout: 5000 });
          await readable(page);
        }
      });
  });

test("the thumb stands under its plan, by mouse and by keyboard", async ({ page }) => {
  await page.goto("/shortages?view=plans");
  await there(page);
  const slider = page.getByRole("slider", { name: "Plan" });
  const bars = page.locator(".nx-plan-steps .nx-week");
  const n = await bars.count();
  expect(n).toBe(10);
  await bars.nth(3).click();
  await expect(slider).toHaveValue("3");
  await expect(page).toHaveURL(/plan=/);
  await slider.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveValue("8");
  const [lit, box] = [(await page.locator(".nx-plan-steps .nx-now").boundingBox())!, (await slider.boundingBox())!];
  // Where a browser puts the middle of the thumb: half of its width from each end.
  const thumb = await slider.evaluate((e) => parseFloat(getComputedStyle(e).getPropertyValue("--thumb")) || 20);
  const middle = box.x + thumb / 2 + (8 / (n - 1)) * (box.width - thumb);
  expect(Math.abs(middle - (lit.x + lit.width / 2))).toBeLessThan(8);
  await page.keyboard.press("End");
  await expect(page).toHaveURL(/\?view=plans$/);
});

test("Back closes a material and finds the plan that was chosen", async ({ page }) => {
  await page.goto("/shortages?view=plans");
  await there(page);
  await page.getByRole("button", { name: "Earlier plan", exact: true }).click();
  await expect(page).toHaveURL(/plan=/);
  await page.locator("tbody .hd-open").first().click();
  await expect(page).toHaveURL(/open=/);
  await page.goBack();
  await expect(page).not.toHaveURL(/open=/);
  await expect(page).toHaveURL(/plan=/);
  await expect(page.getByRole("slider", { name: "Plan" })).toHaveValue("8");
});

test("the strip stands whole after the other pages were opened, and is printed with its bars", async ({ page }) => {
  await page.goto("/shortages?view=plans");
  await there(page);
  const high = async () => (await page.locator(".nx-strip").boundingBox())!.height;
  const whole = await high();
  expect(whole).toBeGreaterThan(150);
  // From page to page without a new start: what they bring along stays.
  const menu = page.getByRole("navigation", { name: "Menu" });
  await menu.getByRole("link", { name: "Readiness" }).click();
  await page.getByRole("radio", { name: "Timeline" }).click();
  await expect(page.locator(".nx-comes").first()).toBeVisible();
  await menu.getByRole("link", { name: "Shortages" }).click();
  if (!page.url().includes("view=plans")) await page.getByRole("radio", { name: "Earlier plans" }).click();
  await there(page);
  expect(await high()).toBeCloseTo(whole, 0);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".nx-plan-steps svg")).toBeVisible();
});

test("the focus stays on the view that is chosen", async ({ page }) => {
  await page.goto("/shortages");
  await page.getByRole("radio", { name: "This plan" }).focus();
  await page.keyboard.press("ArrowRight");
  await there(page);
  await expect(page.getByRole("radio", { name: "Earlier plans" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("radio", { name: "This plan" })).toBeFocused();
});
