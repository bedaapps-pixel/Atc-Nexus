/**
 * Material Explorer as page 17 has it (T072), in a browser: which columns stand still and which are in sight, that no
 * figure is cut, and that each one opens what makes it. It serves the page itself with the answers of src/made, and
 * needs no Nexus. nexus.spec.ts looks at the same page with files of the size of a plant.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Page } from "@playwright/test";
import { join } from "node:path";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer;
let at = "";
base.beforeAll(async () => {
  process.env.VITE_ON = "all";
  const root = join(import.meta.dirname, "..");
  server = await createServer({ root, configFile: join(root, "vite.config.ts"), mode: "made", logLevel: "error", server: { port: 0, host: "127.0.0.1", hmr: false, watch: null } });
  at = (await server.listen()).resolvedUrls!.local[0]!.replace(/\/$/, "");
});
base.afterAll(async () => {
  delete process.env.VITE_ON;
  await server.close();
});
/** Whatever breaks on the way is a fault, also when the page goes on. */
const test = base.extend({
  page: async ({ page }, go) => {
    const faults: string[] = [];
    page.on("pageerror", (e) => faults.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to (load|fetch)/.test(m.text())) faults.push(m.text()); });
    await go(page);
    expect(faults).toEqual([]);
  },
});

/** Every quantity of the list as wide as it can be: seven figures, below zero where that can be. */
const largest = (page: Page) =>
  page.addInitScript(() => {
    let made = window.fetch;
    const wide = async (url: RequestInfo | URL, init?: RequestInit) => {
      const answer = await made(url, init);
      if (!/^\/api\/materials\?/.test(String(url))) return answer;
      const said = (await answer.json()) as { rows: Record<string, unknown>[] };
      for (const r of said.rows) {
        Object.assign(r, { onHand: 9_999_999, held: 9_999_999, opening: 9_999_999, older: 9_999_999 });
        for (const of of ["demand", "incoming"]) r[of] = (r[of] as unknown[]).map(() => 9_999_999);
        r.balances = (r.balances as unknown[]).map(() => -9_999_999);
      }
      return new Response(JSON.stringify(said), { status: answer.status });
    };
    Object.defineProperty(window, "fetch", { get: () => wide, set: (f: typeof fetch) => (made = f) });
  });
/** On Windows a scroll bar takes 17 of the width; here it is drawn over the list. */
const BAR = 17;
/** Another letter than ours is as wide as this one at most, and stands there when ours does not come. */
const wider = (page: Page) => page.addStyleTag({ content: ".hd-root { --hd-font-latin: system-ui }" });

/** What is cut, half under a column that stays, or half out of sight. Empty when all is well. */
const cut = (page: Page) =>
  page.locator(".nx-list").evaluate((list) => {
    const box = list.querySelector(".hd-scroll")!;
    const covered = parseFloat(getComputedStyle(list, "::after").inlineSize) || 0;
    const seen = box.getBoundingClientRect();
    const right = seen.left + box.clientLeft + box.clientWidth - covered;
    const out: string[] = [];
    for (const cell of box.querySelectorAll<HTMLElement>("tr:not([aria-hidden]) > *")) {
      const at = cell.getBoundingClientRect();
      const css = getComputedStyle(cell);
      const texts = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let t = texts.nextNode(); t; t = texts.nextNode()) {
        if (t.parentElement!.closest(".hd-sr, .nx-name")) continue; // a description is cut on purpose
        const line = document.createRange();
        line.selectNodeContents(t);
        const { left, right: end, width } = line.getBoundingClientRect();
        if (width && (left < at.left + parseFloat(css.paddingLeft) - 0.05 || end > at.right - parseFloat(css.paddingRight) + 0.05)) out.push(`“${t.nodeValue}” is cut by its cell`);
      }
      if (cell.hasAttribute("data-pin")) continue;
      const still = Math.max(...[...cell.parentElement!.querySelectorAll<HTMLElement>("[data-pin]")].map((p) => (list.hasAttribute("data-one") && p.matches("[data-pin] ~ [data-pin]") ? 0 : p.getBoundingClientRect().right)));
      if (at.left < still - 1 && at.right > still + 1) out.push(`“${cell.textContent}” is half under a column that stays`);
      if (at.left < right - 1 && at.right > right + 1) out.push(`“${cell.textContent}” is half out of sight`);
    }
    return [...new Set(out)];
  });
