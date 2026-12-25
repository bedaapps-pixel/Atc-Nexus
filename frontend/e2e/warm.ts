/** Opened once before the others, so that those that run side by side find the libraries made ready and do not make them at the same time. */
import { expect } from "@playwright/test";
import { test } from "./made";

test("the pages with the answers of src/made open", async ({ page }) => {
  await page.goto("/overview");
  await expect(page.locator(".nx-over-card").first()).toBeVisible({ timeout: 40_000 });
});
