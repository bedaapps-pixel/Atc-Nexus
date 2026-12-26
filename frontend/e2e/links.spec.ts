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
      await expect(page.locator(".nx-band")).toBeVisible({ timeout: 20_000 });
      const links = await page.locator(":is(.nx-band, .nx-over-below) :is(a[href^='/orders'], a[href^='/procurement'])").evaluateAll((all) =>
        all.map((e) => ({ href: e.getAttribute("href")!, says: e.closest("th") ? e.closest("tr")!.querySelector("td")!.textContent! : (e.querySelector("strong, b")?.textContent ?? e.textContent!.split(": ").at(e.closest("td") ? -1 : 0)!), foot: !!e.closest("footer"), card: !!e.closest(".nx-band") })));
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

test("each name of the flow, and each product group, opens as many orders as it says", async ({ page }) => {
  test.slow();
  await signIn(page);
  for (const name of ["Overview", "MO Readiness"]) test.skip(!(await has(page, name)), `${name} is not switched on in this Nexus`);
  for (const at of ["/overview", "/overview?months=1&group=-"]) {
    await page.goto(at);
    const names = page.locator(".nx-node, .nx-group-bars button");
    if (!(await page.locator(".nx-over-main").waitFor({ timeout: 10_000 }).then(() => true, () => false))) continue; // no order is in it
    for (let i = 0; i < (await names.count()); i++) {
      const one = names.nth(i);
      const said = (await one.getAttribute("aria-label")) ?? (await one.innerText());
      const n = number(/(?<=of )[\d,]+(?= ready)|[\d,]+(?= orders?$)|^[\d,]+(?= )/.exec(said)![0]);
      await one.click();
      const list = page.locator(".nx-over-side");
      await expect(list.locator("header")).toContainText(new RegExp(`(^|\\D)${n.toLocaleString("en-US")} orders?, `));
      await expect(list.locator("li")).toHaveCount(Math.min(60, n));
      const link = list.getByRole("link", { name: "Open in MO Readiness" });
      if (await link.count()) {
        await link.click();
        expect({ said, n: await foot(page, "orders?") }).toEqual({ said, n });
        await page.goBack();
      }
      await list.getByRole("button", { name: "Close" }).click();
    }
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
  await page.waitForLoadState("networkidle"); // the marks beside the names come after the rows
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
  const figures = page.locator("a.nx-band-n");
  await expect(figures.first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /wait for one answer/ })).toBeVisible(); // it comes by itself, and moves what stands under it
  for (let i = 0; i < (await figures.count()); i++) {
    const says = number(await figures.nth(i).locator("strong").innerText());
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

/** index.html asks for it before the program is there: were the two not the same question, it would be asked twice. */
test("a page that opens asks once who is there, for the plans and for the kept views", async ({ page }) => {
  await signIn(page);
  await page.waitForLoadState("networkidle"); // what is asked after a sign-in is no part of it
  const asked: string[] = [];
  page.on("request", (r) => asked.push(new URL(r.url()).pathname));
  await page.goto("/materials");
  await expect(page.locator("main tbody tr").first()).toBeVisible({ timeout: 20_000 });
  expect(asked.filter((path) => ["/api/start", "/api/me", "/api/data"].includes(path))).toEqual(["/api/start"]);
  expect(asked.filter((path) => path === "/api/materials")).toHaveLength(1);
});
