/**
 * Procurement (T062, T063) in a browser, switched on and with the made-up answers of src/made. It serves them itself, as
 * parts.spec.ts does, and needs no Nexus.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Page } from "@playwright/test";
import { join } from "node:path";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer;
let at = "";
base.beforeAll(async () => {
  process.env.VITE_ON = "procurement";
  const root = join(import.meta.dirname, "..");
  server = await createServer({ root, configFile: join(root, "vite.config.ts"), mode: "made", logLevel: "error", server: { port: 0, host: "127.0.0.1", hmr: false, watch: null } });
  at = (await server.listen()).resolvedUrls!.local[0]!.replace(/\/$/, "");
});
base.afterAll(async () => {
  delete process.env.VITE_ON;
  await server.close();
});

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const SCREENS = [
  { name: "1440", of: { viewport: { width: 1440, height: 900 } } },
  { name: "1280", of: { viewport: { width: 1280, height: 800 } } },
  { name: "390", of: PHONE },
];
/** Whatever breaks on the way is a fault, also when the page goes on. The menu stands open, as it does for whoever comes first. */
const test = base.extend({
  page: async ({ page }, go) => {
    const faults: string[] = [];
    page.on("pageerror", (e) => faults.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to (load|fetch)/.test(m.text())) faults.push(m.text()); });
    await page.addInitScript(() => localStorage.setItem("hadi.menu.narrow", "false"));
    await go(page);
    expect(faults).toEqual([]);
  },
});

const box = (page: Page) => page.locator(".nx-list .hd-scroll");
const rows = (page: Page) => page.locator(".nx-groups tbody tr:not(.nx-group)");
const panel = (page: Page) => page.getByRole("complementary");
const open = async (page: Page, path: string) => {
  await page.goto(at + path);
  await expect(page.locator(".nx-groups tbody th").or(panel(page)).first()).toBeAttached({ timeout: 20_000 });
  if (path.includes("open=")) await expect(panel(page).getByRole("heading").first()).toBeVisible();
  await expect(page.locator(".hd-loading")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
};
const readable = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
};
/** The page does not move sideways. */
const inside = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
/** Figures, days and the words over them that their cell cuts. A name that is too long ends in “…” and is whole in its title. A row out of sight keeps the height it had, so all are drawn for this. */
const cut = async (page: Page) => {
  await page.addStyleTag({ content: ".nx-groups tbody tr { content-visibility: visible !important; }" });
  return page.evaluate(() => {
    const out: string[] = [];
    for (const cell of document.querySelectorAll<HTMLElement>(".nx-groups :is(th, td), .hd-panel :is(td, dd)")) {
      const room = cell.getBoundingClientRect();
      const texts = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let t = texts.nextNode(); t; t = texts.nextNode()) {
        if (!t.nodeValue!.trim() || t.parentElement!.closest(".nx-one")) continue;
        const line = document.createRange();
        line.selectNodeContents(t);
        const r = line.getBoundingClientRect();
        if (r.width && (r.left < room.left - 0.5 || r.right > room.right + 0.5 || r.top < room.top - 0.5 || r.bottom > room.bottom + 0.5)) out.push(t.nodeValue!);
      }
    }
    return out;
  });
};
const COLUMNS = ["What to doMaterial", "PO", "Open", "Action qty", "Needed by", "Scheduled", "Usable from", "Target day", "Days", "Orders"];

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);

    for (const theme of ["light", "dark"] as const)
      test(`both views and every panel can be read and are whole, ${theme}`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.emulateMedia({ colorScheme: theme });
        const panels = ["supplier:Hexley+Gauges", "supplier:Meridian+Electrical+Components+and+Industrial+Insulation+Trading+Company+Limited", "po:P03131", "unassigned", "PB-0030|KG&part=hold", "CR-0015|KG", "PW-0001|PC"];
        for (const path of ["/procurement", "/procurement?view=material", "/procurement?action=hold", "/procurement?q=nowhere", ...panels.map((p) => `/procurement?view=material&open=${p}`)]) {
          if (path.includes("nowhere")) {
            await page.goto(at + path);
            await expect(page.getByText("No action fits")).toBeVisible();
          } else await open(page, path);
          await readable(page);
          await inside(page);
          expect({ path, cut: await cut(page) }).toEqual({ path, cut: [] });
        }
      });

    test("every state says what it is", async ({ page }) => {
      for (const [made, words] of [["never", /cannot be worked out/], ["pending", /works out what each order waits for/], ["failed", /could not be read/], ["noplan", /./]] as const) {
        await page.goto(`${at}/procurement?made=${made}`);
        await expect(page.getByRole("main").getByText(words).first()).toBeVisible();
        await inside(page);
        await readable(page);
      }
    });

    test("every row can be reached", async ({ page }) => {
      await open(page, "/procurement");
      await expect(rows(page)).toHaveCount(53);
      await expect(async () => {
        await box(page).evaluate((e) => e.scrollTo(0, e.scrollHeight));
        await expect(rows(page).last()).toBeInViewport({ timeout: 300 });
      }).toPass({ timeout: 5000 });
    });
  });

for (const [width, height] of [[1440, 900], [1280, 800]] as const)
  test(`at ${width} with the menu open every column is in sight`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, "/procurement");
    await expect(page.getByRole("navigation").getByRole("link", { name: "Procurement" })).toBeVisible();
    const seen = await box(page).evaluate((e) => {
      const { left, right } = e.getBoundingClientRect();
      return [...e.querySelectorAll("thead th")].filter((h) => { const r = h.getBoundingClientRect(); return r.left >= left - 1 && r.right <= right + 1; }).map((h) => h.textContent);
    });
    expect(seen).toEqual(COLUMNS);
    expect(await box(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  });

