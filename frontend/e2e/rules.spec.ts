/** How Nexus counts (T091) in a browser, switched on and with the answer that the server gives. */
import { expect } from "@playwright/test";
import { inside, readable, SCREENS, test, wider } from "./made";

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const theme of ["light", "dark"] as const)
      test(`is whole and can be read, ${theme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto("/settings/rules");
        await expect(page.getByRole("heading", { name: "What to do about an order" })).toBeAttached({ timeout: 20_000 });
        await page.evaluate(() => document.fonts.ready);
        for (const letters of ["Windows", "wide"]) {
          if (letters === "wide") await wider(page);
          await inside(page);
          const cut = await page.locator(".nx-rules").evaluate((all) => [...all.querySelectorAll<HTMLElement>("*")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => e.textContent));
          expect(cut).toEqual([]);
        }
        await readable(page);
        await page.reload();
        await expect(page.getByRole("heading", { name: "What to do about an order" })).toBeAttached({ timeout: 20_000 });
        if (process.env.PICTURES) await page.locator(".nx-rules").evaluate((e) => (e.scrollTop = 0)).then(() => page.screenshot({ path: `${process.env.PICTURES}/rules-${name}-${theme}.png` }));
        await page.getByRole("heading", { name: "What to do about an order" }).scrollIntoViewIfNeeded();
        await expect(page.getByText("It was due by today, and the files do not have it in stock yet.")).toBeAttached();
      });
  });

test("the last line can be reached with the wheel and with the keyboard", async ({ page }) => {
  await page.goto("/settings/rules");
  const last = page.getByText("It was due by today, and the files do not have it in stock yet.");
  await expect(last).toBeAttached({ timeout: 20_000 });
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 20_000);
  await expect(last).toBeInViewport();
  await page.getByRole("region", { name: "How Nexus counts" }).focus();
  await page.keyboard.press("Home");
  await expect(last).not.toBeInViewport();
  await page.keyboard.press("End");
  await expect(last).toBeInViewport();
});
