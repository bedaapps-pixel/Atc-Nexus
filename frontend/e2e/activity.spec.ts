/** Activity (T120) and Errors (T125) in a browser, with the made-up answers of src/made. */
import { expect, type Page } from "@playwright/test";
import { cut, inside, readable, SCREENS, test, wider } from "./made";

const still = async (page: Page) => {
  await expect(page.locator(".hd-loading")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
};

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const theme of ["light", "dark"] as const)
      test(`both are whole and can be read, ${theme}`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.emulateMedia({ colorScheme: theme });
        for (const [path, says, picture] of [
          ["/settings/activity", "Gave a new temporary password", "activity"],
          ["/settings/activity?who=omar&kind=sign_in&from=2026-12-01&to=2026-12-20", "Refused: wrong password", "activity-some"],
          ["/settings/activity?q=nothing-like-it", "No line fits", "activity-none"],
          ["/settings/errors", "MemoryError", "errors"],
          ["/settings/errors?made=calm", "Nothing went wrong", "errors-none"],
        ] as const) {
          await page.goto(path);
          await expect(page.getByText(says).first()).toBeVisible({ timeout: 20_000 });
          await still(page);
          if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/${picture}-${name}-${theme}.png` });
          await readable(page);
          for (const letters of ["Windows", "wide"]) {
            if (letters === "wide") await wider(page);
            await inside(page);
            await expect.poll(() => cut(page)).toEqual([]);
          }
        }
      });
  });

test("by keyboard: to the next hundred lines and back, and the person finds the line that was asked for", async ({ page }) => {
  await page.goto("/settings/activity");
  await expect(page.getByText("1 to 100 of 230 lines")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Next" }).press("Enter");
  await expect(page.getByText("101 to 200 of 230 lines")).toBeVisible();
  await expect(page).toHaveURL(/page=2&before=231/);
  await page.reload();
  await expect(page.getByText("101 to 200 of 230 lines")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search the activity" }).fill("temporary rana");
  await expect(page.getByText("1 to 13 of 13 lines")).toBeVisible();
  await expect(page).toHaveURL(/\?q=temporary(\+|%20)rana$/);
});

test("an error is marked as looked at, by keyboard", async ({ page }) => {
  await page.goto("/settings/errors");
  const look = page.getByRole("button", { name: "Mark as looked at: E-3" });
  await look.press("Enter");
  await expect(page.getByText("E-3 is marked as looked at.")).toBeVisible();
  await expect(look).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Errors" })).toHaveText("Errors1");
});
