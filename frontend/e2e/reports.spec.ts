/** Reports and the kept views in a browser (T088, T090; p18, p19), on the answers of src/made. */
import { expect, type Locator, type Page } from "@playwright/test";
import { BAR, cut, inside, openMenu, PHONE, readable, SCREENS, test, wider } from "./made";
import { choose } from "./choose";

const REPORTS = [
  ["shortages", "Monthly shortages"], ["readiness", "MO readiness"], ["requirements", "Requirements"], ["projection", "Projection"], ["meeting", "Procurement meeting"], ["hold", "QC hold impact"],
  ["verify", "Verify supply"], ["late", "Overdue incoming"], ["expedite", "Expedite delivery"], ["buy", "Purchase review"],
] as const;
/** Its months stand side by side, as in Shortage Analysis. */
const WIDE = "shortages";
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
        test.slow(); // ten pages in one
        for (const [id, title] of REPORTS) {
          await page.goto(`/reports/${id}`);
          await drawn(page, title);
          await expect.poll(() => cut(page)).toEqual([]);
          await inside(page);
          await readable(page);
        }
        await wider(page);
        await inside(page);
      });
      test("eight reports: the list of them is whole and can be read, in our letters and in wider ones", async ({ page }) => {
        await page.goto("/reports");
        const list = page.locator(".nx-list");
        await expect(list.getByRole("link", { name: "Purchase review" })).toBeVisible();
        const names = REPORTS.map(([, title]) => title).filter((title) => !["QC hold impact", "Verify supply"].includes(title));
        for (const title of [...names, "QC hold impact", "Verify supply"]) await expect(list.getByRole("link", { name: title, exact: true })).toHaveCount(1);
        await expect.poll(() => cut(page)).toEqual([]);
        // Nothing of it is out of sight, also the views and the day at its end.
        expect(await page.locator(".hd-scroll").evaluateAll((all) => all.map((e) => e.scrollWidth - e.clientWidth))).toEqual(name === "390" ? [] : [0]);
        await inside(page);
        await readable(page);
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
        await expect(open.getByRole("button", { name: /^Open with it/ })).toHaveText("Open with it");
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
    await page.goto("/reports/late?origin=Local&by=category");
    await choose(page.getByRole("combobox", { name: "Report", exact: true }), "MO readiness");
    await drawn(page, "MO readiness");
    go();
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/reports/readiness");
  });
  test("every column of a report stands in sight beside the narrow menu, also beside a scroll bar of Windows", async ({ page }) => {
    await page.setViewportSize({ width: 1440 - BAR, height: 900 });
    for (const [id, title] of REPORTS.filter(([id]) => id !== WIDE)) {
      await page.goto(`/reports/${id}`);
      await drawn(page, title);
      expect(await page.locator(".hd-scroll").evaluate((e) => e.scrollWidth - e.clientWidth), title).toBeLessThanOrEqual(0);
    }
    // The names of the groups stand in the first column, on two lines at most.
    await page.goto("/reports/readiness");
    await drawn(page, "MO readiness");
    const name = page.getByRole("table", { name: "MO readiness" }).getByText("Uncovered Shortage", { exact: true }).first();
    expect((await name.boundingBox())!.height).toBeLessThan(45);
    await openMenu(page);
    await inside(page);
  });
  test("the views of the table itself are gone, and Columns stays", async ({ page }) => {
    for (const [at, table] of [["/materials?view=all", "Material Explorer: All"], ["/plan", "Material Plan"], ["/orders?view=all", "MO Readiness: All"], ["/shortages", "Shortage Analysis"], ["/reports/buy", "Purchase review"]] as const) {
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
  await page.getByRole("link", { name: "Overdue incoming" }).click();
  await drawn(page, "Overdue incoming");
  await page.getByRole("button", { name: /^Filters/ }).click();
  await choose(page.getByRole("combobox", { name: "Local or import" }), "Local");
  await page.keyboard.press("Escape");
  await choose(page.getByRole("combobox", { name: "Rows under headings" }), "Not grouped");
  await expect(page.locator(".hd-group")).toHaveCount(0); // a view holds what is seen
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("checkbox", { name: "Description" }).uncheck();
  await page.keyboard.press("Escape");
  await keep(page, "For the Sunday call");
  const seen = await page.getByRole("table").innerText();
  const tab = (name: RegExp) => page.getByRole("tab", { name });
  await expect(tab(/^For the Sunday call$/)).toHaveAttribute("aria-selected", "true");
  await tab(/^All rows/).click();
  await expect(page).toHaveURL(/\/reports\/late$/);
  await expect(tab(/^All rows/)).toHaveAttribute("aria-selected", "true"); // the address changes a moment before the page is drawn
  const described = page.getByRole("columnheader", { name: /Description/ });
  await expect(described).toHaveCount(0); // it was hidden before the view was kept, so that is the person's own set-up
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("checkbox", { name: "Description" }).check();
  await page.keyboard.press("Escape");
  await expect(described).toBeVisible();
  // Next week it is three presses: Reports, the view in the list, Export.
  await page.getByRole("navigation").getByRole("link", { name: "Reports" }).click();
  await page.getByRole("link", { name: "For the Sunday call" }).click();
  await drawn(page, "Overdue incoming");
  await expect(described).toHaveCount(0); // and with its columns its rows
  const sent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  const file = await sent;
  expect(await page.getByRole("table").innerText()).toBe(seen);
  const said = JSON.parse(await (await import("node:fs/promises")).readFile(await file.path(), "utf8"));
  expect(said).toMatchObject({ group: null, shown: "Local or import: Local" });
  expect(said.columns).not.toContain("name");
  expect(said.rows).toHaveLength(await page.getByRole("table").locator("tbody tr").count());
  await tab(/^All rows/).click();
  await expect(described).toBeVisible();
});

test("by keyboard: from the list into a report, to the next one, to a ready-made view, and Back", async ({ page }) => {
  await page.goto("/reports");
  const first = page.getByRole("link", { name: "Projection" });
  await first.focus();
  await page.keyboard.press("Enter");
  await drawn(page, "Projection");
  const which = page.getByRole("combobox", { name: "Report", exact: true });
  await which.focus();
  await page.keyboard.press("ArrowDown"); // opens it on the report that is shown
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await drawn(page, "Procurement meeting");
  await expect(which).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await drawn(page, "QC hold impact");
  await expect(page.getByRole("tab", { name: /^QC hold impact/ })).toBeFocused();
  await page.goBack();
  await drawn(page, "Procurement meeting");
  await page.goBack();
  await page.goBack();
  await expect(first).toBeFocused();
});

test("Requirements in parts: the next one, a row opened on its deliveries, and Back finds the same part (T111)", async ({ page }) => {
  await page.goto("/reports/requirements?made=parts");
  await drawn(page, "Requirements");
  await expect(page.getByText(/^1 to 10 of \d+ requirements$/)).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText(/^11 to 20 of \d+ requirements$/)).toBeVisible();
  await page.getByRole("table").locator("tbody button[aria-expanded=false]").first().click();
  await expect(page.locator(".nx-from")).toBeVisible();
  await inside(page);
  await page.getByRole("table").locator("tbody .hd-open").first().click();
  await expect(page).toHaveURL(/\/orders\?/);
  await page.goBack();
  await expect(page.getByText(/^11 to 20 of \d+ requirements$/)).toBeVisible();
});

