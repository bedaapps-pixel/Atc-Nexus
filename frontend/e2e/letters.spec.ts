/**
 * Every panel, and Material Plan of every material, in the letters of Windows (windows.ts): nothing that stands in a cell
 * is cut. With the largest figures each list is looked at beside its own page, with `cut` of made.ts.
 */
import { expect } from "@playwright/test";
import { BAR, PHONE, test } from "./made";

const e = encodeURIComponent;
const PAGES: Record<string, { first: string; of: "orders" | "suppliers" | "materials"; at: (key: string) => string }> = {
  "MO Readiness": { first: "/orders?view=all", of: "orders", at: (k) => `/orders?view=all&open=${e(k)}` },
  "Procurement by supplier": { first: "/procurement", of: "suppliers", at: (k) => `/procurement?open=${e(k)}` },
  "Procurement by material": { first: "/procurement?view=material", of: "materials", at: (k) => `/procurement?view=material&open=${e(k)}` },
  "Material Plan": { first: "/plan", of: "materials", at: (k) => `/plan?open=${e(k)}` },
  "Material Explorer by week": { first: "/materials?view=all&by=week", of: "materials", at: (k) => `/materials?view=all&by=week&open=${e(k)}` },
  "Material Explorer by half month": { first: "/materials?view=all&by=half", of: "materials", at: (k) => `/materials?view=all&by=half&open=${e(k)}` },
  "Material Explorer": { first: "/materials?view=all", of: "materials", at: (k) => `/materials?view=all&open=${e(k)}` },
};
/** Each text in a cell of `within` that goes over the edge of its cell, or of a box in it that cuts what is too wide. */
const over = (within: string) => {
  const out: string[] = [];
  for (const cell of document.querySelector(within)!.querySelectorAll<HTMLElement>("tr:not([aria-hidden]) > *")) {
    const [at, css, texts] = [cell.getBoundingClientRect(), getComputedStyle(cell), document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)];
    for (let t = texts.nextNode(); t; t = texts.nextNode()) {
      if (t.parentElement!.closest(".hd-sr, .nx-name, .nx-one")) continue; // cut on purpose, and whole where the mouse rests
      const text = document.createRange();
      text.selectNodeContents(t);
      let box = t.parentElement!;
      while (box !== cell && getComputedStyle(box).overflowX === "visible") box = box.parentElement!;
      const [from, to] = box === cell ? [at.left + parseFloat(css.paddingLeft), at.right - parseFloat(css.paddingRight)] : [box.getBoundingClientRect().left, box.getBoundingClientRect().right];
      for (const { left, right, width } of text.getClientRects()) if (width && (left < from - 0.05 || right > to + 0.05)) out.push(`“${t.nodeValue}” is cut by its ${box === cell ? "cell" : "box"}`);
      // A head may stand on as many lines as it needs. The lines that a box leaves out lie under its edge.
      if (cell.closest("thead") && box !== cell && text.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom + 2) out.push(`“${t.nodeValue}” has lines that are left out`);
    }
  }
  return [...new Set(out)];
};

const LISTS = [
  "/overview", "/plan", "/orders?view=all", "/shortages", "/procurement", "/procurement?view=material",
  "/materials?view=all", "/materials?view=all&by=half", "/materials?view=all&by=week", "/materials?view=all&by=week&from=2027-02", "/materials?view=idle",
  "/reports", ...["shortages", "readiness", "requirements", "projection", "meeting", "hold", "verify", "late", "expedite", "buy"].map((id) => `/reports/${id}`), "/data", "/data/twice?made=twice", "/settings?made=excluded", "/settings/accounts",
];
const WIDTHS = { "1440": { viewport: { width: 1440 - BAR, height: 900 } }, "1280": { viewport: { width: 1280 - BAR, height: 800 } }, "a phone under a thumb": PHONE };
for (const [on, screen] of Object.entries(WIDTHS))
  test.describe(on, () => {
    test.use(screen);
    // Under a thumb a head has a button of its own, which takes room from its words.
    for (const at of LISTS)
      test(`${at} has its heads and its figures whole`, async ({ page }) => {
        await page.goto(at);
        await expect(page.locator("tbody tr, .nx-list li").first()).toBeAttached({ timeout: 20_000 });
        await expect(page.locator(".hd-loading, [aria-busy=true]")).toHaveCount(0);
        expect(await page.evaluate(over, "main")).toEqual([]);
      });
  });

for (const [name, { first, of, at }] of Object.entries(PAGES))
  for (const width of [1440 - BAR, 390])
    test.describe(`${width} wide`, () => {
      if (width === 390) test.use(PHONE);
      test(`${name}: every panel is whole`, async ({ page }) => {
        test.setTimeout(90_000);
        if (width > 390) await page.setViewportSize({ width, height: 900 });
        await page.goto(first);
        await expect(page.locator("tbody tr, .nx-list li").first()).toBeAttached({ timeout: 20_000 });
        const keys = await page.evaluate(async (what) => {
          const ask = async <T,>(url: string) => (await (await fetch(url)).json()) as T;
          const all = {
            orders: async () => (await ask<{ rows: { ref: string }[] }>("/api/orders?months=12")).rows.map((r) => [r.ref, r.ref]),
            suppliers: async () => (await ask<{ calls: { key: string; supplier: string }[] }>("/api/buying?months=6")).calls.map((s) => [s.key, s.supplier]),
            materials: async () => (await ask<{ rows: { code: string; uom: string }[] }>("/api/materials?months=6")).rows.map((r) => [`${r.code}|${r.uom}`, r.code]),
          };
          return all[what]();
        }, of);
        expect(keys.length).toBeGreaterThan(5);
        let tables = 0;
        // Of hundreds of orders some thirty, from the first to the last.
        for (const [key, title] of keys.filter((_, i) => i % Math.ceil(keys.length / 30) === 0)) {
          // Without loading the page anew.
          await page.evaluate((to) => { history.pushState(null, "", to); dispatchEvent(new PopStateEvent("popstate")); }, at(key!));
          await expect(page.locator(".hd-panel, main").getByText(title!).first()).toBeAttached();
          await expect(page.locator(".hd-loading, [aria-busy=true]")).toHaveCount(0);
          expect({ key, cut: await page.evaluate(over, (await page.locator(".hd-panel").count()) ? ".hd-panel" : "main") }).toEqual({ key, cut: [] });
          tables += await page.locator(".hd-panel, main").locator("table").count();
        }
        if (width > 390) expect(tables).toBeGreaterThan(5);
      });
    });
