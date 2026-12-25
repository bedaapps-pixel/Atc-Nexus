/**
 * What the browser tests of the pages share: the pages with the answers of src/made, what is cut, and what can be read.
 * They need no Nexus and share nothing, so they run side by side (playwright.config.ts).
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Page } from "@playwright/test";
import { join } from "node:path";
import { createServer } from "vite";
import { asOnWindows } from "./windows";

/** Serves the pages with these switches on (src/switches.ts), until `go` is done. */
async function serve(switches: string, go: (at: string) => Promise<void>) {
  process.env.VITE_ON = switches;
  const root = join(import.meta.dirname, "..");
  const server = await createServer({ root, configFile: join(root, "vite.config.ts"), mode: "made", logLevel: "error", server: { port: 0, host: "127.0.0.1", hmr: false, watch: null } });
  const { resolvedUrls } = await server.listen();
  delete process.env.VITE_ON;
  await go(resolvedUrls!.local[0]!.replace(/\/$/, ""));
  await server.close();
}
interface Options {
  /** The menu as whoever comes finds it: with its words, or narrow. Left out: as it is for the first visit. */
  menu: "open" | "closed" | undefined;
  /** A fault that is played: it is no fault of the page. */
  played: RegExp | undefined;
}
/** An address begins with that of the served pages: `page.goto("/plan")`. Whatever breaks on the way is a fault, also when the page goes on. */
export const test = base.extend<Options, { served: string; off: string }>({
  /** Every page, switched on. */
  // eslint-disable-next-line no-empty-pattern -- Playwright reads from here what a fixture needs: nothing
  served: [({}, go) => serve("all", go), { scope: "worker" }],
  /** The address of the pages with every switch off, as a release has them until then. */
  // eslint-disable-next-line no-empty-pattern
  off: [({}, go) => serve("none", go), { scope: "worker" }],
  menu: [undefined, { option: true }],
  played: [undefined, { option: true }],
  baseURL: async ({ served }, go) => go(served),
  page: async ({ page, menu, played }, go) => {
    await asOnWindows(page.context());
    const faults: string[] = [];
    page.on("pageerror", (e) => faults.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to (load|fetch)/.test(m.text()) && !played?.test(m.text())) faults.push(m.text()); });
    if (menu) await page.addInitScript((narrow) => localStorage.setItem("hadi.menu.narrow", String(narrow)), menu === "closed");
    await go(page);
    expect(faults).toEqual([]);
  },
});

export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
export const SCREENS = [
  { name: "1440", of: { viewport: { width: 1440, height: 900 } } },
  { name: "1280", of: { viewport: { width: 1280, height: 800 } } },
  { name: "390", of: PHONE },
];
/** The page stands on its screen and is not moved sideways. */
export const inside = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

/** On Windows a scroll bar takes 17 of the width; here it is drawn over the list. */
export const BAR = 17;
/** Another computer has other letters. The widest are named, so that every machine tries the same ones. */
export const wider = (page: Page) => page.addStyleTag({ content: '.hd-root.hd-root { --hd-font-latin: "DejaVu Sans", Verdana, system-ui !important }' });

/** What is cut, or half under a column that stays or half out of sight without the fade that says so (edge.ts). Empty when all is well. */
export const cut = (page: Page) =>
  page.locator(".nx-list").evaluateAll((lists) => {
    const out: string[] = [];
    for (const list of lists) {
      const box = list.querySelector(".hd-scroll");
      if (!box) {
        // A phone shows each row as a card.
        const all = list.getBoundingClientRect();
        for (const el of list.querySelectorAll<HTMLElement>("li *")) if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline" || el.getBoundingClientRect().right > all.right + 0.5) out.push(`“${el.textContent}” is cut by its card`);
        continue;
      }
      const seen = box.getBoundingClientRect();
      const right = seen.left + box.clientLeft + box.clientWidth;
      for (const cell of box.querySelectorAll<HTMLElement>("tr:not([aria-hidden]) > *")) {
        const at = cell.getBoundingClientRect();
        const css = getComputedStyle(cell);
        const texts = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        for (let t = texts.nextNode(); t; t = texts.nextNode()) {
          if (t.parentElement!.closest(".hd-sr, .nx-name, .nx-one")) continue; // a description is cut on purpose
          const line = document.createRange();
          line.selectNodeContents(t);
          const { left, right: end, width } = line.getBoundingClientRect();
          if (width && (left < at.left + parseFloat(css.paddingLeft) - 0.05 || end > at.right - parseFloat(css.paddingRight) + 0.05)) out.push(`“${t.nodeValue}” is cut by its cell`);
        }
        if (cell.hasAttribute("data-pin")) continue;
        const still = Math.max(...[...cell.parentElement!.querySelectorAll<HTMLElement>("[data-pin]")].map((p) => (list.hasAttribute("data-one") && p.matches("[data-pin] ~ [data-pin]") ? 0 : p.getBoundingClientRect().right)));
        if (!list.hasAttribute("data-moved") && at.left < still - 1 && at.right > still + 1) out.push(`“${cell.textContent}” is half under a column that stays`);
        if (!list.hasAttribute("data-more") && at.left < right - 1 && at.right > right + 1) out.push(`“${cell.textContent}” is half out of sight`);
      }
    }
    return [...new Set(out)];
  });
/** `within`: only that part, where the rest was looked at before. It takes seconds for a list of hundreds of rows. */
export const readable = async (page: Page, within?: string) => {
  const look = new AxeBuilder({ page });
  const { violations } = await (within ? look.include(within) : look).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
};
export const openMenu = async (page: Page) => {
  await page.getByRole("button", { name: "Make the menu wide" }).click();
  await expect.poll(() => page.getByRole("navigation").first().evaluate((n) => n.getBoundingClientRect().width)).toBeGreaterThan(150);
};
