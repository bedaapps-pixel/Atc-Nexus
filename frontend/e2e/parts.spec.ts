/** The frame and the shared parts of the new pages, in a browser: with every page switched on, and with none. */
import { expect, type Locator, type Page } from "@playwright/test";
import { inside, readable, SCREENS, test } from "./made";

const list = (page: Page) => page.locator(".nx-list .hd-scroll");
const rows = (page: Page) => page.getByRole("table").getByRole("row");
/** What a thumb has to meet: 44 by 44, except a word in a sentence. */
const small = (page: Page) =>
  page.locator("button, select, input, a.hd-btn, [role=tab]").evaluateAll((all) =>
    all.flatMap((e) => {
      const of = e.matches("input") ? (e.closest(".hd-search") ?? e) : e;
      const { width, height } = of.getBoundingClientRect();
      return width && (width < 43.9 || height < 43.9) ? [`${e.getAttribute("aria-label") ?? e.textContent}: ${Math.round(width)} by ${Math.round(height)}`] : [];
    }),
  );
/** The ring of what has the focus, and whether a box around it cuts the ring. */
const ring = (of: Locator) =>
  of.evaluate((e) => {
    const css = getComputedStyle(e);
    const thick = css.outlineStyle === "none" ? 0 : parseFloat(css.outlineWidth);
    const wide = Math.max(0, thick + parseFloat(css.outlineOffset)); // some stand inside
    const at = e.getBoundingClientRect();
    const cut: string[] = [];
    for (let box = e.parentElement; box && box !== document.body; box = box.parentElement) {
      if (getComputedStyle(box).overflow === "visible") continue;
      const room = box.getBoundingClientRect();
      if (at.left - wide < room.left - 0.5 || at.right + wide > room.right + 0.5 || at.top - wide < room.top - 0.5 || at.bottom + wide > room.bottom + 0.5) cut.push(box.className || box.tagName);
      if (/auto|scroll/.test(getComputedStyle(box).overflowY)) break;
    }
    return { seen: thick > 1, cut };
  });

