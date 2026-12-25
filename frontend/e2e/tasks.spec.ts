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

test("a task from an order", async ({ page }) => {
  await page.goto("/orders");
  // The panel is open. Four presses and one line of words, by keyboard.
  await page.locator("tbody th button, tbody td button").filter({ hasText: /\S/ }).first().press("Enter");
  const panel = page.getByRole("complementary");
  await expect(panel.getByText("Nothing is open about it.")).toBeVisible();
  const there = page.url();
  const count = Number(await page.getByRole("link", { name: /^Tasks/ }).innerText().then((t) => t.replace(/\D/g, "")));
  await panel.getByRole("button", { name: "Give a task" }).press("Enter");
  const form = page.getByRole("dialog", { name: "Give a task" });
  await expect(form.getByText(/^About order P\/MO\//)).toBeVisible();
  await form.getByRole("textbox", { name: "What is to be done" }).fill("Ask when it leaves");
  await form.getByRole("combobox", { name: "Who does it" }).selectOption({ label: "Ann Planner (you)" });
  await form.getByRole("button", { name: "Give the task" }).press("Enter");
  // It stands there at once, the menu counts it, and the panel is still the same.
  await expect(form).toHaveCount(0);
  await expect(panel.getByRole("heading", { name: "Tasks (1 open)" })).toBeVisible();
  await expect(panel.getByText("With Ann Planner for 0 days")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Tasks/ })).toContainText(String(count + 1));
  expect(page.url()).toBe(there);
  // To the task, from it to the order, and Back twice to where it was.
  await panel.getByRole("link", { name: "Ask when it leaves" }).press("Enter");
  const task = page.getByRole("complementary", { name: "Ask when it leaves" });
  await task.getByRole("link", { name: /^P\/MO\// }).press("Enter");
  await expect(page.getByRole("complementary").getByRole("heading", { name: "Tasks (1 open)" })).toBeVisible();
  await page.goBack();
  await expect(task).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(there);
  await expect(panel.getByRole("link", { name: "Ask when it leaves" })).toBeVisible();
  // Escape closes the form alone, and the panel stays.
  await panel.getByRole("button", { name: "Give a task" }).press("Enter");
  await expect(form).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button", { name: "Give a task" })).toBeFocused();
});

for (const { name, of } of SCREENS)
  test.describe(`where the question arises, ${name}`, () => {
    test.use(of);
    for (const theme of ["light", "dark"] as const)
      test(`tasks are whole and can be read, ${theme}`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.emulateMedia({ colorScheme: theme });
        const panel = page.getByRole("complementary");
        const line = async () => void (await panel.getByRole("button", { name: /^Tasks about / }).first().click());
        for (const [path, picture, first] of [
          ["/orders?view=all&open=P%2FMO%2F26027", "order", undefined],
          ["/materials?view=all&open=BM-0170%7CPC", "material", line],
          ["/procurement?open=supplier%3ANorrvik+Steel", "supplier", line],
          ["/procurement?view=material&open=BM-0170%7CPC", "buy", line],
          ["/reports/readiness", "report", () => page.getByRole("main").getByRole("button", { name: /^Tasks/ }).click()],
        ] as const) {
          await page.goto(path);
          await expect(page.getByRole("button", { name: picture === "report" ? /^Tasks/ : "Give a task" }).first()).toBeVisible({ timeout: 20_000 });
          await still(page);
          await first?.();
          const give = page.getByRole("button", { name: "Give a task" }).last();
          const whole = async () => {
            await give.evaluate((e) => e.scrollIntoView({ block: "center" }));
            expect(await give.evaluate((e) => { const { left, right } = e.getBoundingClientRect(); return left >= 0 && right <= innerWidth && e.scrollWidth <= e.clientWidth + 1; })).toBe(true);
          };
          await expect(give).toBeVisible();
          await whole();
          if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/about-${picture}-${name}-${theme}.png` });
          await readable(page);
          for (const letters of ["Windows", "wide"]) {
            if (letters === "wide") await wider(page);
            await inside(page);
            await whole();
          }
        }
      });
  });