test("QC hold impact on another month end, kept, and the same after a reload and in the file", async ({ page }) => {
  await page.goto("/reports/meeting");
  await drawn(page, "Procurement meeting");
  await page.getByRole("tab", { name: /^QC hold impact/ }).click();
  await drawn(page, "QC hold impact");
  await expect(page.getByRole("combobox", { name: "Report", exact: true })).toHaveAttribute("value", "meeting");
  await choose(page.getByRole("combobox", { name: "Month end" }), "End of Jan 2027");
  await expect(page).toHaveURL(/\/reports\/hold\?end=2027-01$/);
  await expect(page.getByRole("table").locator("tbody tr").first()).toContainText("Jan 2027");
  await keep(page, "For the QC call");
  await page.reload();
  await drawn(page, "QC hold impact");
  await expect(page.getByRole("combobox", { name: "Month end" })).toHaveAttribute("value", "2027-01");
  await expect(page.getByRole("tab", { name: /^QC hold impact/ })).toHaveCount(1);
  const sent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  const file = await sent;
  expect(JSON.parse(await (await import("node:fs/promises")).readFile(await file.path(), "utf8"))).toMatchObject({ end: "2027-01", shown: "Month end: Jan 2027" });
});

test("the page opens with the view that was chosen for it, and never over a link or Back", async ({ page }) => {
  await page.goto("/shortages?action=late");
  await drawn(page, "Shortage Analysis");
  await keep(page, "Late");
  const open = await box(page);
  await open.getByRole("button", { name: /^Open with it: “Late”/ }).click();
  await expect(open.getByText("The page opens with it, in use")).toBeVisible();
  await page.keyboard.press("Escape");
  const menu = page.getByRole("navigation");
  await menu.getByRole("link", { name: "Data" }).click();
  await menu.getByRole("link", { name: "Shortages" }).click();
  await drawn(page, "Shortage Analysis");
  await expect(page).toHaveURL(/\/shortages\?action=late$/);
  await expect(views(page)).toHaveText("Late");
  await choose(page.getByRole("combobox", { name: "Action" }), "All actions");
  await expect(page).toHaveURL(/\/shortages$/);
  await menu.getByRole("link", { name: "Data" }).click();
  await page.goBack();
  await drawn(page, "Shortage Analysis");
  await expect(page).toHaveURL(/\/shortages$/);
});