test.describe("call a supplier", () => {
  test.use({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });

  test("by hand: the message is copied, the day stands on that heading alone, and Back closes", async ({ page }) => {
    await open(page, "/procurement");
    await page.getByRole("radio", { name: "Late delivery 17" }).click();
    await expect(rows(page)).toHaveCount(17);
    await page.getByRole("button", { name: "Message to Dune Wire Works" }).click();
    await expect(panel(page).getByRole("heading", { name: "Overdue Incoming — Delivery Date Unconfirmed (3)" })).toBeVisible();
    await panel(page).getByRole("button", { name: "Copy the message" }).click();
    await expect(page.getByText("The message is copied.")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^Dear Dune Wire Works,[^]*P03032: CW-0250/);
    await expect(page.locator(".nx-group", { hasText: "Copied 22 Dec" })).toHaveCount(2); // Norrvik Steel had it before
    await expect(page.locator(".nx-group", { hasText: "Dune Wire Works" })).toContainText("Copied 22 Dec");
    await page.goBack();
    await expect(panel(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\?action=late$/);
  });

  test("a copy button in a row opens nothing", async ({ page }) => {
    await open(page, "/procurement");
    await rows(page).first().getByRole("button", { name: /^Copy P0/ }).click();
    await expect(page.getByText(/^P0\d+ is copied\.$/)).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
  });

  test("when the browser refuses, the text is marked, and the request opens to mark it", async ({ page }) => {
    await page.goto(`${at}/procurement?made=nocopy&open=supplier:Dune+Wire+Works`);
    await panel(page).getByRole("button", { name: "Copy the message" }).click();
    await expect(page.getByText(/The text is marked/)).toBeVisible();
    expect(await page.evaluate(() => String(getSelection()))).toContain("Dear Dune Wire Works,");
    await panel(page).getByRole("button", { name: /close/i }).click();
    await page.getByRole("button", { name: "Copy the request" }).click();
    await expect(panel(page).getByRole("heading", { name: "Request for 20 materials" })).toBeVisible();
  });

  test("by keyboard alone, and what was pressed keeps the focus", async ({ page }) => {
    await open(page, "/procurement");
    await page.getByLabel("Search the actions").focus();
    await page.keyboard.type("bushing");
    await expect(page).toHaveURL(/q=bushing/);
    await expect(page.getByRole("radio", { name: "All 7" })).toBeVisible();
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("radio", { checked: true })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: "Purchase required", checked: true })).toBeVisible();
    await expect(page).toHaveURL(/q=bushing&action=purchase/);
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("radio", { name: "All 7", checked: true })).toBeVisible();
    const button = page.getByRole("button", { name: "Message to Amberline Bushings" });
    for (let i = 0; i < 12 && !(await button.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(button).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(panel(page).getByRole("heading", { name: "Amberline Bushings" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\?q=bushing$/);
  });
});

test.describe("buy", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("one material with everything about it, and the place in the list is kept", async ({ page }) => {
    await open(page, "/procurement?view=material");
    await expect(rows(page)).toHaveCount(53);
    const board = page.locator(".nx-group").getByRole("button", { name: "PB-0030", exact: true });
    await board.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    // The headings take more lines beside a panel, so it is the row at the top that has to stay, not how far the list is moved.
    const first = () =>
      box(page).evaluate((e) => {
        const from = e.getBoundingClientRect().top + e.querySelector("thead")!.getBoundingClientRect().height;
        const row = [...e.querySelectorAll("tbody tr")].find((r) => r.getBoundingClientRect().bottom > from + 1)!;
        return row.textContent;
      });
    const before = await first();
    await board.click();
    await expect(panel(page).getByRole("heading", { name: "Purchase required" })).toBeVisible();
    for (const title of ["Deliveries to ask about (2)", "QC hold review"]) await expect(panel(page).getByRole("heading", { name: title })).toBeAttached();
    await panel(page).getByRole("button", { name: "Kestrel Insulation" }).first().click();
    await expect(panel(page).getByRole("heading", { name: "Kestrel Insulation" })).toBeVisible();
    await page.goBack();
    await expect(panel(page).getByRole("heading", { name: "Purchase required" })).toBeVisible();
    await page.goBack();
    await expect(panel(page)).toHaveCount(0);
    await expect.poll(first).toEqual(before);
  });
});

test.describe("on a phone", () => {
  test.use(PHONE);

  test("the filters stand in a sheet, and what a thumb has to meet is large enough", async ({ page }) => {
    await open(page, "/procurement");
    await page.getByRole("combobox", { name: "Action" }).selectOption({ label: "QC hold review (4)" });
    await expect(rows(page)).toHaveCount(4);
    await page.getByRole("button", { name: /^Filters/ }).click();
    for (const f of ["Supplier", "Purchase type", "Country", "Material", "Period"]) await expect(page.getByRole("combobox", { name: f }).or(page.getByLabel(f, { exact: true })).first()).toBeVisible();
    await readable(page);
    await inside(page);
    await page.keyboard.press("Escape");
    const small = await page.locator("button, select, input, a.hd-btn, [role=tab]").evaluateAll((all) =>
      all.flatMap((e) => {
        const { width, height } = (e.closest(".hd-search") ?? e).getBoundingClientRect();
        // A name that is a link in the text of a row is met by its line.
        return width && !e.matches(".hd-link") && (width < 43.9 || height < 43.9) ? [`${e.getAttribute("aria-label") ?? e.textContent}: ${Math.round(width)} by ${Math.round(height)}`] : [];
      }),
    );
    expect(small).toEqual([]);
  });
});
