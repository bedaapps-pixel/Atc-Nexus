/** Tasks (T122) in a browser, with the made-up team of src/made. */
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
      test(`the lists and a task are whole and can be read, ${theme}`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.emulateMedia({ colorScheme: theme });
        for (const [path, says, picture] of [
          ["/tasks?view=team", "Count it in the store", "tasks"],
          ["/tasks?view=done", "Order new labels", "tasks-done"],
          ["/tasks?open=1", "They send it on Sunday.", "task"],
          ["/tasks?view=team&open=2&made=reads", "Only Omar Planner, or a Super Admin", "task-reads"],
          ["/tasks?made=calm", "Nothing waits for you", "tasks-none"],
        ] as const) {
          await page.goto(path);
          await expect(page.getByText(says).first()).toBeVisible({ timeout: 20_000 });
          await still(page);
          if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/${picture}-${name}-${theme}.png` });
          await readable(page);
          for (const letters of ["Windows", "wide"]) {
            if (letters === "wide") await wider(page);
            await inside(page);
            if (!path.includes("open")) await expect.poll(() => cut(page)).toEqual([]);
          }
        }
      });
  });

test("every column that page 22 names is in sight at 1440, beside the open menu too", async ({ page }) => {
  await page.goto("/tasks?view=team");
  await still(page);
  for (const head of ["Task", "Pending with", "Pending days", "Days in all", "Last update", "Status"]) await expect(page.getByRole("columnheader", { name: head })).toBeInViewport({ ratio: 1 });
});

test("a task from hand to hand", async ({ page }) => {
  await page.goto("/tasks?view=team");
  // Given, by keyboard alone.
  await page.getByRole("button", { name: "Give a task" }).press("Enter");
  const form = page.getByRole("dialog", { name: "Give a task" });
  await expect(form.getByRole("textbox", { name: "What is to be done" })).toBeVisible();
  await form.getByRole("textbox", { name: "What is to be done" }).focus();
  await page.keyboard.type("Ask for the drawing");
  await page.keyboard.press("Tab");
  await expect(form.getByRole("combobox", { name: "Who does it" })).toBeFocused();
  await expect(form.getByRole("option", { name: "Omar Planner, Planner" })).toBeAttached();
  await page.keyboard.type("Omar");
  await form.getByRole("button", { name: "Give the task" }).press("Enter");
  await expect(form).toHaveCount(0);
  // Opened, written on, handed over.
  await page.getByRole("button", { name: "Ask for the drawing" }).press("Enter");
  await expect(page).toHaveURL(/open=7/);
  const panel = page.getByRole("complementary", { name: "Ask for the drawing" });
  await panel.getByRole("textbox", { name: "Write something" }).fill("The one of May.");
  await panel.getByRole("button", { name: "Add" }).press("Enter");
  await expect(panel.getByText("The one of May.", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Hand over" }).press("Enter");
  const hand = page.getByRole("dialog", { name: "Hand the task over" });
  await hand.getByRole("combobox", { name: "To whom" }).selectOption({ label: "Rana Reader" });
  await hand.getByRole("button", { name: "Hand over" }).press("Enter");
  await expect(panel.getByText("From Omar Planner to Rana Reader")).toBeVisible();
  // Completed after a second word, and found again there with its history.
  await panel.getByRole("button", { name: "Complete" }).press("Enter");
  await page.getByRole("alertdialog").getByRole("button", { name: "Complete the task" }).press("Enter");
  await expect(panel.getByRole("button", { name: "Complete" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Close" }).press("Enter");
  await expect(page).not.toHaveURL(/open=/);
  await page.getByRole("tab", { name: /Completed/ }).click();
  await expect(page.getByRole("button", { name: "Ask for the drawing" })).toBeVisible();
});

test("what it is about is one press away, and Back finds the task open", async ({ page }) => {
  await page.goto("/tasks?open=1");
  await page.getByRole("complementary").getByRole("link", { name: "P/MO/00002" }).press("Enter");
  await expect(page).toHaveURL(/\/orders\?view=all&open=P%2FMO%2F00002/);
  await page.goBack();
  await expect(page.getByRole("complementary", { name: "Why does it still wait?" })).toBeVisible();
});
