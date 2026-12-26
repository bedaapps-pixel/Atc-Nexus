/** The stories of the pages (StoryCard.tsx) in a browser: whole and readable on each screen, and beside what they light. What they say: src/stories.test.tsx. */
import { expect, type Page } from "@playwright/test";
import { inside, PHONE, readable, SCREENS, test } from "./made";

const PAGES = ["data", "overview", "orders", "shortages", "materials", "plan", "procurement", "tasks", "following", "reports"];
/** The parts that show a place on the page. */
const LIT = { data: ["Question", "Now"], overview: ["Question", "Now"], orders: ["Question", "Now", "Meaning"], shortages: ["Question", "Now", "Meaning"], materials: ["Question", "Now"], plan: ["Question"], procurement: ["Question", "Now", "Meaning"], tasks: ["Question"], following: ["Question", "Now"], reports: ["Question"] };
const sign = (page: Page) => page.getByRole("button", { name: "The story of this page" });
const card = (page: Page) => page.locator(".nx-story");
const begin = async (page: Page, at: string) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(at);
  await sign(page).click({ timeout: 20_000 });
  await expect(page.locator("#nx-story-title")).not.toHaveText("Reading the figures of the page");
};

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const at of PAGES)
      test(`the story of ${at} is whole in each of its parts`, async ({ page }) => {
        await begin(page, `/${at}`);
        for (const part of ["Question", "Now", "Meaning", "Decisions"]) {
          await card(page).getByRole("button", { name: part, exact: true }).click();
          await expect(async () => {
            const { box, w, h, over } = await card(page).evaluate((e) => ({ box: e.getBoundingClientRect().toJSON() as DOMRect, w: innerWidth, h: innerHeight, over: e.scrollWidth - e.clientWidth }));
            expect(box.left >= 0 && box.top >= 0 && box.right <= w && box.bottom <= h, "it stands in the window").toBe(true);
            expect(over, "nothing in it is wider than it").toBeLessThanOrEqual(0);
          }).toPass();
          await inside(page);
          await readable(page, ".nx-story");
        }
      });
    if (name !== "390")
      for (const [at, parts] of Object.entries(LIT))
        test(`the story of ${at} lights what it speaks of`, async ({ page }) => {
          await begin(page, `/${at}`);
          for (const part of parts) {
            await card(page).getByRole("button", { name: part, exact: true }).click();
            await expect(page.locator(".nx-tour-light[data-on]"), part).toHaveCount(1);
          }
        });
  });

test("in the dark every part can be read, and in the largest letters too", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => localStorage.setItem("hadi.size", JSON.stringify({ text: "larger", room: "comfortable" })));
  await begin(page, "/procurement");
  for (const part of ["Question", "Now", "Meaning", "Decisions"]) {
    await card(page).getByRole("button", { name: part, exact: true }).click();
    await inside(page);
    await readable(page, ".nx-story");
  }
});

test.describe("largest letters on a phone", () => {
  test.use(PHONE);
  test("nothing runs over the edge of the card", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("hadi.size", JSON.stringify({ text: "larger", room: "comfortable" })));
    for (const at of ["orders", "procurement"]) {
      await begin(page, `/${at}`);
      for (const part of ["Question", "Now", "Meaning", "Decisions"]) {
        await card(page).getByRole("button", { name: part, exact: true }).click();
        expect(await card(page).evaluate((e) => e.scrollWidth - e.clientWidth), `${at}, ${part}`).toBeLessThanOrEqual(0);
        await expect(page.locator("#nx-story-title"), `${at}, ${part}: it begins with its head`).toBeInViewport({ ratio: 1 });
      }
      await page.keyboard.press("Escape");
    }
  });
});

test("one tale: the next page tells its own by itself, and Back does not tell it again", async ({ page }) => {
  await begin(page, "/orders");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(card(page).getByRole("button", { name: "Next chapter: Shortage Analysis" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/shortages$/);
  await expect(card(page)).toContainText("Shortage Analysis");
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
  await expect(sign(page)).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/\/orders$/);
  await expect(sign(page)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});
