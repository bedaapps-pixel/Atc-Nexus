/**
 * Overview (T064, p17) in a browser. First with the made-up answers of src/made, which it serves itself: how it stands on
 * each screen, light and dark, by keyboard, and on the way back. Then on the running Nexus, where that has the page
 * switched on: each figure against the answers of the pages it opens.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Page } from "@playwright/test";
import { join } from "node:path";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer | undefined;
let made = "";
base.beforeAll(async () => {
  process.env.VITE_ON = "all";
  const root = join(import.meta.dirname, "..");
  server = await createServer({ root, configFile: join(root, "vite.config.ts"), mode: "made", logLevel: "error", server: { port: 0, host: "127.0.0.1", hmr: false, watch: null } });
  made = (await server.listen()).resolvedUrls!.local[0]!.replace(/\/$/, "");
});
base.afterAll(async () => {
  delete process.env.VITE_ON;
  await server?.close();
});
/** Whatever breaks on the way is a fault, also when the page goes on. */
const test = base.extend({
  page: async ({ page }, go) => {
    const faults: string[] = [];
    page.on("pageerror", (e) => faults.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to (load|fetch)|status of 4/.test(m.text())) faults.push(m.text()); });
    await go(page);
    expect(faults).toEqual([]);
  },
});

const cards = (page: Page) => page.locator(".nx-over-card");
const there = async (page: Page) => {
  await expect(cards(page).first()).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
};
/** Nothing of the page is cut, but a description that is whole in its title; and nothing is moved sideways. */
const whole = async (page: Page) =>
  expect(await page.evaluate(() => ({
    sideways: document.documentElement.scrollWidth > innerWidth,
    cut: [...document.querySelectorAll<HTMLElement>(".nx-over, .nx-over *")]
      .filter((e) => !e.closest(".hd-sr, .nx-one") && getComputedStyle(e).display !== "inline" && e.scrollWidth > e.clientWidth + 1)
      .map((e) => `${e.tagName}.${e.className}: ${e.textContent!.slice(0, 40)}`),
    untitled: [...document.querySelectorAll<HTMLElement>(".nx-over .nx-one")].filter((e) => e.scrollWidth > e.clientWidth && e.title !== e.textContent).length,
  }))).toEqual({ sideways: false, cut: [], untitled: 0 });
const readable = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
};
const places = (page: Page) => page.locator(".nx-over > *, .nx-over-first > *").evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top)));

