/** Reports and the kept views in a browser (T088, T090; p18, p19), on the answers of src/made. */
import { expect, type Locator, type Page } from "@playwright/test";
import { BAR, cut, inside, openMenu, PHONE, readable, SCREENS, test, wider } from "./made";

const REPORTS = [["buy", "To buy"], ["late", "Late from suppliers"], ["readiness", "Readiness of orders"]] as const;
const drawn = (page: Page, name: string) => expect(page.getByRole("table", { name, exact: true }).locator("tbody td").first()).toBeVisible();
const views = (page: Page) => page.getByRole("button", { name: /^(Kept views|Keep this view$)/ }).first();
/** The box with the views. */
const box = async (page: Page) => {
  await views(page).click();
  return page.locator(".nx-views-kept");
};
const keep = async (page: Page, name: string) => {
  const open = await box(page);
  await open.getByLabel("Name of a new view").fill(name);
  await open.getByRole("button", { name: "Keep this view" }).click();
  await expect(page.getByText(`“${name}” is kept.`)).toBeVisible();
  await page.keyboard.press("Escape");
};
const within = async (page: Page, what: Locator) => {
  const at = (await what.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect([at.x >= 0, at.y >= 0, at.x + at.width <= width, at.y + at.height <= height]).toEqual([true, true, true, true]);
};

for (const { name, of } of [...SCREENS, { name: "1920", of: { viewport: { width: 1920, height: 1080 } } }])
  for (const colorScheme of ["light", "dark"] as const)
    test.describe(`${name}, ${colorScheme}`, () => {
      test.use({ ...of, colorScheme });
      test("every report is whole and can be read, in our letters and in wider ones", async ({ page }) => {
        for (const [id, title] of REPORTS) {
          await page.goto(`/reports?report=${id}`);
          await drawn(page, title);
          await expect.poll(() => cut(page)).toEqual([]);
          await inside(page);
          await readable(page);
        }
        await wider(page);
        await inside(page);
      });
      test("the kept views are whole and can be read", async ({ page }) => {
        await page.goto("/orders?view=all&start=soon");
        await drawn(page, "MO Readiness: All");
        await keep(page, "For the call on Sunday, with everything that starts soon");
        const open = await box(page);
        await expect(open.getByText("in use")).toBeVisible();
        await within(page, open);
        await inside(page);
        await readable(page);
        await open.getByRole("button", { name: /^Delete “For the call/ }).click();
        await expect(open.getByRole("button", { name: "Keep it" })).toBeFocused();
        await within(page, open);
      });
    });

test.describe("on a desk of 1440", () => {
  test("another report begins without the filters of the one before, also when that was not read yet", async ({ page }) => {
    let go = () => {};
    const wait = new Promise<void>((r) => (go = r));
    await page.addInitScript(() => {
      const real = window.fetch;
      Object.defineProperty(window, "fetch", { configurable: true, get: () => real, set: (made: typeof fetch) => Object.defineProperty(window, "fetch", { value: async (...a: Parameters<typeof fetch>) => {
        if (String(a[0]).includes("/api/reports/late?")) await (window as unknown as { held: () => Promise<void> }).held();
        return made(...a);
      } }) });
    });
    await page.exposeFunction("held", () => wait);
    await page.goto("/reports?report=late&origin=Local&by=category");
    await page.getByRole("tab", { name: /Readiness of orders/ }).click();
    await drawn(page, "Readiness of orders");
    go();
    expect(new URL(page.url()).search).toBe("?report=readiness");
  });
  test("every column of a report stands in sight beside the narrow menu, also beside a scroll bar of Windows", async ({ page }) => {
    await page.setViewportSize({ width: 1440 - BAR, height: 900 });
    for (const [id, title] of REPORTS) {
      await page.goto(`/reports?report=${id}`);
      await drawn(page, title);
      expect(await page.locator(".hd-scroll").evaluate((e) => e.scrollWidth - e.clientWidth), title).toBeLessThanOrEqual(0);
    }
    await openMenu(page);
    await inside(page);
  });
  test("the views of the table itself are gone, and Columns stays", async ({ page }) => {
    for (const [at, table] of [["/materials?view=all", "Material Explorer: All"], ["/plan", "Material Plan"], ["/orders?view=all", "MO Readiness: All"], ["/shortages", "Shortage Analysis"], ["/reports?report=buy", "To buy"]] as const) {
      await page.goto(at);
      await drawn(page, table);
      await expect(page.getByRole("button", { name: "Views", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Columns" })).toBeVisible();
      await expect(views(page)).toBeVisible();
    }
  });
});

test("a kept report", async ({ page }) => {
  await page.goto("/reports");
  await drawn(page, "To buy");
  await page.getByRole("tab", { name: /Late from suppliers/ }).click();
  await drawn(page, "Late from suppliers");
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByRole("combobox", { name: "Local or import" }).selectOption("Local");
  await page.keyboard.press("Escape");
  await page.getByRole("combobox", { name: "Rows under headings" }).selectOption("Not grouped");
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("checkbox", { name: "Description" }).uncheck();
  await page.keyboard.press("Escape");
  await keep(page, "For the Sunday call");
  const seen = await page.getByRole("table").innerText();
  const pick = page.getByRole("combobox", { name: "Kept views" });
  await pick.selectOption("Without a view");
  await expect(page).toHaveURL(/report=late$/);
  await expect(page.getByRole("columnheader", { name: /Description/ })).toBeVisible();
  // From here two presses: the view, then Export.
  await pick.selectOption("For the Sunday call");
  const sent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  const file = await sent;
  expect(await page.getByRole("table").innerText()).toBe(seen);
  const said = JSON.parse(await (await import("node:fs/promises")).readFile(await file.path(), "utf8"));
  expect(said).toMatchObject({ group: null, shown: "Local or import: Local" });
  expect(said.columns).not.toContain("name");
  expect(said.rows).toHaveLength(await page.getByRole("table").locator("tbody tr").count());
});

test("the page opens with the view that was chosen for it, and never over a link or Back", async ({ page }) => {
  await page.goto("/shortages?action=late");
  await drawn(page, "Shortage Analysis");
  await keep(page, "Late");
  const open = await box(page);
  await open.getByRole("button", { name: "Open the page with “Late”" }).click();
  await expect(open.getByText("The page opens with it, in use")).toBeVisible();
  await page.keyboard.press("Escape");
  const menu = page.getByRole("navigation");
  await menu.getByRole("link", { name: "Data" }).click();
  await menu.getByRole("link", { name: "Shortage Analysis" }).click();
  await drawn(page, "Shortage Analysis");
  await expect(page).toHaveURL(/\/shortages\?action=late$/);
  await expect(views(page)).toHaveText("Late");
  await page.getByRole("combobox", { name: "Action" }).selectOption("All actions");
  await expect(page).toHaveURL(/\/shortages$/);
  await menu.getByRole("link", { name: "Data" }).click();
  await page.goBack();
  await drawn(page, "Shortage Analysis");
  await expect(page).toHaveURL(/\/shortages$/);
});

test("by keyboard: a view is kept, chosen and left", async ({ page }) => {
  await page.goto("/reports?report=buy");
  await drawn(page, "To buy");
  await views(page).focus();
  await page.keyboard.press("Enter");
  const name = page.getByLabel("Name of a new view");
  for (let i = 0; i < 6 && !(await name.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(name).toBeFocused();
  await page.keyboard.type("Purchase meeting");
  await page.keyboard.press("Enter");
  await expect(page.getByText("“Purchase meeting” is kept.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".nx-views-kept")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Keep this view" })).toBeFocused();
  // A row by its name, and back to the same place.
  const first = page.getByRole("table").locator("tbody tr:not(.hd-group) button").first();
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/materials\?/);
  await page.goBack();
  await drawn(page, "To buy");
  await expect(first).toBeFocused();
});

test.describe("on a phone", () => {
  test.use(PHONE);
  test("the views stand beside the list, and a finger finds each button", async ({ page }) => {
    for (const at of ["/orders", "/reports?report=late", "/materials", "/procurement"]) {
      await page.goto(at);
      await expect(views(page)).toBeVisible();
      await views(page).tap();
      const small = await page.locator(".nx-views-kept").getByRole("button").evaluateAll((all) => all.filter((b) => b.getBoundingClientRect().height < 32).map((b) => b.textContent));
      expect(small).toEqual([]);
      await within(page, page.locator(".nx-views-kept"));
      await page.keyboard.press("Escape");
    }
  });
});
