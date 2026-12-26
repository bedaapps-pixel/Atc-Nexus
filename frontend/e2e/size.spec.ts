/** The largest letters (size.css) on every page: nothing is cut, nothing leaves the screen, and it can be read. What is chosen and kept: src/size.test.tsx. */
import { expect } from "@playwright/test";
import { cut, inside, PHONE, readable, test } from "./made";

const PAGES = ["/overview", "/overview?view=weeks", "/overview?view=mine&made=board", "/materials", "/plan", "/orders", "/orders/map", "/orders/compare", "/materials/compare", "/procurement/compare", "/shortages", "/shortages?view=plans", "/procurement", "/procurement?view=material", "/procurement?view=likely", "/orders?view=all&open=P/MO/26013&part=rescue", "/procurement/reply?supplier=Norrvik+Steel", "/reports", "/reports/requirements", "/tasks", "/data", "/settings/rules", "/settings/accounts", "/settings/rights", "/settings/assistant", "/account", "/guide"];

test("letters and rows on paper are as they always were, whatever size and spacing somebody has", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hadi.size", JSON.parse(localStorage.getItem("try") ?? "null")));
  const sheet = async (size: object) => {
    await page.goto("/orders");
    await page.evaluate((s) => localStorage.setItem("try", JSON.stringify(JSON.stringify(s))), size);
    await page.reload();
    await expect(page.locator("tbody tr").nth(5)).toBeVisible();
    await page.emulateMedia({ media: "print" });
    const made = await page.locator(".hd-root").first().evaluate((e) => [...getComputedStyle(e)].filter((n) => /^--(hd-(fs|row|cell|control)|nx-wider)/.test(n)).map((n) => `${n}: ${getComputedStyle(e).getPropertyValue(n)}`));
    const row = await page.locator("tbody tr").nth(5).evaluate((r) => [r.clientHeight, getComputedStyle(r.querySelector("td")!).fontSize]);
    await page.emulateMedia({ media: "screen" });
    return { made, row };
  };
  const first = await sheet({ text: "normal", room: "compact" });
  expect(first.made.length).toBeGreaterThan(5);
  expect(await sheet({ text: "normal", room: "comfortable" })).toEqual(first);
  expect(await sheet({ text: "larger", room: "comfortable" })).toEqual(first);
});

for (const [name, of] of [["1440", { viewport: { width: 1440, height: 900 } }], ["390", PHONE]] as const)
  test.describe(name, () => {
    test.use(of);
    for (const room of ["compact", "comfortable"])
      test(`every page stands whole, ${room}`, async ({ page }) => {
        test.slow(); // every page in one
        await page.addInitScript((size) => localStorage.setItem("hadi.size", size), JSON.stringify({ text: "larger", room }));
        for (const at of PAGES) {
          await page.goto(at);
          await expect(page.locator("html[data-text=larger]")).toHaveCount(1);
          await expect(page.locator("main .hd-loading")).toHaveCount(0);
          await expect(page.locator("main :is(table, form, dl, ol, section, ul, textarea)").filter({ visible: true }).first(), at).toBeVisible();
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
