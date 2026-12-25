/**
 * What stands over the lists, on every page: the green button at one place (p18), the filters on two lines at most, and
 * so many rows under them. On the answers of src/made, with all that the line of the plan can say beside it.
 */
import { expect, type Page } from "@playwright/test";
import { cut, inside, openMenu, PHONE, test, wider } from "./made";

const PAGES = ["/overview", "/overview?from=2027-01&months=11", "/materials", "/plan", "/plan?open=RM-0001|KG", "/orders", "/orders?view=ready", "/shortages", "/procurement", "/reports/hold", "/reports/requirements", "/data/twice", "/settings"];
const FULL = "/orders?view=all&start=soon&group=-&odoo=confirmed&alone=1&unconfirmed=1&from=2027-01&months=11&material=RM-0001-WITH-A-LONG-CODE&held=late";
/** Puts something else in the place of an answer. */
const says = (page: Page, of: string, change: string) =>
  page.addInitScript(([path, body]) => {
    let made = window.fetch;
    const other = async (url: RequestInfo | URL, init?: RequestInit) => {
      const answer = await made(url, init);
      if (!answer.ok || String(url).split("?")[0] !== path) return answer;
      const said = await answer.json();
      new Function("said", body!)(said);
      return new Response(JSON.stringify(said), { status: answer.status });
    };
    Object.defineProperty(window, "fetch", { get: () => other, set: (f: typeof fetch) => (made = f) });
  }, [of, change]);
const EVERYTHING = "said.excluded = 12; said.takenOff = 34; said.today = '2027-01-29';";

/** Where the button stands, from the end of the screen and from its top; what it touches; on how many lines the filters stand. */
const places = (page: Page) =>
  page.evaluate(() => {
    const at = document.querySelector(".nx-excel")!.getBoundingClientRect();
    const over = [...document.querySelectorAll("[role=tab], .nx-plan, .hd-pagebar .nx-pick-face, .hd-pagebar label")].filter((e) => {
      const [r, room] = [e.getBoundingClientRect(), (e.closest(".hd-tabs") ?? e).getBoundingClientRect()];
      return Math.min(r.right, room.right) > at.left && r.left < at.right && r.bottom > at.top && r.top < at.bottom;
    });
    const lines: number[] = [];
    for (const e of document.querySelectorAll(".hd-toolbar :is(button, input, select)")) {
      const r = e.getBoundingClientRect();
      const middle = (r.top + r.bottom) / 2;
      if (r.width > 1 && !lines.some((l) => Math.abs(l - middle) < 14)) lines.push(middle);
    }
    return { end: Math.round(innerWidth - at.right), top: Math.round(at.top), over: over.map((e) => e.textContent), lines: lines.length };
  });
const settled = async (page: Page) => {
  await expect(page.locator(".nx-excel")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
};

/** Each page is opened once and then drawn in all widths: `null` is the phone, which has one. */
for (const menu of ["open", "closed", null] as const)
  test.describe(menu ? `at a desk, the menu ${menu}` : "on a phone", () => {
    test.use(menu ? { menu } : PHONE);
    for (const line of ["short", "full"] as const)
      test(`Export stands at one place on every page, and the filters on two lines at most; the line of the plan is ${line}`, async ({ page }) => {
        test.slow();
        if (line === "full") await says(page, "/api/data", EVERYTHING);
        const seen: Record<string, unknown> = {};
        for (const at of [...PAGES, ...(menu ? [FULL] : [])]) {
          await page.goto(at);
          await settled(page);
          if (line === "full") await expect(page.locator(".nx-plan")).toContainText("34 taken off");
          for (const width of menu ? [1280, 1440, 1920] : [390]) {
            if (menu) await page.setViewportSize({ width, height: 900 });
            const { lines, ...where } = await places(page);
            seen[`${width} ${at}`] = where;
            if (menu) expect({ at, width, lines: Math.min(lines, 2) }).toEqual({ at, width, lines });
            await inside(page);
          }
        }
        const one = { end: 16, top: menu ? 8 : 62, over: [] };
        expect(seen).toEqual(Object.fromEntries(Object.keys(seen).map((at) => [at, one])));
        await wider(page);
        expect(await places(page)).toMatchObject(one);
      });
  });

test.describe("the views of MO Readiness at 1280, the menu open", () => {
  test.use({ viewport: { width: 1280, height: 720 }, menu: "open" });
  test("the one that is on is in sight, also when a link led to the last", async ({ page }) => {
    await page.goto("/orders?view=none");
    await settled(page);
    const whole = () =>
      page.getByRole("tab", { selected: true }).evaluate((e) => {
        const [tab, room] = [e.getBoundingClientRect(), e.closest(".hd-tabs")!.getBoundingClientRect()];
        return tab.left >= room.left && tab.right <= room.right;
      });
    await expect(page.getByRole("tab", { selected: true })).toHaveText(/No material lines/);
    await expect.poll(whole).toBe(true);
    await page.keyboard.press("Tab");
    await page.getByRole("tab", { selected: true }).focus();
    await page.keyboard.press("Home");
    await expect(page.getByRole("tab", { selected: true })).toHaveText(/^All/);
    await expect.poll(whole).toBe(true);
  });
});

// As a plant has them: codes on two lines, a unit of its own, what is older under the first demand.
const LIKE_A_PLANT = "said.rows.forEach((r, i) => { if (i % 2) r.code = `${r.code}-LONG-2.5MM`; if (i % 5 === 0) r.uom = 'Drum-of-metres of 500'; r.older = 40; });";
/** In letters as wide as nobody has them long codes take a third line, and fewer rows fit. */
for (const [width, height, least, wide] of [[1280, 720, 7, 7], [1890, 930, 13, 11]] as const)
  for (const menu of ["open", "closed"] as const)
    test(`Material Explorer shows ${least} rows or more at ${width}x${height}, the menu ${menu}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await says(page, "/api/materials", LIKE_A_PLANT);
      await page.goto("/materials?view=all");
      await settled(page);
      if (menu === "open") await openMenu(page);
      const rows = () =>
        page.locator(".nx-list .hd-scroll").evaluate((box) => {
          const [from, to] = [box.querySelector("thead")!.getBoundingClientRect().bottom, box.getBoundingClientRect().top + box.clientHeight];
          return [...box.querySelectorAll("tbody tr:not([aria-hidden])")].map((r) => r.getBoundingClientRect()).filter((r) => r.top >= from - 1 && r.bottom <= to + 1).length;
        });
      await expect.poll(() => cut(page)).toEqual([]);
      expect(await rows()).toBeGreaterThanOrEqual(least);
      // A mouse finds each button of a row.
      expect(await page.locator(".nx-list tbody .hd-btn").evaluateAll((all) => all.filter((b) => b.getBoundingClientRect().height < 24 || b.getBoundingClientRect().width < 24).length)).toBe(0);
      await wider(page);
      expect(await rows()).toBeGreaterThanOrEqual(wide);
    });
