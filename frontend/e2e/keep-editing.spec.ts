/** What is written in a form stays when “Keep editing” is pressed twice, by mouse, finger or key (A174; the `Dialog` of hadi-ui). */
import { expect, type Locator, type Page } from "@playwright/test";
import { choose } from "./choose";
import { PHONE, test } from "./made";

/** The library takes no press for half a second after the one that opened a window. */
const rest = (page: Page) => page.waitForTimeout(600);

/** Leaves the form, is asked, and presses “Keep editing” twice in one place, `at` so far along the button. */
async function keepsTwice(page: Page, box: Locator, at: number, finger: boolean) {
  await box.getByRole("button", { name: "Close", exact: true }).click();
  const keep = box.getByRole("button", { name: "Keep editing" });
  await expect(keep).toBeVisible();
  await rest(page);
  const b = (await keep.boundingBox())!;
  const [x, y] = [b.x + b.width * at, b.y + b.height / 2];
  if (finger) for (let i = 0; i < 2; i++) await page.touchscreen.tap(x, y);
  else await page.mouse.dblclick(x, y, { delay: 20 });
  await rest(page);
  await expect(keep).toHaveCount(0);
  await expect(box).toBeVisible();
}

const FORMS: { name: string; words: string; open: (page: Page) => Promise<Locator> }[] = [
  {
    name: "a new task",
    words: "Ask for the dra",
    open: async (page) => {
      await page.goto("/tasks?view=team");
      await page.getByRole("button", { name: "Give a task" }).click();
      const box = page.getByRole("dialog", { name: "Give a task" });
      await choose(box.getByRole("combobox", { name: "Who does it" }), "Omar Planner, Planner"); // so that it could be sent
      return box;
    },
  },
  {
    name: "a task that is changed",
    words: "Ask the store ag",
    open: async (page) => {
      await page.goto("/tasks?open=1");
      await page.getByRole("complementary").getByRole("button", { name: "Change" }).click();
      return page.getByRole("dialog");
    },
  },
  {
    name: "the reason of an order",
    words: "The customer ask",
    open: async (page) => {
      await page.goto("/orders?view=ready");
      await page.locator("tr[data-row], .nx-list li").getByRole("button").first().click(); // on a phone it stands in the panel alone
      await page.getByRole("complementary").getByRole("button", { name: /^(Say why|Still needed)/ }).click();
      const box = page.getByRole("dialog");
      await box.getByRole("radio", { name: "Postponed" }).check();
      return box;
    },
  },
];

for (const [screen, of] of [["1440", {}], ["390", PHONE]] as const)
  test.describe(screen, () => {
    test.use(of);
    for (const { name, words, open } of FORMS)
      test(`${name} stays as it was written`, async ({ page }) => {
        const box = await open(page);
        const field = box.getByRole("textbox").first();
        await field.fill(words);
        await rest(page);
        for (const at of [0.1, 0.5, 0.9]) {
          await keepsTwice(page, box, at, screen === "390");
          await expect(field).toHaveValue(words);
        }
        // By key: one Enter too many does nothing.
        await field.focus();
        await page.keyboard.press("Escape");
        await box.getByRole("button", { name: "Keep editing" }).focus();
        await page.keyboard.press("Enter");
        await page.keyboard.press("Enter");
        await rest(page);
        await expect(box).toBeVisible();
        await expect(field).toHaveValue(words);
        // What the person means still happens, at the first press.
        await page.keyboard.press("Escape");
        await box.getByRole("button", { name: "Discard" }).click();
        await expect(box).toHaveCount(0);
        await expect(page.getByText(words)).toHaveCount(0); // nothing of it was sent
      });
  });
