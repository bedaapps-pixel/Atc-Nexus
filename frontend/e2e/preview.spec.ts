/** Data while the preview of somebody else waits (p5): whose it is and until when, nothing to publish, and room to upload. */
import { expect } from "@playwright/test";
import { cut, inside, readable, SCREENS, test, wider } from "./made";

for (const { name, of } of SCREENS)
  for (const theme of ["light", "dark"] as const)
    test.describe(`${name}, ${theme}`, () => {
      test.use(of);
      test("a preview is for who uploaded it, and the others can upload", async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto("/data?made=theirs");
        const said = page.getByText(/^Omar Planner uploaded the files of .* Only Omar Planner sees what they change/);
        await expect(said).toBeVisible({ timeout: 20_000 });
        await expect(said).toContainText("Files that you upload take their place.");
        await expect(page.getByRole("button", { name: /^(Publish|Drop)/ })).toHaveCount(0);
        await expect(page.locator("form button", { hasText: "Check the files" })).toBeVisible();
        for (const letters of ["Windows", "wide"]) {
          if (letters === "wide") await wider(page);
          else await readable(page);
          await inside(page);
          expect(await cut(page), letters).toEqual([]);
        }
        if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/theirs-${name}-${theme}.png`, fullPage: true });
      });
    });