for (const { name, of } of SCREENS) {
  test.describe(name, () => {
    test.use(of);

    test("nothing new is seen while it is off", async ({ page, off }) => {
      for (const at of ["/", "/materials", "/data", "/overview", "/today", "/plan", "/orders?view=all", "/shortages", "/procurement", "/buying", "/reports"]) {
        await page.goto(off + at);
        await expect(page.getByRole(at === "/data" ? "main" : "table").first()).toBeVisible();
        await expect(page).toHaveURL(at === "/data" ? /\/data$/ : /\/materials$/);
        if (name === "390") await page.getByRole("button", { name: /menu/i }).first().click();
        await expect(page.getByRole("navigation").getByRole("link").first()).toBeVisible();
        expect(await page.getByRole("navigation").getByRole("link").allInnerTexts()).toEqual([name === "390" ? "Material Explorer" : "Explorer", "Data"]);
        expect(await page.locator("a[href^='/overview'], a[href^='/plan'], a[href^='/orders'], a[href^='/shortages'], a[href^='/procurement'], a[href^='/reports']").count()).toBe(0);
      }
    });

    for (const theme of ["light", "dark"] as const)
      test(`every shared part is whole and can be read, ${theme}`, async ({ page }) => {
        await page.goto(`/parts?theme=${theme}`);
        await expect(page.getByRole("heading", { name: "Shared parts" })).toBeVisible();
        await expect(page.locator(".hd-root").first()).toHaveAttribute("data-theme", theme);
        await readable(page);
        await inside(page);
        if (name === "390") expect(await small(page)).toEqual([]);
        for (const at of ["/orders?view=all&open=P/MO/26013", "/procurement", "/overview", "/plan", "/shortages", "/reports", "/orders?made=never"]) {
          await page.emulateMedia({ colorScheme: theme });
          await page.goto(at);
          await expect(page.locator(".nx-list tbody tr, .hd-panel h2, .nx-scroll h3, .nx-scroll [role=status]").first()).toBeAttached();
          await readable(page);
          await inside(page);
        }
      });

    test("every page names its plan in one line, in two beside the seven views of MO Readiness, whole and over nothing", async ({ page }) => {
      const pages = ["/overview", "/materials", "/plan", "/orders", "/shortages", "/procurement", "/reports", "/data", "/settings"];
      for (const made of ["", "old"])
        for (const at of pages) {
          await page.goto(`${at}${made && `?made=${made}`}`);
          const line = page.locator(".nx-plan");
          await expect(line).toHaveText(made ? /^Files of 20 Dec 2026 · plan 7 · 9 days old( Upload)?$/ : "Files of 20 Dec 2026 · plan 7");
          await page.evaluate(() => document.fonts.ready);
          const seen = await line.evaluate((e) => {
            const [one, box] = [document.createRange(), e.getBoundingClientRect()];
            one.selectNodeContents(e);
            const over = [...document.querySelectorAll("[role=tab], .nx-excel")].filter((o) => { const [r, room] = [o.getBoundingClientRect(), (o.closest(".hd-tabs") ?? o).getBoundingClientRect()]; return r.left < box.right && Math.min(r.right, room.right) > box.left && r.top < box.bottom && r.bottom > box.top; });
            return { whole: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight, lines: new Set([...one.getClientRects()].map((r) => Math.round(r.bottom / 8))).size, over: over.map((o) => o.textContent) };
          });
          expect({ at, ...seen }).toEqual({ at, whole: true, lines: at === "/orders" && name !== "390" ? Math.min(seen.lines, 2) : 1, over: [] });
          await inside(page);
        }
      // The menu has every page in the order of page 18, whole.
      if (name === "390") await page.getByRole("button", { name: /menu/i }).first().click();
      const links = page.getByRole("navigation").getByRole("link");
      await expect(links.first()).toBeVisible();
      const whole = ["Overview", "Material Explorer", "Material Plan", "MO Readiness", "Shortage Analysis", "Procurement", "Reports", "Tasks\n4", "Following", "Data", "Settings"]; // four are open and mine
      // At a desk it says it in one word, and the whole name is its title.
      expect(await links.evaluateAll((all) => all.map((e) => (e as HTMLElement).title || (e as HTMLElement).innerText))).toEqual(whole);
      expect(await links.allInnerTexts()).toEqual(name === "390" ? whole : ["Overview", "Explorer", "Plan", "Readiness", "Shortages", "Procurement", "Reports", "Tasks\n4", "Following", "Data", "Settings"]);
      // Every entry is as high as the next, so no word runs into the sign under it.
      expect(new Set(await links.evaluateAll((all) => all.map((e) => e.getBoundingClientRect().height))).size).toBe(1);
      expect(await links.evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))).toEqual([]);
    });

    test("a late number moves nothing", async ({ page }) => {
      await page.goto("/orders?made=slow");
      const places = () =>
        page.locator("[role=tab], .hd-pagebar, .hd-pagebar button, .nx-excel, .nx-plan, .nx-list").evaluateAll((all) =>
          all.map((e) => { const r = e.getBoundingClientRect(); return `${e.className || e.tagName} ${Math.round(r.left)} ${Math.round(r.top)} ${Math.round(r.width)}`; }),
        );
      await expect(page.getByRole("tab", { name: "Ready Now" })).toBeVisible({ timeout: 20_000 });
      await page.evaluate(() => document.fonts.ready);
      expect(await page.getByRole("tab").allInnerTexts()).toEqual(["All", "Data Issue", "Uncovered Shortage", "Late Material", "Covered by Incoming", "Ready Now", "No material lines"]);
      const before = await places();
      await expect(page.getByRole("tab", { name: /^All\s*240$/ })).toBeVisible({ timeout: 20_000 });
      await expect(rows(page).nth(3)).toBeVisible();
      expect(await places()).toEqual(before);
    });

    test("Back finds the same rows at the same place", async ({ page }) => {
      await page.goto("/orders?view=all");
      await expect(rows(page).nth(3)).toBeVisible();
      const first = () =>
        list(page).evaluate((box) => {
          const { top } = box.getBoundingClientRect();
          const head = box.querySelector("thead")!.getBoundingClientRect().height;
          const row = [...box.querySelectorAll("tbody tr")].find((r) => r.querySelector("th") && r.getBoundingClientRect().bottom > top + head + 1)!;
          return [row.querySelector("th")!.textContent, Math.round(row.getBoundingClientRect().top - top)];
        });
      await list(page).evaluate((box) => box.scrollTo(0, 4321));
      await page.waitForTimeout(300);
      const before = await first();
      const at = await list(page).evaluate((box) => box.scrollTop);
      expect(at).toBeGreaterThan(4000);

      if (name === "390") await page.getByRole("button", { name: /menu/i }).first().click();
      await page.getByRole("navigation").getByRole("link", { name: "Procurement" }).click();
      await expect(page.getByRole("table", { name: /Procurement: By Supplier/ })).toBeVisible();
      await page.goBack();
      await expect(page.getByRole("table", { name: /MO Readiness/ })).toBeVisible();
      await expect.poll(() => list(page).evaluate((box) => box.scrollTop)).toBe(at);
      await expect.poll(first).toEqual(before);

      // And from a panel, which takes the place of the list on a phone.
      const [ref, x, y] = await list(page).evaluate((box) => {
        const middle = box.getBoundingClientRect().top + box.clientHeight / 2;
        const row = [...box.querySelectorAll("tbody th button")].find((b) => b.getBoundingClientRect().top > middle)!;
        const { left, top } = row.getBoundingClientRect();
        return [/P\/\w+\/\d+/.exec(row.textContent!)![0], left + 10, top + 8] as const;
      });
      await page.mouse.click(x, y);
      await expect(page.getByRole("complementary").getByText(ref)).toBeVisible();
      await page.goBack();
      await expect(page.getByRole("complementary")).toHaveCount(0);
      await expect.poll(() => list(page).evaluate((box) => box.scrollTop)).toBe(at);

      // Every row can be reached, though the rows are higher than the table takes them for before it draws them.
      await expect(async () => {
        await list(page).evaluate((box) => box.scrollTo(0, box.scrollHeight));
        await expect(page.getByRole("row", { name: /P\/MO\/26099/ })).toBeVisible({ timeout: 300 });
      }).toPass({ timeout: 5000 });
    });
  });
}

