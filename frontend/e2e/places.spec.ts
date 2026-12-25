/**
 * What stands over and under the lists, on every page: the corner with Ask AI and the bell at one place, Export beside the
 * number of what it writes, the filters on two lines at most, and so many rows under them. On the answers of src/made, with all that the line of the plan can say beside it.
 */
import { expect, type Page } from "@playwright/test";
import { cut, inside, PHONE, test, wider } from "./made";

const PAGES = ["/overview", "/overview?from=2027-01&months=11", "/materials", "/plan", "/plan?open=OM-0001|L", "/orders", "/orders?view=ready", "/shortages", "/procurement", "/procurement?view=likely", "/reports/hold", "/reports/requirements", "/data/twice", "/settings"];
const FULL = "/orders?view=all&start=soon&group=-&odoo=confirmed&alone=1&unconfirmed=1&from=2027-01&months=11&material=RM-0001-WITH-A-LONG-CODE&held=late";
/** Puts something else in the place of an answer. What is said of the plans comes with the beginning too (`/api/start`). */
const says = (page: Page, of: string, change: string) =>
  page.addInitScript(([path, body]) => {
    let made = window.fetch;
    const other = async (url: RequestInfo | URL, init?: RequestInit) => {
      const answer = await made(url, init);
      const [at] = String(url).split("?");
      const begins = path === "/api/data" && at === "/api/start";
      if (!answer.ok || (at !== path && !begins)) return answer;
      const said = await answer.json();
      new Function("said", body!)(begins ? said.data : said);
      return new Response(JSON.stringify(said), { status: answer.status });
    };
    Object.defineProperty(window, "fetch", { get: () => other, set: (f: typeof fetch) => (made = f) });
  }, [of, change]);
const EVERYTHING = "said.excluded = 12; said.takenOff = 34; said.today = '2027-01-29';";

/** Where the bell stands, from the end of the screen and from its top; what the corner and Export touch; where Export stands; on how many lines the filters do. */
const places = (page: Page) =>
  page.evaluate(() => {
    const touches = (one: Element, others: string) => {
      const at = one.getBoundingClientRect();
      return [...document.querySelectorAll(others)].filter((e) => {
        const [r, room] = [e.getBoundingClientRect(), (e.closest(".hd-tabs") ?? e).getBoundingClientRect()];
        return !e.contains(one) && Math.min(r.right, room.right) > at.left && r.left < at.right && r.bottom > at.top && r.top < at.bottom;
      });
    };
    const bell = document.querySelector("[aria-label^=Notifications]")!;
    const corner = bell.closest(".nx-corner, .hd-smallbar")!;
    const at = bell.getBoundingClientRect();
    const excel = document.querySelector(".nx-excel")!;
    const e = excel.getBoundingClientRect();
    const count = excel.closest(".hd-table-foot")?.querySelector(".hd-end")?.getBoundingClientRect();
    const over = [
      ...touches(corner, "[role=tab], .nx-plan, .hd-pagebar .nx-pick-face, .hd-pagebar label, .hd-pagebar button"),
      ...touches(excel, ".nx-foot-says, .hd-end, .hd-zoom, .nx-first > *, .nx-which > *, .nx-ring-button"),
    ];
    const lines: number[] = [];
    for (const e of document.querySelectorAll(".hd-toolbar :is(button, input, select)")) {
      const r = e.getBoundingClientRect();
      const middle = (r.top + r.bottom) / 2;
      if (r.width > 1 && !lines.some((l) => Math.abs(l - middle) < 14)) lines.push(middle);
    }
    return {
      end: Math.round(innerWidth - at.right),
      top: Math.round(at.top),
      over: over.map((o) => o.textContent),
      excel: count ? (Math.abs(e.top + e.height / 2 - count.top - count.height / 2) < 4 && e.left - count.right >= 0 && e.left - count.right < 24 ? "beside the number" : `${Math.round(e.left - count.right)} from the number`) : excel.closest(".nx-first, .nx-which") ? "at the end of the first line" : "elsewhere",
      sign: document.querySelector(".hd-pagebar .nx-story-sign")?.getBoundingClientRect().width ?? 44,
      whole: e.left >= 0 && e.right <= innerWidth && e.top >= 0 && e.bottom <= innerHeight,
      lines: lines.length,
    };
  });
const settled = async (page: Page) => {
  await expect(page.locator(".nx-excel")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
};

/** Each page is opened once and then drawn in all widths: a phone has one. */
for (const desk of [true, false])
  test.describe(desk ? "at a desk" : "on a phone", () => {
    test.use(desk ? {} : PHONE);
    for (const line of ["short", "full"] as const)
      test(`the corner stands at one place on every page, Export beside its number, and the filters on two lines at most; the line of the plan is ${line}`, async ({ page }) => {
        test.slow();
        if (line === "full") await says(page, "/api/data", EVERYTHING);
        const seen: Record<string, unknown> = {};
        for (const at of [...PAGES, ...(desk ? [FULL] : [])]) {
          await page.goto(at);
          await settled(page);
          if (line === "full") await expect(page.locator(".nx-plan")).toContainText("34 taken off");
          for (const width of desk ? [1280, 1440, 1920] : [390]) {
            if (desk) await page.setViewportSize({ width, height: 900 });
            const { lines, ...where } = await places(page);
            seen[`${width} ${at}`] = where;
            if (desk) expect({ at, width, lines: Math.min(lines, 2) }).toEqual({ at, width, lines });
            await inside(page);
          }
        }
        const one = (at: string) => ({ sign: 44, ...(desk ? { end: 20, top: 8 } : { end: 56, top: 4 }), over: [], whole: true, excel: /\/overview|\/plan\?open/.test(at) ? "at the end of the first line" : "beside the number" });
        expect(seen).toEqual(Object.fromEntries(Object.keys(seen).map((at) => [at, one(at)])));
        await wider(page);
        // In letters as wide as nobody has them the foot of a phone takes one line more.
        expect(await places(page)).toMatchObject({ ...one("/orders"), ...(!desk && { excel: expect.any(String) }) });
      });
  });

test("the corner lies on no words of a page without a bar of its own", async ({ page }) => {
  for (const at of ["/account", "/procurement/reply?supplier=Norrvik+Steel"]) {
    await page.goto(at);
    await expect(page.getByRole("heading").first()).toBeVisible();
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const [corner, first] = await page.evaluate(() => [document.querySelector(".nx-corner")!.getBoundingClientRect().bottom, document.querySelector(".nx-scroll > *")!.getBoundingClientRect().top]);
      expect(first).toBeGreaterThanOrEqual(corner!);
    }
  }
});

test("nothing that can be pressed is on paper", async ({ page }) => {
  for (const at of ["/orders", "/overview", "/plan?open=OM-0001|L", "/procurement"]) {
    await page.emulateMedia({ media: "screen" });
    await page.goto(at);
    await settled(page);
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".nx-excel")).toBeHidden();
    await expect(page.locator(".nx-corner")).toBeHidden();
  }
});

test.describe("rows that are cards", () => {
  test.use(PHONE);
  test("Export stays in sight under them", async ({ page }) => {
    await page.goto("/settings/activity");
    await settled(page);
    await expect(page.locator(".nx-excel")).toBeInViewport({ ratio: 1 });
  });
});

test.describe("the views of MO Readiness at 1280", () => {
  test.use({ viewport: { width: 1280, height: 720 } });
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
  test(`Material Explorer shows ${least} rows or more at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await says(page, "/api/materials", LIKE_A_PLANT);
    await page.goto("/materials?view=all");
    await settled(page);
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
