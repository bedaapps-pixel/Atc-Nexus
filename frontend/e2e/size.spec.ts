/** The largest letters (size.css) on every page: nothing is cut, nothing leaves the screen, and it can be read. What is chosen and kept: src/size.test.tsx. */
import { expect } from "@playwright/test";
import { cut, inside, PHONE, readable, test } from "./made";

const PAGES = ["/overview", "/overview?view=weeks", "/materials", "/plan", "/orders", "/shortages", "/procurement", "/procurement?view=material", "/reports", "/reports/requirements", "/tasks", "/data", "/settings/rules", "/settings/accounts", "/settings/rights", "/account", "/guide"];

for (const [name, of] of [["1440", { viewport: { width: 1440, height: 900 } }], ["390", PHONE]] as const)
  test.describe(name, () => {
    test.use(of);
    for (const room of ["compact", "comfortable"])
      test(`every page stands whole, ${room}`, async ({ page }) => {
        test.slow(); // seventeen pages in one
        await page.addInitScript((size) => localStorage.setItem("hadi.size", size), JSON.stringify({ text: "larger", room }));
        for (const at of PAGES) {
          await page.goto(at);
          await expect(page.locator("html[data-text=larger]")).toHaveCount(1);
          await expect(page.locator("main .hd-loading")).toHaveCount(0);
          await expect(page.locator("main :is(table, form, dl, ol, section, ul)").filter({ visible: true }).first(), at).toBeVisible();
          await inside(page);
          await expect(async () => expect(await cut(page), at).toEqual([])).toPass({ timeout: 5000 });
        }
      });
    for (const theme of ["light", "dark"] as const)
      test(`its window can be read, and the page behind it is clear, ${theme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto("/orders");
        if (name === "390") await page.getByRole("button", { name: /menu/i }).first().click();
        await page.getByRole("button", { name: /^Account of/ }).click();
        await page.getByRole("menuitem", { name: "Text and spacing" }).click();
        const box = page.getByRole("dialog", { name: "Text and spacing" });
        await box.getByText("Larger", { exact: true }).click();
        await expect(page.locator("html[data-text=larger]")).toHaveCount(1);
        await inside(page);
        await readable(page, '[role="dialog"]');
        expect(await page.locator(".hd-scrim").last().evaluate((e) => getComputedStyle(e).backdropFilter)).toBe("none");
      });
  });
