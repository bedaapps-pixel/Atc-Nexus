/** Notices (T124) in a browser: the bell on every page and the list, with the made-up team of src/made. */
import { expect, type Page } from "@playwright/test";
import { inside, readable, SCREENS, test, wider } from "./made";

const still = async (page: Page) => {
  await expect(page.locator(".hd-loading")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
};
const list = (page: Page) => page.getByRole("list", { name: "Notices" });

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const theme of ["light", "dark"] as const)
      test(`the bell and the list are whole and can be read, ${theme}`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.emulateMedia({ colorScheme: theme });
        for (const [path, bell, picture] of [
          ["/tasks?view=notices", 0, "notices"],
          ["/reports", 2, "bell"],
          ["/tasks?view=notices&made=reads", 0, "notices-rights"],
          ["/tasks?view=notices&made=calm", 0, "notices-none"],
        ] as const) {
          await page.goto(path);
          await still(page);
          if (bell) await page.getByRole("button", { name: `Notifications: ${bell}` }).click();
          await expect(page.getByText(/Omar Planner published|Ann Planner changed your rights|^No notice$/).first()).toBeVisible({ timeout: 20_000 });
          if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/${picture}-${name}-${theme}.png` });
          await readable(page);
          for (const letters of ["Windows", "wide"]) {
            if (letters === "wide") await wider(page);
            await inside(page);
            const out = await page.locator(".nx-notices li *, .hd-notes *").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline" && !e.matches(".hd-sr, svg, svg *")).map((e) => e.textContent));
            expect(out).toEqual([]);
          }
        }
      });
  });

test("the bell stands at the top right, over the page, and the ring under the account", async ({ page }) => {
  await page.goto("/reports");
  await still(page);
  await expect(page.locator(".nx-foot").getByRole("button", { name: "Actions" })).toBeVisible();
  const [bell, account] = await Promise.all([page.getByRole("button", { name: "Notifications: 2" }).boundingBox(), page.getByRole("button", { name: /^Account of/ }).boundingBox()]);
  expect(bell!.y + bell!.height).toBeLessThan(48);
  expect(bell!.x + bell!.width).toBeGreaterThan(page.viewportSize()!.width - 24);
  expect(account!.y).toBeGreaterThan(page.viewportSize()!.height / 2);
});

test("by keyboard: from the bell to the task, and the notice is read there and in the list", async ({ page }) => {
  await page.goto("/reports");
  await page.getByRole("button", { name: "Notifications: 2" }).press("Enter");
  // It begins above the tasks: Enter once more marks nothing as read.
  const bell = page.getByRole("dialog", { name: "Notifications" });
  await expect(bell.locator(".nx-bell-in")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(bell.getByRole("link", { name: "Open Tasks" })).toBeFocused();
  await expect(bell.getByRole("listitem")).toHaveCount(8);
  for (let n = 0; n < 5; n++) await page.keyboard.press("Tab");
  await expect(bell.getByRole("button", { name: "Mark all as read" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/tasks\?open=5/);
  await expect(page.getByRole("complementary", { name: "Read it with the store" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Notifications: 1" })).toBeVisible();
  await page.getByRole("tab", { name: /Notices/ }).click();
  await expect(list(page).getByText("Not read yet")).toHaveCount(1);
  await page.getByRole("button", { name: "Mark all as read" }).press("Enter");
  await expect(list(page).getByText("Not read yet")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark all as read" })).toHaveCount(0);
});

test("with the switch off there is no bell", async ({ page, off }) => {
  await page.goto(`${off}/materials`);
  await still(page);
  await expect(page.getByRole("button", { name: /^Account of/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Notifications/ })).toHaveCount(0);
});

test("while nothing is known the bell does not say that nothing waits", async ({ page }) => {
  await page.goto("/reports?made=slow");
  await page.getByRole("button", { name: "Notifications" }).click();
  const bell = page.getByRole("dialog", { name: "Notifications" });
  await expect(bell.locator(".hd-loading")).toHaveCount(2);
  await expect(bell.getByText(/Nothing/)).toHaveCount(0);
  await expect(bell.getByRole("listitem")).toHaveCount(8, { timeout: 20_000 });
});