const SCREENS = [["1440", { viewport: { width: 1440, height: 900 } }], ["1280", { viewport: { width: 1280, height: 800 } }], ["390", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]] as const;
for (const [name, of] of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const colorScheme of ["light", "dark"] as const)
      test(`stands whole and can be read, ${colorScheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        for (const at of ["/overview?made=", "/overview?months=1&group=-&all=1", "/overview?made=one", "/overview?made=empty", "/overview?made=old,reads"]) {
          await page.goto(made + at);
          await there(page);
          await whole(page);
          await readable(page);
        }
      });
    test("has its cards and lists in their order", async ({ page }) => {
      await page.goto(`${made}/overview?made=`);
      await there(page);
      const at = await cards(page).evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }));
      const rows = new Set(at.map(([, top]) => top)).size;
      expect(rows).toBe(name === "390" ? 3 : 1);
      if (name === "390") {
        // Cards in rows of two, then the chart, the suppliers, the materials.
        const heads = await page.locator(".nx-over h2").evaluateAll((all) => all.map((e) => [e.textContent!.replace(/\d+/, "#"), e.getBoundingClientRect().top] as const).sort((a, b) => a[1] - b[1]).map(([t]) => t));
        expect(heads).toEqual(["Orders", "Materials, each code and unit once", "Readiness of # orders", "Overdue suppliers", "Critical materials"]);
      }
    });
    test("Back finds the page as it was left", async ({ page }) => {
      await page.goto(`${made}/overview?made=&months=3&group=Power+transformers`);
      await there(page);
      const link = page.getByRole("table", { name: "Overdue suppliers" }).getByRole("link").last();
      await link.scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
      const before = await places(page);
      await link.click();
      await expect(page).toHaveURL(/\/orders\?/);
      await page.goBack();
      await there(page);
      await expect(page).toHaveURL(/months=3&group=Power/);
      await expect.poll(() => places(page)).toEqual(before);
    });
  });

test("another period moves nothing away while it is on its way", async ({ page }) => {
  await page.goto(`${made}/overview?made=slow`);
  await there(page);
  await page.getByRole("radio", { name: "December" }).click();
  await expect(page.locator(".nx-over[aria-busy=true][data-old]")).toBeVisible();
  await expect(cards(page)).toHaveCount(6);
  await expect(page.getByText(/^Orders: December 2026/)).toBeVisible();
  await expect(page.locator(".nx-over[aria-busy=true]")).toHaveCount(0);
});

test("by keyboard alone: every figure is reached and named, and a bar says its share", async ({ page }) => {
  await page.goto(`${made}/overview?made=`);
  await there(page);
  await page.getByRole("radio", { name: "6 months" }).focus();
  const met: string[] = [];
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const now = page.locator(":focus");
    if (!(await now.count())) break;
    const { said, ring } = await now.evaluate((e) => ({ said: (e.getAttribute("aria-label") ?? e.textContent ?? "").trim(), ring: getComputedStyle(e).outlineStyle !== "none" && parseFloat(getComputedStyle(e).outlineWidth) > 1 }));
    expect({ said, ring }).toEqual({ said: expect.stringMatching(/\S/), ring: true });
    if (/^Uncovered Shortage \d+$/.test(said)) await expect(page.getByRole("tooltip").first()).toContainText(/^\d+ of \d+ orders\. Something is covered by neither/);
    met.push(said);
  }
  const says = [/^Ready Now \d+ of \d+ open orders/, /^Purchase required \d+ materials/, /^Product group of this chart$/, /^Data Issue \d+$/, /^\d+ of them: Overdue Incoming — Delivery Date Unconfirmed$/, /^Orders that wait for the late lines of Norrvik Steel: \d+$/, /^Show all \d+$/];
  for (const what of says) expect(met.filter((m) => what.test(m)), String(what)).toHaveLength(1);
});

test("on the running Nexus: opens after signing in, and each figure is what its page counts", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel(/name/i).first().fill("ann");
  await page.locator('input[type="password"]').fill("Ann-chose-this-2030"); // as nexus.spec.ts leaves it
  await page.getByRole("button", { name: /sign in/i }).click();
  const menu = page.getByRole("navigation").getByRole("link");
  await expect(menu.first()).toBeVisible();
  test.skip(!(await menu.allInnerTexts()).includes("Overview"), "Overview is not switched on in this Nexus");
  await expect(page).toHaveURL(/\/overview$/);

  interface Row { status: string; group: string; unconfirmed: boolean; held: { key: string; kind: string }[] }
  interface Action { action: string; code: string; uom: string; supplierKey: string | null }
  const read = new Map<string, unknown>();
  const ask = async <T>(url: string): Promise<T> => {
    if (!read.has(url)) {
      const r = await page.request.get(url);
      expect(r.ok(), url).toBe(true);
      read.set(url, await r.json());
    }
    return read.get(url) as T;
  };
  const figure = (text: string) => Number(/\d[\d,]*/.exec(text)![0].replaceAll(",", ""));
  for (const months of [1, 3, 6])
    for (const group of ["", "-"]) {
      await page.goto(`/overview?${new URLSearchParams({ months: String(months), ...(group && { group }) })}`);
      await there(page);
      const links = await page.locator(".nx-over a[href^='/orders'], .nx-over a[href^='/procurement']").evaluateAll((all) =>
        all.map((e) => ({ href: e.getAttribute("href")!, says: e.closest("th") ? e.closest("tr")!.querySelector("td")!.textContent! : (e.querySelector("strong, b")?.textContent ?? e.textContent!.split(": ").at(e.closest("td") ? -1 : 0)!), foot: !!e.closest("footer"), card: !!e.closest(".nx-over-cards") })));
      expect(links.length).toBeGreaterThan(3);
      for (const { href, says, foot, card } of links) {
        const { pathname, searchParams: at } = new URL(href, "http://nexus");
        const [view, of, held, kind, action, open] = ["view", "group", "held", "kind", "action", "open"].map((k) => at.get(k));
        let n: number;
        if (pathname === "/orders") {
          const { rows } = await ask<{ rows: Row[] }>(`/api/orders?months=${at.get("months")}`);
          n = rows.filter((r) => (!view || r.status === view) && (!of || r.group === (of === "-" ? "" : of)) && (!at.get("unconfirmed") || r.unconfirmed) && (!held || r.held.some((h) => h.key === held && h.kind === kind))).length;
        } else {
          const { actions, calls } = await ask<{ actions: Action[]; calls: { dates: number }[] }>(`/api/buying?months=${at.get("months")}`);
          const rows = actions.filter((r) => r.action === action && (!open || r.supplierKey === open));
          n = card ? new Set(rows.map((r) => `${r.code}|${r.uom}`)).size : rows.length;
          if (foot) { // it says how many suppliers there are, and opens all their late lines
            expect(rows.length).toBe(calls.reduce((sum, c) => sum + c.dates, 0));
            continue;
          }
        }
        expect({ href, n }).toEqual({ href, n: figure(says) });
      }
    }
});
