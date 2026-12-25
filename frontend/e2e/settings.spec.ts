/**
 * Settings (T084) in a browser, with the made-up answers of src/made: to leave out materials and to count them again,
 * and what the other pages say then.
 */
import { expect, type Page } from "@playwright/test";
import { inside, PHONE, readable, SCREENS, test } from "./made";

test.use({ menu: "open" });

const panel = (page: Page) => page.getByRole("complementary");
const still = async (page: Page) => {
  await expect(page.locator(".hd-loading")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
};

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);

    for (const theme of ["light", "dark"] as const)
      test(`the list, the form and every mark can be read and are whole, ${theme}`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.emulateMedia({ colorScheme: theme });
        // On the pages of others the check reads what this list adds to them.
        for (const [path, says, part] of [
          ["/settings?made=excluded", "Bought by the workshop itself", undefined],
          ["/settings?made=calm", "No material is excluded", undefined],
          ["/settings?made=excluded&open=add", "New, and begin like those (1)", ".hd-panel"],
          ["/settings?made=excluded&open=add&of=GL-0100|PC", "Found (1)", ".hd-panel"],
          ["/materials?made=excluded&view=all&open=FB-1660|PC", "Bought by the workshop itself", ".hd-notice:has(.nx-excluded)"],
          ["/plan?made=excluded&open=FB-1660|PC", "Bought by the workshop itself", ".hd-notice:has(.nx-excluded)"],
          ["/orders?made=excluded&q=FB-1660", "1 material excluded", undefined],
        ] as const) {
          await page.goto(path);
          await expect(page.getByText(says).first()).toBeVisible({
            timeout: 20_000,
          });
          await still(page);
          await readable(page, part);
          await inside(page);
        }
      });
  });

test("the views of Settings and of Data by keyboard: the chosen one keeps the focus", async ({ page }) => {
  for (const [at, then] of [["/settings?made=excluded", "/settings/rules"], ["/data?made=twice", "/data/twice"]] as const) {
    await page.goto(at);
    await page.getByRole("tab", { selected: true }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL((url) => url.pathname === then);
    await still(page);
    await expect(page.getByRole("tab", { selected: true })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(page).toHaveURL((url) => url.pathname === at.split("?")[0]);
    await expect(page.getByRole("tab", { selected: true })).toBeFocused();
  }
});

test("leave out: found, ticked with the keyboard, saved, seen on another page, and counted again", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Exclude materials" }).press("Enter");
  await expect(panel(page).getByRole("heading", { name: "Exclude materials" })).toBeFocused();
  await panel(page).getByRole("textbox", { name: /^Code/ }).fill("fb-");
  const bolt = panel(page).getByRole("checkbox", { name: /FB-1660/ });
  await expect(bolt).not.toBeChecked();
  await bolt.press("Space");
  await expect(panel(page).getByText(/^In the first 6 months .+ for it now\./)).toBeVisible();
  await panel(page).getByRole("textbox", { name: "Why" }).fill("Bought by the workshop itself");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("table", { name: "Excluded materials" })).toContainText("FB-1660");
  await expect(panel(page)).toHaveCount(0);
  await expect(page.locator(".nx-plan")).toContainText("being judged again");
  await expect(page.locator(".nx-plan")).toHaveText(/ · 1 excluded$/, {
    timeout: 8000,
  });

  // The plan is the same one, and the page of the material says who excluded it.
  await page.getByRole("table", { name: "Excluded materials" }).getByRole("link", { name: "FB-1660" }).click();
  await expect(panel(page).getByText(/^Excluded since .+ by Ann Planner: Bought by the workshop itself\./)).toBeVisible();
  await expect(panel(page).getByRole("heading", { name: "What to do" })).toHaveCount(0);
  await panel(page).getByRole("link", { name: "Open the list" }).click();
  await page.getByRole("button", { name: "Count again: FB-1660" }).click();
  await page.getByRole("button", { name: "Count again", exact: true }).click();
  await expect(page.getByText("No material is excluded")).toBeVisible();
  await expect(page.locator(".nx-plan")).not.toContainText("excluded", {
    timeout: 8000,
  });
});

test.describe("on a phone", () => {
  test.use(PHONE);
  test("the form takes the page, and closing it finds the list", async ({ page }) => {
    await page.goto("/settings?made=excluded");
    await page.getByRole("button", { name: "Exclude materials" }).click();
    await expect(panel(page)).toBeVisible();
    await page.goBack();
    await expect(panel(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Count again: FB-1660" })).toBeVisible();
  });
});
