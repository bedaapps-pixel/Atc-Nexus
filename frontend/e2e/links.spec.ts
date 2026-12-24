/** The links between the pages, on the running Nexus. A page that is not switched on there is left out. */
import { expect, test } from "@playwright/test";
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