test("a list of many views: the one in use stands in sight, and the shade says that there is more", async ({ page }) => {
  await page.goto("/orders");
  await drawn(page, "MO Readiness: All");
  const open = await box(page);
  for (let i = 1; i <= 30; i++) {
    await open.getByLabel("Name of a new view").fill(`Week ${i}`);
    await page.keyboard.press("Enter");
    await expect(open.getByRole("listitem")).toHaveCount(i);
  }
  const names = () => open.locator("li strong").allInnerTexts();
  expect(await names()).toEqual(Array.from({ length: 30 }, (_, i) => `Week ${i + 1}`));
  await expect(open.getByText("30 views, by name")).toBeVisible();
  await open.getByRole("button", { name: /^Week 20/ }).click();
  await expect(views(page)).toHaveText("Week 20");
  await views(page).click();
  const list = open.locator("ul");
  const seen = (name: string) => list.evaluate((ul, name) => {
    const [all, one] = [ul, [...ul.querySelectorAll("strong")].find((s) => s.textContent === name)!].map((e) => e.getBoundingClientRect()) as [DOMRect, DOMRect];
    return one.top >= all.top && one.bottom <= all.bottom;
  }, name);
  expect([await seen("Week 20"), await seen("Week 1"), await seen("Week 30")]).toEqual([true, false, false]);
  // What is moved by hand stays there when one is deleted, and the focus is with the next one.
  await open.getByRole("button", { name: "Delete “Week 29”" }).click();
  await open.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(open.getByRole("button", { name: /^Week 30/ })).toBeFocused();
  expect(await seen("Week 30")).toBe(true);
  await page.keyboard.press("Escape");
  await expect(open).toHaveCount(0);
});