test.describe("by keyboard alone", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("each shared part is reached, has its ring and its name", async ({ page }) => {
    await page.goto("/parts?theme=light");
    await expect(page.getByRole("heading", { name: "Shared parts" })).toBeVisible();
    const met: string[] = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const now = page.locator(":focus");
      if (!(await now.count())) break;
      const said = await now.evaluate((e) => e.getAttribute("aria-label") ?? (e as HTMLInputElement).labels?.[0]?.textContent ?? e.textContent ?? "");
      expect(said.trim(), `the name of ${await now.evaluate((e) => e.outerHTML.slice(0, 200))}`).not.toBe("");
      // The box of a search has the ring around both, the letters and the glass.
      const holds = await now.evaluate((e) => !!e.closest(".hd-search"));
      if (!holds) expect({ said, ...(await ring(now)) }).toEqual({ said, seen: true, cut: [] });
      met.push(said);
    }
    for (const part of ["Period", "Export", "Buy 4 materials: P/MO/26001", "Copy P/MO/26001", "12 orders", "Copy the message", "Upload the Odoo files"]) expect(met).toContain(part);
  });

  test("filters, opens a panel, copies its code and closes it, and the list stays", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/orders?view=short");
    await expect(rows(page).nth(3)).toBeVisible();
    await page.getByRole("searchbox", { name: "Search the orders" }).or(page.getByLabel("Search the orders")).first().focus();
    await page.keyboard.type("transformer");
    await expect(page).toHaveURL(/q=transformer/);
    await page.waitForTimeout(300);
    // To the button of a row far down.
    const button = page.locator(".nx-list tbody th button").nth(18);
    await button.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(button).toBeFocused();
    expect(await ring(button)).toEqual({ seen: true, cut: [] });
    const ref = /P\/\w+\/\d+/.exec((await button.textContent())!)![0];
    const at = await list(page).evaluate((box) => box.scrollTop);
    expect(at).toBeGreaterThan(0);
    await page.keyboard.press("Enter");
    const panel = page.getByRole("complementary");
    await expect(panel.getByText(ref)).toBeVisible();
    const copy = panel.getByRole("button", { name: `Copy ${ref}` });
    for (let i = 0; i < 6 && !(await copy.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(copy).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByText(`${ref} is copied.`)).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(ref);
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape"); // the hint of the button
    if (await panel.count()) await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    expect(await list(page).evaluate((box) => box.scrollTop)).toBe(at);
    await expect(page.getByRole("tab", { selected: true })).toHaveText(/Uncovered Shortage/);
  });
});

test("the button of a row is as large as the others", async ({ page }) => {
  await page.goto("/parts");
  const high = (name: string) => page.getByRole("button", { name }).evaluate((e) => e.getBoundingClientRect().height);
  expect(await high("Buy 4 materials: P/MO/26001")).toBe(await high("Export"));
});

test.describe("without a connection", () => {
  test.use({ played: /error occurred in/ });
  test("a page that did not arrive says so, and the menu stays", async ({ page }) => {
    await page.route(/OrdersView/, (r) => r.abort());
    await page.goto("/materials");
    await page.getByRole("navigation").getByRole("link", { name: "Readiness" }).click();
    await expect(page.getByText("This page did not open")).toBeVisible();
    await expect(page.getByText(/The plan and every file that was sent are safe\. Files that were chosen on Data and not sent yet/)).toBeVisible();
    await page.getByRole("navigation").getByRole("link", { name: "Data" }).click();
    await expect(page).toHaveURL(/\/data$/);
    await expect(page.getByText("This page did not open")).toHaveCount(0);
  });
});

test("a text the browser does not copy is marked", async ({ page }) => {
  await page.goto("/parts?made=nocopy");
  await page.getByRole("button", { name: "Copy the message" }).click();
  await expect(page.getByText(/The text is marked/)).toBeVisible();
  expect(await page.evaluate(() => String(getSelection()))).toContain("Dear Hexley Gauges,");
});