const readable = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
};
const heads = (page: Page) => page.getByRole("columnheader");
const openMenu = async (page: Page) => {
  await page.getByRole("button", { name: "Make the menu wide" }).click();
  await expect.poll(() => page.getByRole("navigation").first().evaluate((n) => n.getBoundingClientRect().width)).toBeGreaterThan(150);
};

for (const letters of ["ours", "the system's"] as const)
  test(`two columns stand still and three whole months are in sight on 1440 beside the open menu, in letters of ${letters}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440 - BAR, height: 900 });
    await largest(page);
    await page.goto(`${at}/materials?view=all`);
    await expect(heads(page).nth(20)).toBeAttached();
    if (letters !== "ours") await wider(page);
    await openMenu(page);
    await expect(page.locator("tbody .nx-old").first()).toBeVisible();
    await expect.poll(() => cut(page)).toEqual([]);
    const third = (await heads(page).nth(4 + 3 * 3 - 1).boundingBox())!;
    await expect(heads(page).nth(4 + 3 * 3 - 1)).toContainText("Balance");
    expect(third.x + third.width).toBeLessThanOrEqual(1440 - BAR);
    // Moved to the far end: both stay where they were, and the last month is whole.
    const [code, name] = [(await heads(page).nth(0).boundingBox())!, (await heads(page).nth(1).boundingBox())!];
    await page.locator(".nx-list .hd-scroll").evaluate((box) => (box.scrollLeft = 99_999));
    await expect.poll(() => cut(page)).toEqual([]);
    expect([(await heads(page).nth(0).boundingBox())!.x, (await heads(page).nth(1).boundingBox())!.x]).toEqual([code.x, name.x]);
    const last = (await heads(page).last().boundingBox())!;
    expect(last.x + last.width).toBeLessThanOrEqual(1440 - BAR + 0.5);
  });

test("no figure is cut with 3, 6 and 12 months, at 1280 and 1440, menu open and closed, with a panel and without", async ({ page }) => {
  await largest(page);
  await page.goto(`${at}/materials?view=all`);
  for (const menu of ["closed", "open"]) {
    if (menu === "open") await openMenu(page);
    for (const width of [1280, 1440])
      for (const months of [3, 6, 12])
        for (const open of ["", "&open=OM-0001|L"]) {
          await page.setViewportSize({ width, height: 900 });
          const go = `/materials?view=all&months=${months}${open}`;
          // Without loading it anew: the menu stays as it is.
          await page.evaluate((to) => { history.pushState(null, "", to); dispatchEvent(new PopStateEvent("popstate")); }, go);
          await expect(heads(page)).toHaveCount(4 + 3 * months + (open ? await page.locator(".hd-panel th[scope=col]").count() : 0));
          await expect.poll(() => cut(page), `${width}, ${months} months, menu ${menu}, ${open || "no panel"}`).toEqual([]);
        }
  }
});

for (const theme of ["light", "dark"] as const)
  test(`each figure opens what makes it, by mouse and by keyboard, and Back closes it, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(`${at}/materials?view=all`);
    const row = page.locator("tbody tr").filter({ has: page.locator(".nx-old") }).first();
    const demand = row.locator(".nx-fig").first();
    const figure = (await demand.locator("> span").first().innerText()).trim();
    await demand.click();
    const panel = page.getByRole("complementary");
    await expect(panel.getByRole("heading", { name: /^Demand in / })).toBeVisible();
    // In the list a large figure stands without its decimals.
    const total = parseFloat((await panel.locator(".hd-sum > div").last().locator("dd").innerText()).replaceAll(",", ""));
    expect(Math.abs(total - parseFloat(figure.replaceAll(",", "")))).toBeLessThanOrEqual(0.5);
    await expect(panel.getByText(/^Overdue \w+ \d{4}$/).first()).toBeVisible();
    await readable(page);
    await page.goBack();
    await expect(panel).toBeHidden();
    // The arrow keys go from the code over the copy buttons to the figures.
    await row.locator("button.hd-open").first().focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
    await expect(demand).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(panel.getByRole("heading", { name: /^Incoming in / })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
  });

test("what is in stock and nobody asks for has a view of its own, on a desk and on a phone", async ({ page }) => {
  await page.goto(`${at}/materials`);
  await page.getByRole("tab", { name: /Not requested/ }).click();
  await expect(page.getByRole("table", { name: "Material Explorer: Not requested" })).toBeVisible();
  await expect(page).toHaveURL(/view=idle/);
  await readable(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByRole("table", { name: "Material Explorer: Not requested" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator("tbody button.hd-open").first().click();
  await expect(page.getByRole("complementary").getByText("Not requested", { exact: true })).toBeVisible();
});