test("a reload and Back find the view with its name, its sort and what was changed", async ({ page }) => {
  await page.goto("/orders?months=3");
  await drawn(page, "MO Readiness: All");
  const quantity = page.getByRole("columnheader", { name: /Quantity/ });
  await quantity.getByRole("button", { name: "Quantity", exact: true }).click();
  await keep(page, "Call");
  await choose(page.getByRole("combobox", { name: "Period" }), "9");
  // The made-up server forgets with a reload what was kept: its name after one is tried in kept.test.tsx.
  const again = async () => {
    await drawn(page, "MO Readiness: All");
    await expect(page).toHaveURL(/months=9$/);
    await expect(quantity).toHaveAttribute("aria-sort", "ascending");
  };
  // The page is drawn a moment after its address changes.
  const there = () => page.evaluate(() => (history.state as { viewed?: { base?: { state: { at: object } } } }).viewed?.base?.state.at);
  await expect.poll(there).toEqual({ months: "3" });
  await page.reload();
  await again();
  expect(await there()).toEqual({ months: "3" });
  await page.getByRole("navigation").getByRole("link", { name: "Shortages" }).click();
  await drawn(page, "Shortage Analysis");
  await page.goBack();
  await again();
});

test("a column that was hidden and a sort beside a kept view are there after a reload, and after one on another page and Back", async ({ page }) => {
  await page.goto("/orders");
  await drawn(page, "MO Readiness: All");
  await keep(page, "Call");
  const product = page.getByRole("columnheader", { name: /^Product/ });
  const late = page.getByRole("columnheader", { name: /^Days late/ });
  const stands = async () => {
    await drawn(page, "MO Readiness: All");
    await expect(product).toHaveCount(0);
    await expect(late).toHaveAttribute("aria-sort", "ascending");
  };
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("checkbox", { name: "Product" }).click();
  await expect(product).toHaveCount(0);
  await page.keyboard.press("Escape");
  // As fast as somebody presses: right after the change before, and away right after this one.
  await late.getByRole("button", { name: "Days late", exact: true }).click();
  await page.getByRole("navigation").getByRole("link", { name: "Data" }).click();
  await expect(page).toHaveURL(/\/data$/);
  await page.reload();
  await expect(page.getByRole("button", { name: "Check the files" })).toBeVisible();
  await page.goBack();
  await stands();
  await page.reload();
  await stands();
});
test("a width that is pulled is written into the step a few times, and not at every move", async ({ page }) => {
  await page.goto("/orders");
  await drawn(page, "MO Readiness: All");
  await keep(page, "Call");
  await page.evaluate(() => {
    const [own, at] = [history.replaceState.bind(history), window as unknown as { said: number }];
    at.said = 0;
    history.replaceState = (...of) => { at.said++; own(...of); };
  });
  const grip = (await page.getByRole("columnheader", { name: /^Product/ }).locator(".hd-grip").boundingBox())!;
  const [x, y] = [grip.x + grip.width / 2, grip.y + grip.height / 2];
  const began = Date.now();
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 60; i++) await page.mouse.move(x + i, y);
  await page.mouse.up();
  const wide = () => page.evaluate(() => (history.state as { viewed?: { now?: { table: { widths: Record<string, number> } } } }).viewed?.now?.table.widths.product ?? 0);
  await expect.poll(wide).toBeGreaterThan(220);
  // Two in a second, and one for each press: as many as Safari takes, however long it is pulled.
  expect(await page.evaluate(() => (window as unknown as { said: number }).said)).toBeLessThanOrEqual((Date.now() - began) / 500 + 3);
});

test("by keyboard: a view is kept, chosen and left", async ({ page }) => {
  await page.goto("/reports/buy");
  await drawn(page, "Purchase review");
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
  await drawn(page, "Purchase review");
  await expect(first).toBeFocused();
});

test.describe("on a phone", () => {
  test.use(PHONE);
  test("the views stand beside the list, and a finger finds each button", async ({ page }) => {
    for (const at of ["/orders", "/reports/late", "/materials", "/procurement"]) {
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
