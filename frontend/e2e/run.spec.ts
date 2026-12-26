/** Ask AI at work on the pages: what is seen of it, that nothing lies under its bar, and that the last press is the person's. On the answers of src/made. */
import { expect, type Page } from "@playwright/test";
import { inside, PHONE, readable, SCREENS, test } from "./made";

const LIST = "Open the orders that Norrvik Steel holds and that start within 30 days, and take them as Excel";
const bar = (page: Page) => page.getByRole("region", { name: "Ask AI works on the page", includeHidden: true });
const card = (page: Page) => page.locator(".nx-run-card");
const says = (page: Page, words: string | RegExp) => expect(bar(page).locator("[role=status]")).toContainText(words, { timeout: 40_000 });
const asks = async (page: Page, words: string, at = "/overview") => {
  await page.goto(at);
  await page.locator(".hd-assistant-open, .nx-foot").getByRole("button", { name: /Ask AI/ }).or(page.getByRole("button", { name: /Ask AI/ })).first().click();
  const panel = page.getByRole("complementary", { name: "Ask AI" });
  await panel.getByRole("textbox").fill(words);
  await panel.getByRole("button", { name: /^Send/ }).click();
};
const where = (page: Page) => decodeURIComponent(new URL(page.url()).pathname + new URL(page.url()).search).replaceAll("+", " ");
/** A piece of the ring moves to its place, and is pressed there. */
const pressPiece = async (page: Page, name: RegExp) => {
  const piece = page.locator(".nx-ring").getByRole("menuitem", { name });
  await piece.evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
  const b = (await piece.boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
};
/** Nothing of the bar lies on it. */
const free = async (page: Page, what: ReturnType<Page["locator"]>) => {
  const [a, b] = [(await what.boundingBox())!, (await bar(page).boundingBox())!];
  expect(a.y + a.height <= b.y || a.y >= b.y + b.height || a.x + a.width <= b.x || a.x >= b.x + b.width, "the bar lies on it").toBe(true);
};

for (const { name, of } of SCREENS) {
  test.describe(`at ${name}`, () => {
    test.use(of);
    for (const theme of ["light", "dark"] as const) {
      test(`${theme}: a material is ticked with its reason, the button can be pressed, and nothing is excluded before that`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await asks(page, "Show me how to exclude it");
        await says(page, "Your press");
        const press = page.locator("#hd-main aside").getByRole("button", { name: /^Exclude 1 material/ });
        await expect(press).toBeInViewport({ ratio: 1 });
        await free(page, press);
        await inside(page);
        // The list behind the form is looked at in settings.spec.ts.
        await readable(page, "#hd-main aside");
        await readable(page, ".nx-run-bar");
        const count = page.getByRole("tab", { name: /^Excluded materials/ });
        await expect(count).toContainText("0");
        await press.click();
        await expect(page.getByText("PB-0030 is excluded.", { exact: false }).first()).toBeVisible();
        await expect(count).toContainText("1");
        await expect(bar(page)).toHaveCount(name === "1440" || name === "1280" ? 0 : 1);
      });
    }
  });
}

test("the steps to a file: the hand is on what it presses, the bar beside the panel, and at the end the way back", async ({ page }) => {
  await asks(page, LIST);
  await says(page, /3 of 5/);
  await expect(page.locator(".nx-run-hand")).toBeVisible();
  await free(page, page.getByRole("complementary", { name: "Ask AI" }));
  const file = page.waitForEvent("download");
  await expect(card(page)).toHaveAttribute("data-mode", "done", { timeout: 40_000 });
  expect((await file).suggestedFilename()).toMatch(/\.xlsx$/);
  expect(where(page)).toBe("/orders?held=supplier:Norrvik Steel&view=all&start=soon");
  await expect(page.locator(".nx-run-hand")).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: /^Start/ })).toHaveAttribute("aria-sort", "ascending");
  await readable(page, ".hd-assistant");
  await card(page).getByRole("button", { name: "Back to where I was" }).click();
  await expect.poll(() => where(page)).toBe("/overview");
});

test("Esc stops it, a press on the page pauses it, and Back pauses it too", async ({ page }) => {
  await asks(page, LIST);
  await says(page, /2 of 5/);
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveAttribute("data-mode", "stopped");
  const there = page.url();
  await page.waitForTimeout(1500);
  expect(page.url()).toBe(there);
  await card(page).getByRole("button", { name: "Run again" }).click();
  await says(page, /3 of 5/);
  await page.locator("#hd-main .hd-pagebar").first().click({ position: { x: 2, y: 2 } });
  await says(page, "You took over");
  await bar(page).getByRole("button", { name: "Carry on" }).click();
  await says(page, /4 of 5/);
  await page.goBack();
  await says(page, "You took over");
  await bar(page).getByRole("button", { name: "Stop" }).click();
  await expect(card(page)).toHaveAttribute("data-mode", "stopped");
});

test("a task: its form has the words, and Esc closes it with nothing given", async ({ page }) => {
  await asks(page, "Prepare a task about it");
  const form = page.getByRole("dialog", { name: "Give a task" });
  await expect(form.getByRole("textbox").first()).toHaveValue("Call Norrvik Steel", { timeout: 40_000 });
  await says(page, "Your press");
  await readable(page, "[role=dialog]");
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await expect(card(page)).toHaveAttribute("data-mode", "stopped");
});

test("kept as a macro, the ring goes the same way and takes the file", async ({ page }) => {
  await asks(page, LIST);
  await expect(card(page)).toHaveAttribute("data-mode", "done", { timeout: 40_000 });
  await card(page).getByRole("button", { name: "Keep as a macro" }).click();
  await expect(page.getByText("stands in the ring, under Macros", { exact: false })).toBeVisible();
  await card(page).getByRole("button", { name: "Back to where I was" }).click();
  // The ring closes when the page under it becomes another one, and the address is there before the page is.
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();
  await page.keyboard.press("Control+.");
  await pressPiece(page, /^Macros/);
  const file = page.waitForEvent("download");
  await pressPiece(page, /^Orders held by Norrvik/);
  await file;
  expect(where(page)).toBe("/orders?held=supplier:Norrvik Steel&view=all&start=soon");
});

test.describe("where the panel lies over the page", () => {
  for (const [name, of] of [["1100", { viewport: { width: 1100, height: 760 } }], ["phone", PHONE]] as const) {
    test.describe(name, () => {
      test.use(of);
      test("it closes for the work, and the bar says what came of it", async ({ page }) => {
        await asks(page, LIST);
        await says(page, /2 of 5/);
        await expect(page.getByRole("complementary", { name: "Ask AI" })).toHaveCount(0);
        await free(page, page.locator("#hd-main .hd-pagebar").first());
        await says(page, /The Excel file is in your downloads/);
        await inside(page);
        // The hand left the page a little further down, with a button half under the strip at the top.
        await page.getByRole("button", { name: "Kept views" }).evaluate((e) => e.scrollIntoView({ block: "center" }));
        await readable(page);
        await bar(page).getByRole("button", { name: "Back to where I was" }).click();
        await expect.poll(() => where(page)).toBe("/overview");
      });
    });
  }
});
