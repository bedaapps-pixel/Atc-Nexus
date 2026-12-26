/** The reports that Ask AI changes before the eyes of the person (T152): what is seen of them on each screen, and the ways back. On the answers of src/made. */
import { expect, type Page } from "@playwright/test";
import { inside, PHONE, readable, SCREENS, test } from "./made";

const ASKED = "Make Overdue incoming clearer, and take Expedite delivery off";
const strip = (page: Page, name: string | RegExp) => page.locator("#hd-main").getByRole("group", { name });
/** Asked, carried out to its end, and the panel closed again. */
const changed = async (page: Page) => {
  await page.goto("/reports");
  await page.getByRole("button", { name: /Ask AI/ }).first().click();
  const panel = page.getByRole("complementary", { name: "Ask AI" });
  await panel.getByRole("textbox").fill(ASKED);
  await panel.getByRole("button", { name: /^Send/ }).click();
  // A phone has the page in place of the panel, and the end stands on the bar.
  const close = page.getByRole("region", { name: "Ask AI works on the page" }).getByRole("button", { name: "Close" });
  await expect(close.or(page.locator(".nx-run-card[data-mode=done]"))).toBeVisible({ timeout: 60_000 });
  if (await close.isVisible()) await close.click();
  else await panel.getByRole("button", { name: /^Close/ }).click();
};
const opens = async (page: Page) => {
  await page.locator("#hd-main").getByRole("link", { name: "Overdue incoming" }).click();
  await expect(strip(page, "Changed by you with Ask AI")).toBeVisible();
  await expect(page.locator(".nx-tops .nx-card").last()).toBeVisible();
};

for (const { name, of } of [...SCREENS, { name: "low", of: { viewport: { width: 1280, height: 600 } } }]) {
  test.describe(`at ${name}`, () => {
    test.use(of);
    for (const theme of ["light", "dark"] as const) {
      test(`${theme}: the list, and a report with its figures, chart, colours and bars, whole and readable`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await changed(page);
        await expect(strip(page, "Expedite delivery off your reports")).toBeVisible();
        await inside(page);
        await readable(page, "#hd-main");
        await opens(page);
        await inside(page);
        await readable(page, "#hd-main");
        // The table keeps its height, however low the window is.
        const high = async () => (await page.locator(".nx-list .hd-scroll").boundingBox())!.height;
        expect(await high()).toBeGreaterThan(180);
        for (const [width, height] of name === "low" ? [[1280, 600], [1366, 650], [900, 700]] as const : []) {
          await page.setViewportSize({ width, height });
          await expect.poll(high, { message: `${width}` }).toBeGreaterThan(300);
          await inside(page);
        }
        // A bar has its number beside it, and nothing of a figure is cut.
        const wrong = await page.locator(".nx-barred, .nx-tops-figures dd, .nx-tops-figures dt").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
        expect(wrong).toEqual([]);
      });
    }
  });
}

test("Original, Undo of it, and Undo of the whole request, which brings the other report back too", async ({ page }) => {
  await changed(page);
  await opens(page);
  const table = page.getByRole("table", { name: "Overdue incoming" });
  await expect(table.getByRole("columnheader", { name: /Local or import/ })).toHaveCount(0);
  await strip(page, "Changed by you with Ask AI").getByRole("button", { name: "Original" }).click();
  await expect(table.getByRole("columnheader", { name: /Local or import/ })).toBeVisible();
  await expect(page.locator(".nx-tops")).toHaveCount(0);
  await strip(page, "The report as Nexus has it").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".nx-tops")).toBeVisible();
  await strip(page, "Changed by you with Ask AI").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("#hd-main .nx-mystrip")).toHaveCount(0);
  await page.locator("#hd-main").getByRole("link", { name: "Reports" }).click();
  await expect(page.getByText("8 reports", { exact: false }).first()).toBeVisible();
});

test("what is off the list stands under Removed, over nothing that it hides, and one press brings it back", async ({ page }) => {
  await changed(page);
  await strip(page, "Expedite delivery off your reports").getByRole("button", { name: "Removed (1)" }).click();
  const back = page.getByRole("button", { name: "Bring Expedite delivery back" });
  await expect(back).toBeInViewport({ ratio: 1 });
  await back.click();
  await expect(page.getByText("8 reports", { exact: false }).first()).toBeVisible();
  await expect(page.locator("#hd-main").getByRole("link", { name: "Expedite delivery" })).toBeVisible();
});

test.describe("the steps on a phone", () => {
  test.use(PHONE);
  test("Stop keeps what is done, and the way back stands over the report", async ({ page }) => {
    await page.goto("/reports");
    await page.getByRole("button", { name: /Ask AI/ }).first().click();
    const panel = page.getByRole("complementary", { name: "Ask AI" });
    await panel.getByRole("textbox").fill(ASKED);
    await panel.getByRole("button", { name: /^Send/ }).click();
    await expect(page.locator(".nx-tops-figures dd").first()).toBeVisible({ timeout: 40_000 });
    await page.getByRole("button", { name: /^Stop/ }).last().click();
    await expect(strip(page, "Changed by you with Ask AI").getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(page.locator(".nx-run-bar")).toHaveCount(0);
    await expect(page.locator(".nx-tops-figures dd")).toHaveCount(1);
    await expect(page.locator(".nx-tops .nx-card")).toHaveCount(0);
    await inside(page);
  });
});
