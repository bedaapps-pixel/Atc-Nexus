/** The links between the pages, on the running Nexus. A page that is not switched on there is left out. */
import { expect, test, type Page } from "@playwright/test";
import { has, signIn } from "./running";

test("Overview opens after signing in, and each of its figures is what its page counts", async ({ page }) => {
  await signIn(page);
  test.skip(!(await has(page, "Overview")), "Overview is not switched on in this Nexus");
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
      await expect(page.locator(".nx-over-card").first()).toBeVisible({ timeout: 20_000 });
      const links = await page.locator(".nx-over a[href^='/orders'], .nx-over a[href^='/procurement']").evaluateAll((all) =>
        all.map((e) => ({ href: e.getAttribute("href")!, says: e.closest("th") ? e.closest("tr")!.querySelector("td")!.textContent! : (e.querySelector("strong, b")?.textContent ?? e.textContent!.split(": ").at(e.closest("td") ? -1 : 0)!), foot: !!e.closest("footer"), card: !!e.closest(".nx-over-cards") })));
      expect(links.length).toBeGreaterThan(3);
      for (const { href, says, foot, card } of links) {
        const { pathname, searchParams: at } = new URL(href, "http://nexus");
        const [view, of, held, kind, action, supplier] = ["view", "group", "held", "kind", "action", "supplier"].map((k) => at.get(k));
        let n: number;
        if (pathname === "/orders") {
          const { rows } = await ask<{ rows: Row[] }>(`/api/orders?months=${at.get("months")}`);
          n = rows.filter((r) => (!view || r.status === view) && (!of || r.group === (of === "-" ? "" : of)) && (!at.get("unconfirmed") || r.unconfirmed) && (!held || r.held.some((h) => h.key === held && h.kind === kind))).length;
        } else {
          const { actions, calls } = await ask<{ actions: Action[]; calls: { dates: number }[] }>(`/api/buying?months=${at.get("months")}`);
          const rows = actions.filter((r) => r.action === action && (!supplier || r.supplierKey === supplier));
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

test("a month of the charts of Overview opens as many rows as its bar says", async ({ page }) => {
  await signIn(page);
  test.skip(!(await has(page, "Overview")), "Overview is not switched on in this Nexus");
  const total = (said: string) => [...said.matchAll(/ ([\d,]+)(?=,|$)/g)].reduce((sum, [, n]) => sum + number(n!), 0);
  for (const at of ["/overview", "/overview?from=REST&months=3"])
    for (const [name, noun, i] of [[/by the month of their Start$/, "orders?", 0], [/by the month of their Start$/, "orders?", 2], [/below zero at the end of/, "materials?", 0], [/below zero at the end of/, "materials?", 2]] as const) {
      const cutoff = (await (await page.request.get("/api/overview?months=6")).json()) as { months: { orders: string[] } };
      await page.goto(at.replace("REST", cutoff.months.orders[2]!.slice(0, 7)));
      const chart = page.getByRole("figure", { name });
      if (!(await chart.waitFor({ timeout: 10_000 }).then(() => true, () => false))) continue;
      const hit = chart.locator(".hd-hit").nth(i);
      const n = total((await hit.getAttribute("aria-label"))!);
      // Those without a Start stand in the list of every month, and the chart says how many they are.
      const more = noun === "orders?" ? number(/([\d,]+) orders? without a Start/.exec(await chart.innerText())?.[1] ?? "0") : 0;
      if (!(n + more)) continue;
      await hit.click();
      await expect(page).toHaveURL(noun === "orders?" ? /\/orders\?/ : /\/materials\?/);
      expect({ at, i, n: await foot(page, noun) }).toEqual({ at, i, n: n + more });
    }
});

/** What the foot of a list says it holds, such as “20 orders”. */
const foot = async (page: Page, noun: string) => {
  const says = page.locator(".hd-table-wrap[data-fill] .hd-table-foot, .nx-list .hd-table-foot").first();
  await expect(says).toContainText(new RegExp(`\\d ${noun}`));
  return Number(new RegExp(`([\\d,]+) ${noun}`).exec(await says.innerText())![1]!.replaceAll(",", ""));
};
const number = (text: string) => Number(text.replaceAll(/\D/g, ""));
/** The address, and what stands at the top of each box that can be moved. Not how far it was moved: lines out of sight have a height that is guessed. */
const place = (page: Page) =>
  page.evaluate(() => ({
    at: location.pathname + location.search,
    tops: [...document.querySelectorAll(".nx-scroll, .hd-panel-body, .hd-scroll")].map((box) => {
      const { left, top } = box.getBoundingClientRect();
      return document.elementFromPoint(left + 40, top + 60)?.closest("tr, li, section, .nx-scroll")?.textContent?.slice(0, 80);
    }),
  }));
/** What the focus is on, or what was pressed: the link or the button, and the row it stands in. */
const HAS_FOCUS = `(el) => { const at = el?.closest?.("a, button") ?? el?.closest?.("tr")?.querySelector("a, button"); return at ? at.textContent + " | " + (at.closest("tr")?.textContent ?? "") : ""; }`;
/** Presses it, looks at what comes, and goes back: the page stands as it was left, with the focus on what was pressed. */
async function follow(page: Page, press: () => Promise<void>, look: () => Promise<void>) {
  await page.waitForTimeout(200); // a box that was moved is written down a moment later
  const before = await place(page);
  await page.evaluate(`document.addEventListener("click", (e) => { window.pressed = (${HAS_FOCUS})(e.target); }, { capture: true, once: true })`);
  await press();
  await expect.poll(async () => (await place(page)).at).not.toBe(before.at);
  await look();
  await page.goBack();
  await expect.poll(() => place(page), { timeout: 10_000 }).toEqual(before);
  const pressed = await page.evaluate("window.pressed");
  expect(pressed).not.toBe("");
  await expect.poll(() => page.evaluate(`(${HAS_FOCUS})(document.activeElement)`)).toBe(pressed);
}

test("what is pressed leads to as many rows as it says, and Back returns to the page as it was left", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  for (const name of ["Overview", "Material Plan", "MO Readiness", "Shortage Analysis", "Procurement"]) test.skip(!(await has(page, name)), `${name} is not switched on in this Nexus`);

  await page.goto("/overview?months=3");
  const figures = page.locator("a.nx-over-card, a.nx-over-bar");
  await expect(figures.first()).toBeVisible();
  for (let i = 0; i < (await figures.count()); i++) {
    const says = number(await figures.nth(i).locator("strong, b").innerText());
    const orders = (await figures.nth(i).getAttribute("href"))!.startsWith("/orders");
    await follow(page, () => figures.nth(i).click(), async () => expect(await foot(page, orders ? "orders?" : "materials?")).toBe(says));
  }
  const affected = async (n: number) => expect(page.locator(".nx-material")).toContainText(new RegExp(`Affected orders\\s*${n}(?!\\d)`));
  const critical = page.getByRole("table", { name: "Critical materials" }).locator("tbody tr").last();
  await critical.scrollIntoViewIfNeeded();
  const waiting = number(await critical.locator("b").innerText());
  await follow(page, () => critical.getByRole("link").click(), () => affected(waiting));

  await page.goto("/shortages?months=3&action=purchase");
  const row = page.locator(".nx-list tbody tr").first();
  const [code, need] = [await row.locator("strong").innerText(), number(await row.locator("td b").last().innerText())];
  await follow(page, () => row.locator("strong").click(), async () => {
    await expect(page.getByRole("heading", { name: code })).toBeVisible();
    await affected(need);
    await page.getByRole("link", { name: "Material Explorer", exact: true }).last().click();
    await expect(page).toHaveURL(/\/materials\?view=all&months=3&open=/);
    const panel = page.getByRole("complementary");
    await panel.getByRole("link", { name: "Orders that wait" }).click();
    expect(await foot(page, "orders?")).toBe(need);
    await page.goBack();
    await expect(panel.getByRole("link", { name: "Orders that wait" })).toBeInViewport();
    await page.goBack();
  });

  await page.goto("/procurement?months=3&action=late");
  const panel = page.getByRole("complementary");
  const suppliers = page.locator(".nx-group [data-opens^=supplier].hd-link");
  await expect(suppliers.first()).toBeVisible();
  for (let i = 0; i < (await suppliers.count()); i++) {
    await suppliers.nth(i).click();
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText(await suppliers.nth(i).innerText());
    const title = panel.getByRole("heading", { name: /^Orders that wait \(/ });
    await expect(title).toBeVisible();
    const wait = number(await title.innerText());
    if (!wait) continue;
    const open = panel.getByRole("link", { name: "Open them in MO Readiness" });
    await open.scrollIntoViewIfNeeded();
    await follow(page, () => open.click(), async () => expect(await foot(page, "orders?")).toBe(wait));
  }
});
