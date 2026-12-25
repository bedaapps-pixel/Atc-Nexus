/**
 * Written twice? on Data (T087) in a browser, with what the real server said of a small plan (src/made/twice.ts): the
 * pair is read, looked at, approved with proof and undone, and the other pages say what was taken off.
 */
import { expect, type Page } from "@playwright/test";
import { cut, inside, PHONE, readable, SCREENS, test, wider } from "./made";

const FIRST = "open=P/MO/00001|P/PCON/00002";
const panel = (page: Page) => page.getByRole("complementary");
const box = (page: Page, code: string) => panel(page).getByRole("textbox", { name: new RegExp(`^Take ${code} off`) });
const proof = (page: Page) => panel(page).getByRole("textbox", { name: "How do you know it is one need?" });
const still = async (page: Page) => {
  await expect(page.locator(".hd-loading")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
};
/** From the empty boxes to the new figures. */
const takeOff = async (page: Page) => {
  await panel(page).getByRole("button", { name: "Put in 6 KG: RM-01" }).click();
  await panel(page).getByRole("button", { name: "Put in 5 KG: RM-02" }).click();
  await proof(page).fill("Both are on the sales order");
  await panel(page).getByRole("button", { name: "Approve and work out again" }).click();
  await expect(page.locator(".nx-plan")).toHaveText(/Plan 2 · 2 taken off$/, { timeout: 8000 });
};

for (const { name, of } of SCREENS)
  test.describe(`written twice, ${name}`, () => {
    test.use(of);

    for (const theme of ["light", "dark"] as const)
      test(`the list and the panel in each state can be read and are whole, ${theme}`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.emulateMedia({ colorScheme: theme });
        for (const [path, says] of [
          ["/data/twice?made=twice", "Nothing in both"],
          ["/data/twice?made=calm", "No need is written twice"],
          [`/data/twice?made=twice&${FIRST}`, "How do you know it is one need?"],
          [`/data/twice?made=confirm&${FIRST}`, "Put these quantities in"],
          [`/data/twice?made=twice,reads&${FIRST}`, "What stands in both"],
          [`/data/twice?made=confirm,reads&${FIRST}`, "In the plan before, this was taken off"],
          ["/data?made=twice", "The plan in use"],
        ] as const) {
          await page.goto(path);
          await expect(page.getByText(says).first()).toBeVisible({ timeout: 20_000 });
          await still(page);
          await readable(page);
          await inside(page);
          expect(await cut(page)).toEqual([]);
        }
      });

    test("what still counts in both after a part was taken off is named", async ({ page }) => {
      await page.goto(`/data/twice?made=twice&${FIRST}`);
      await panel(page).getByRole("button", { name: "Put in 6 KG: RM-01" }).click();
      await proof(page).fill("Both are on the sales order");
      await panel(page).getByRole("button", { name: "Approve and work out again" }).click();
      await expect(panel(page).getByText("5 KG of RM-02 still counts in both.")).toBeVisible();
      await still(page);
      await readable(page);
      await inside(page);
      expect(await cut(page)).toEqual([]);
    });

    test("what is taken off stands whole on every page, also in wide letters", async ({ page }) => {
      test.setTimeout(120_000);
      await page.goto(`/data/twice?made=twice&${FIRST}`);
      await takeOff(page);
      for (const [at, says] of [
        ["/data/twice", "Taken off once"],
        ["/materials?view=all", "6 taken off"],
        ["/materials?view=all&open=RM-01|KG", "6 KG taken off, written twice"],
        ["/plan", "5 taken off"],
        ["/shortages", "5 taken off"],
        ["/overview", "5 taken off"],
        ["/procurement?view=material", "5 taken off"],
        ["/orders?view=all", "Written twice with P/MO/00001"],
        ["/orders?view=all&open=P/PCON/00002", "What was decided"],
      ] as const) {
        // As a link of the pages goes there: the made-up plan begins anew with the document.
        await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate", { state: {} })); }, at);
        await expect(page.getByText(says).first()).toBeVisible();
        await still(page);
        await readable(page, ".hd-main, main");
        await inside(page);
        expect(await cut(page), at).toEqual([]);
        const wide = await wider(page);
        await inside(page);
        expect(await cut(page), `${at} in wide letters`).toEqual([]);
        await wide.evaluate((style) => (style as unknown as HTMLElement).remove());
      }
    });
  });

test("written twice: looked at, approved from the keyboard, and undone", async ({ page }) => {
  await page.goto("/data?made=twice");
  await page.getByRole("tab", { name: /^Written twice\?/ }).click();
  await page.getByRole("button", { name: "S-A" }).click();
  await expect(panel(page).getByRole("heading", { name: "Sales line S-A" })).toBeFocused();
  await expect(box(page, "RM-01")).toHaveValue("");
  // The button leads to what is missing.
  await panel(page).getByRole("button", { name: "Say how much is written twice" }).press("Enter");
  await expect(box(page, "RM-01")).toBeFocused();
  await page.keyboard.type("7");
  await expect(panel(page).getByText("At most 6 KG")).toBeVisible();
  await box(page, "RM-01").fill("6");
  await box(page, "RM-02").fill("5");
  await expect(panel(page).getByText("1 other order becomes ready. No order gets worse.")).toBeVisible();
  await box(page, "RM-02").press("Enter");
  await expect(proof(page)).toBeFocused();
  await expect(panel(page).getByText("Say how you know it. Without that nothing is taken off.")).toBeVisible();
  await page.keyboard.type("Both are on the sales order");
  await page.keyboard.press("Enter");
  await expect(page.locator(".nx-plan")).toContainText("being worked out again");
  await expect(page.locator(".nx-plan")).toHaveText(/Plan 2 · 2 taken off$/, { timeout: 8000 });
  await expect(page.getByRole("table", { name: "Written twice?" })).toContainText("Taken off once");

  await panel(page).getByRole("link", { name: "P/PCON/00002" }).click();
  await expect(panel(page).getByText(/^Written twice with P\/MO\/00001\./)).toBeVisible();
  await panel(page).getByRole("link", { name: "What was decided" }).click();
  await page.getByRole("button", { name: "S-A" }).click();
  await panel(page).getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo and work out again" }).click();
  await expect(page.locator(".nx-plan")).toHaveText(/plan 3$/, { timeout: 8000 });
  await expect(page.getByRole("tab", { name: /^Written twice\?/ })).toContainText("2");
});

test.describe("written twice, on a phone", () => {
  test.use(PHONE);
  test("the pair is read and decided, and closing it finds the list", async ({ page }) => {
    await page.goto("/data/twice?made=twice");
    await page.getByRole("button", { name: /Details/ }).first().click();
    await expect(box(page, "RM-01")).toBeVisible();
    await takeOff(page);
    await expect(panel(page).getByRole("button", { name: "Undo" })).toBeVisible();
    await page.goBack();
    await expect(panel(page)).toHaveCount(0);
    await expect(page.getByText("Taken off once")).toBeVisible();
  });
});
