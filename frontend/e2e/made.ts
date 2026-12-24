/** What the browser tests of the pages of materials share: the pages with the answers of src/made, and what is cut. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Page } from "@playwright/test";
import { join } from "node:path";
import { createServer } from "vite";

/** An address begins with that of the served pages: `page.goto("/plan")`. Whatever breaks on the way is a fault, also when the page goes on. */
export const test = base.extend<object, { served: string }>({
  served: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads from here what a fixture needs: nothing
    async ({}, go) => {
      process.env.VITE_ON = "all";
      const root = join(import.meta.dirname, "..");
      const server = await createServer({ root, configFile: join(root, "vite.config.ts"), mode: "made", logLevel: "error", server: { port: 0, host: "127.0.0.1", hmr: false, watch: null } });
      const { resolvedUrls } = await server.listen();
      delete process.env.VITE_ON;
      await go(resolvedUrls!.local[0]!);
      await server.close();
    },
    { scope: "worker" },
  ],
  baseURL: async ({ served }, go) => go(served),
  page: async ({ page }, go) => {
    const faults: string[] = [];
    page.on("pageerror", (e) => faults.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to (load|fetch)/.test(m.text())) faults.push(m.text()); });
    await go(page);
    expect(faults).toEqual([]);
  },
});

/** On Windows a scroll bar takes 17 of the width; here it is drawn over the list. */
export const BAR = 17;
/** Where ours do not come, the letters of the system stand there. The widest are named, so that every machine tries the same ones. */
export const wider = (page: Page) => page.addStyleTag({ content: '.hd-root { --hd-font-latin: "DejaVu Sans", Verdana, system-ui }' });

/** What is cut, half under a column that stays, or half out of sight. Empty when all is well. */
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
      const covered = parseFloat(getComputedStyle(list, "::after").inlineSize) || 0;
      const seen = box.getBoundingClientRect();
      const right = seen.left + box.clientLeft + box.clientWidth - covered;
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
        if (at.left < still - 1 && at.right > still + 1) out.push(`“${cell.textContent}” is half under a column that stays`);
        if (at.left < right - 1 && at.right > right + 1) out.push(`“${cell.textContent}” is half out of sight`);
      }
    }
    return [...new Set(out)];
  });
export const readable = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
};
export const openMenu = async (page: Page) => {
  await page.getByRole("button", { name: "Make the menu wide" }).click();
  await expect.poll(() => page.getByRole("navigation").first().evaluate((n) => n.getBoundingClientRect().width)).toBeGreaterThan(150);
};
