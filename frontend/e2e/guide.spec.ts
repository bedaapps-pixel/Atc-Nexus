/** The guide (T126) in a browser: whole and readable, by keyboard, and Back finds it where it was left. */
import { expect, type Page } from "@playwright/test";
import { inside, readable, SCREENS, test, wider } from "./made";

const last = "See who did what";
const open = async (page: Page, at = "/guide") => {
  await page.goto(at);
  await expect(page.getByRole("heading", { name: last })).toBeAttached({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
};

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const theme of ["light", "dark"] as const)
      test(`is whole and can be read, ${theme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await open(page);
        const shot = (of: string) => process.env.PICTURES && page.screenshot({ path: `${process.env.PICTURES}/guide-${name}-${theme}${of}.png` });
        await shot("");
        await readable(page);
        for (const letters of ["Windows", "wide"]) {
          if (letters === "wide") await wider(page);
          await inside(page);
          const cut = await page.locator(".nx-guide").evaluate((all) => [...all.querySelectorAll<HTMLElement>("*")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => e.textContent));
          expect(cut).toEqual([]);
        }
        await open(page, "/guide#colours");
        await expect(page.getByRole("heading", { name: "What the colours and the words mean" })).toBeInViewport();
        await shot("-colours");
      });
  });

test("a task is found by keyboard, and Back finds the guide where it was left", async ({ page }) => {
  await page.goto("/overview");
  await page.getByRole("button", { name: /^Account of/ }).click({ timeout: 20_000 });
  await page.getByRole("menuitem", { name: "Guide" }).press("Enter");
  await expect(page).toHaveURL(/\/guide$/);
  await expect(page).toHaveTitle("Guide · Nexus");
  await page.getByRole("link", { name: "See what to buy" }).press("Enter");
  const head = page.getByRole("heading", { name: "See what to buy" });
  await expect(head).toBeInViewport();
  await expect(head).toBeFocused();
  await page.getByRole("region", { name: "Guide" }).evaluate((e) => (e.scrollTop += 20));
  await page.waitForTimeout(300);
  const was = await page.getByRole("region", { name: "Guide" }).evaluate((e) => e.scrollTop);
  await head.locator("..").getByRole("link", { name: "Procurement" }).click();
  await expect(page).toHaveURL(/\/procurement/);
  await page.goBack();
  await expect(page).toHaveURL(/\/guide#buy$/);
  await expect.poll(() => page.getByRole("region", { name: "Guide" }).evaluate((e) => e.scrollTop)).toBeCloseTo(was, -1);
});

test("on a phone the list of tasks is folded, and leads to one", async ({ browser, served }) => {
  const page = await browser.newPage({ ...SCREENS[2]!.of });
  await open(page, `${served}/guide`);
  const way = page.getByRole("link", { name: "Print a list" });
  await expect(way).toBeHidden();
  await page.getByText("What do you want to do?").click();
  await way.click();
  await expect(page.getByRole("heading", { name: "Print a list" })).toBeInViewport();
  await page.close();
});
