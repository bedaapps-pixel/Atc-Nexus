/** The rows over dates (T140, T141) in a browser: the timeline of MO Readiness and the map of Material Explorer, read, moved and pressed with a mouse, the keys and fingers, light, dark, on a phone and on paper. */
import { expect, type Page } from "@playwright/test";
import { BAR, inside, PHONE, readable, test, wider } from "./made";

const TIMELINE = "/orders?view=all&show=timeline";
const MAP = "/materials?view=all&show=map&by=week";
const grid = (page: Page) => page.getByRole("grid");
const open = async (page: Page, path: string) => {
  await page.goto(path);
  await expect(grid(page).getByRole("rowheader").first()).toBeVisible();
  if (path.includes("timeline")) await expect(page.locator(".nx-undated, .nx-comes").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
};
/** Words that run into each other, are cut by what holds them, or stand under a mark that is no part of them. A name may end in “…”. */
const muddled = (page: Page) =>
  grid(page).evaluate((g) => {
    const out: string[] = [];
    const seen = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
    const wide = (e: Node) => { const line = document.createRange(); line.selectNodeContents(e); return line.getBoundingClientRect(); };
    const head = g.querySelector(".nx-dates-head")!;
    for (const of of [".nx-dates-month > b", ".nx-dates-cut > span:first-child:not(.nx-dates-short)", ".nx-dates-short > b"]) {
      const all = [...head.querySelectorAll(of)].filter(seen).map((e) => ({ e, r: wide(e) })).sort((a, b) => a.r.left - b.r.left);
      all.forEach(({ e, r }, i) => { const next = all[i + 1]; if (next && r.right > next.r.left - 1) out.push(`“${e.textContent}” runs into “${next.e.textContent}”`); });
    }
    for (const e of g.querySelectorAll<HTMLElement>(".nx-undated, .nx-far, .nx-square button, .nx-comes span, .nx-dates-head [role=columnheader]:not(.nx-dates-axis, .nx-dates-cut)")) {
      const words = [e, ...e.children].filter((c) => !c.classList.contains("hd-sr")).flatMap((c) => [...c.childNodes]).filter((n) => n instanceof Text).map(wide);
      const { left, right } = e.getBoundingClientRect();
      if (seen(e) && words.some((w) => w.width && (w.left < left - 0.5 || w.right > right + 0.5))) out.push(`“${e.textContent}” is cut`);
    }
    for (const box of g.querySelectorAll(".nx-dates-body .nx-dates-none")) {
      const { left, right, top, bottom } = box.getBoundingClientRect();
      for (const e of box.children) { const r = e.getBoundingClientRect(); if (r.left < left || r.right > right + 0.5 || r.top < top - 0.5 || r.bottom > bottom + 0.5) out.push(`“${box.textContent}” has no room`); }
    }
    return [...new Set(out)];
  });

for (const theme of ["light", "dark"] as const)
  for (const width of [1920, 1440 - BAR, 1280 - BAR, 390, 360])
    test(`everything stands clear on ${width}, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize({ width, height: 900 });
      for (const at of [TIMELINE, `${TIMELINE}&months=12`, `${TIMELINE}&near=2027-01.2.week`, `${TIMELINE}&near=2027-01.1.day`, MAP, `${MAP}&months=12`, "/materials?view=all&show=map&by=month"]) {
        await open(page, at);
        await wider(page);
        await expect.poll(() => muddled(page), { message: at, timeout: 4000 }).toEqual([]);
        await inside(page);
        if (width === 1440 - BAR || width === 390) await readable(page, "main");
      }
    });

for (const text of ["large", "larger"])
  test(`everything grows with ${text} letters`, async ({ page }) => {
    await page.addInitScript((text) => localStorage.setItem("hadi.size", JSON.stringify({ text, room: "comfortable" })), text);
    for (const [width, at] of [[1440 - BAR, TIMELINE], [1440 - BAR, MAP], [390, TIMELINE], [390, MAP]] as const) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, at);
      await expect(page.locator(`html[data-text="${text}"]`)).toHaveCount(1);
      await expect.poll(() => muddled(page), { message: `${at} on ${width}`, timeout: 4000 }).toEqual([]);
      const cut = await grid(page).locator(".nx-dates-body .nx-dates-name > button").evaluateAll((all) => all.filter((e) => e.scrollHeight > e.clientHeight + 1).length);
      expect(cut, "two lines of a name fit in their row").toBe(0);
      await inside(page);
    }
  });

test("the rows move under the dates, and Back finds the row where it was left", async ({ page }) => {
  await open(page, TIMELINE);
  const many = Number(await grid(page).getAttribute("aria-rowcount")) - 1;
  const drawn = await grid(page).locator("[data-row]").count();
  expect(drawn).toBeLessThan(60); // only what is in sight, and a few more
  expect(many).toBeGreaterThan(drawn);
  await grid(page).evaluate((g) => (g.scrollTop = 46 * 40));
  const row = grid(page).locator('[data-row="41"]');
  await expect(row).toBeInViewport();
  const name = await row.locator("strong").innerText();
  await row.getByRole("rowheader").click();
  const panel = page.getByRole("complementary");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText(name);
  await page.goBack();
  await expect(panel).toBeHidden();
  await expect(row).toBeInViewport();
  await expect(row.locator("strong")).toHaveText(name);
  // From another page too, and with the panel open.
  await row.getByRole("rowheader").click();
  await expect(panel).toBeVisible();
  await page.getByRole("link", { name: "Overview" }).first().click();
  await expect(grid(page)).toHaveCount(0);
  await page.goBack();
  await expect(row).toBeInViewport();
});

test("into the time with something said of a mark: it goes, the page stands, and the keys go on from there", async ({ page }) => {
  const faults: string[] = [];
  page.on("pageerror", (e) => faults.push(e.message));
  const tip = page.locator(".nx-dates-tip");
  // The made-up server has one answer for every cut of the map, so there it is one step in and out.
  for (const [at, keys] of [[`${TIMELINE}&months=12`, "++--"], ["/materials?view=all&show=map&by=month&months=12", "+-"]] as const) {
    await open(page, at);
    // The last mark of the fullest row is the first that another cut does not have.
    await expect(grid(page).locator(".nx-dates-axis [data-mark]").first()).toBeVisible();
    const full = await grid(page).locator("[data-row]").evaluateAll((rows) => rows.reduce((a, b) => (b.querySelectorAll("[data-mark]").length > a.querySelectorAll("[data-mark]").length ? b : a)).getAttribute("data-row"));
    await grid(page).locator(`[data-row="${full}"] .nx-dates-axis [data-mark]`).last().focus();
    await expect(tip).toBeVisible();
    for (const [i, key] of [...keys].entries()) {
      await page.keyboard.press(key);
      await expect(page).toHaveURL(i < keys.length - 1 ? /near=/ : /^((?!near=).)*$/);
      // The step is drawn, not only in the address: a key before that would count from the step that was left.
      const steps = 1 + [...keys.slice(0, i + 1)].reduce((sum, k) => sum + (k === "+" ? 1 : -1), 0);
      await expect(page.locator(".nx-where li")).toHaveCount(steps);
      await expect(page.locator(".nx-dated[aria-busy]")).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest("[data-row]")), { message: `${at} after ${key}` }).toBe(true);
      await page.waitForTimeout(350); // a step rests before the next
    }
  }
  expect(faults).toEqual([]);
});

test("the button goes into the months in sight, not into the first of all", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/materials?view=all&show=map&by=month&months=12");
  await grid(page).evaluate((g) => (g.scrollLeft = g.scrollWidth));
  const month = await grid(page).evaluate((g) => {
    const from = g.getBoundingClientRect().left + g.querySelector(".nx-dates-name")!.getBoundingClientRect().width;
    const all = [...g.querySelectorAll<HTMLElement>(".nx-dates-cut")];
    return all.findIndex((e) => e.getBoundingClientRect().right > from + 2);
  });
  expect(month).toBeGreaterThan(1);
  await page.getByRole("button", { name: /^Into this time/ }).first().click();
  await expect(page).toHaveURL(/near=/);
  const [year, first] = /near=(\d+)-(\d+)/.exec(page.url())!.slice(1).map(Number);
  expect(year! * 12 + first!, "later than December 2026, with which it begins").toBeGreaterThan(2026 * 12 + 12);
});

test("the wheel over the dates goes into the time and out, and over the rows it moves them", async ({ page }) => {
  await open(page, TIMELINE);
  const head = page.locator(".nx-dates-head");
  const { x, y, width } = (await head.boundingBox())!;
  await page.mouse.move(x + width / 2, y + 12);
  await page.mouse.move(x + width / 2 + 4, y + 14);
  await page.mouse.wheel(0, -240);
  await expect(page).toHaveURL(/near=/);
  await page.waitForTimeout(400); // one turn of a wheel is one step: it rests before the next
  await page.mouse.move(x + width / 2, y + 12);
  await page.mouse.wheel(0, 240);
  await expect(page).not.toHaveURL(/near=/);
  await page.mouse.move(x + width / 2, y + 300);
  await page.mouse.move(x + width / 2 + 4, y + 304);
  await page.mouse.wheel(0, 240);
  await expect.poll(() => grid(page).evaluate((g) => g.scrollTop)).toBeGreaterThan(100);
  await expect(page).not.toHaveURL(/near=/);
});

test("the keys reach every row and mark, and what is said of it goes with Esc", async ({ page }) => {
  await open(page, TIMELINE);
  await grid(page).locator('[data-row="0"] [data-stop]').first().focus();
  await page.keyboard.press("ArrowDown");
  const tip = page.locator(".nx-dates-tip");
  await expect(tip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tip).toBeHidden();
  // What the keys move into sight is spoken of too, and it stands clear of the dates on top.
  for (let i = 0; i < 25; i++) await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(100);
  await expect(tip).toBeVisible();
  for (let i = 0; i < 22; i++) await page.keyboard.press("ArrowUp");
  await expect(tip).toBeVisible();
  const [head, on] = await page.evaluate(() => [document.querySelector(".nx-dates-head")!, document.activeElement!].map((e) => e.getBoundingClientRect()).map((r) => ({ top: r.top, bottom: r.bottom })));
  expect(on!.top).toBeGreaterThanOrEqual(head!.bottom - 1);
  await page.keyboard.press("Control+End");
  const last = Number(await grid(page).getAttribute("aria-rowcount")) - 2;
  await expect(grid(page).locator(`[data-row="${last}"]`)).toBeInViewport();
  expect(await page.evaluate((last) => document.activeElement?.closest("[data-row]")?.getAttribute("data-row") === String(last), last)).toBe(true);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("complementary")).toBeVisible();
});

test("next and previous in the panel go through the rows as they stand here, and the row comes along", async ({ page }) => {
  for (const at of [TIMELINE, MAP]) {
    await open(page, at);
    const row = (n: number) => grid(page).locator(`[data-row="${n}"]`);
    await row(1).getByRole("rowheader").click();
    const panel = page.getByRole("complementary");
    await expect(panel).toBeVisible();
    const last = Math.min(29, Number(await grid(page).getAttribute("aria-rowcount")) - 2);
    for (let i = 2; i <= last; i++) {
      await panel.locator(".nx-steps button").last().click();
      await expect(row(i)).toHaveAttribute("aria-selected", "true");
    }
    // From its top to its foot; the panel leaves less room than the dates are wide.
    await expect.poll(async () => {
      const [r, g, h] = await Promise.all([row(last), grid(page), page.locator(".nx-dates-head")].map((x) => x.boundingBox()));
      return r!.y >= h!.y + h!.height - 1 && r!.y + r!.height <= g!.y + g!.height + 1;
    }).toBe(true);
    await panel.locator(".nx-steps button").last().press("Escape");
    await expect(panel).toBeHidden();
    await page.waitForTimeout(400); // and it stays there: Back looks for what was pressed a moment later
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest("[data-row]")?.getAttribute("data-row"))).toBe(String(last));
  }
});

test("a square of the map says its figures and opens what makes them", async ({ page }) => {
  await open(page, MAP);
  const red = grid(page).locator('[data-level^="less"]').first();
  await red.hover();
  await expect(page.locator(".nx-dates-tip")).toContainText("Balance");
  const said = /Balance (−[\d.,]+) (\S+)/.exec((await red.getAttribute("aria-label"))!)!;
  await expect(page.locator(".nx-dates-tip")).toContainText(`${said[1]} ${said[2]}`);
  await red.click();
  await expect(page.getByRole("complementary").locator(".hd-sum").first()).toContainText(said[1]!);
});

test("it fills the screen, and stays the same rows", async ({ page }) => {
  await open(page, TIMELINE);
  await page.getByRole("button", { name: /full screen/i }).click();
  await expect.poll(async () => (await grid(page).boundingBox())!.width).toBeGreaterThan(1430);
  await inside(page);
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await grid(page).boundingBox())!.width).toBeLessThan(1400);
});

for (const [at, name] of [[TIMELINE, "the timeline"], [MAP, "the map"]] as const)
  test(`${name} is printed with every row, in its colours, and nothing beside the paper`, async ({ page }) => {
    await open(page, at);
    const many = Number(await grid(page).getAttribute("aria-rowcount")) - 1;
    await expect(page.locator(".nx-dates-unread")).toHaveCount(0); // the deliveries of the orders out of sight are there too
    await page.emulateMedia({ media: "print" });
    await page.setViewportSize({ width: 1047, height: 740 }); // A4 on its side
    await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
    await expect(grid(page).locator("[data-row]")).toHaveCount(many);
    const tops = await grid(page).locator("[data-row]").evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).map(({ top, bottom }) => [top, bottom]));
    tops.forEach(([top], i) => { if (i) expect(top!).toBeGreaterThanOrEqual(tops[i - 1]![1]! - 0.5); });
    await inside(page);
    if (at === TIMELINE) expect(await grid(page).locator('[data-row]:nth-last-child(-n + 150) .nx-comes').count()).toBeGreaterThan(5);
    await page.emulateMedia({ media: "screen" });
    await page.evaluate(() => dispatchEvent(new Event("afterprint")));
    if (at === MAP) return; // so few materials are in sight all at once
    await expect.poll(() => grid(page).locator("[data-row]").count()).toBeLessThan(many);
  });

test.describe("on a phone", () => {
  test.use(PHONE);
  for (const at of [TIMELINE, MAP])
    test(`a finger moves the rows, and a press opens one, at ${at}`, async ({ page }) => {
      await open(page, at);
      await inside(page);
      const name = grid(page).locator('[data-row="1"]').getByRole("rowheader");
      const { height } = (await name.boundingBox())!;
      expect(height).toBeGreaterThanOrEqual(44);
      await name.tap();
      await expect(page.getByRole("complementary").or(page.getByRole("dialog")).first()).toBeVisible();
    });
});

test("a delivery after the days in sight says whether it is late, and a strip is as long as its days", async ({ page }) => {
  await open(page, TIMELINE);
  const strips = await grid(page).locator(".nx-span").evaluateAll((all) => all.map((e) => [e.getBoundingClientRect().width, (parseFloat((e as HTMLElement).style.inlineSize || (e as HTMLElement).style.width) / 100) * e.parentElement!.getBoundingClientRect().width] as const));
  for (const [drawn, days] of strips) if (Number.isFinite(days)) expect(drawn).toBeLessThanOrEqual(Math.max(5, days + 1));
  await open(page, `${TIMELINE}&near=2026-12.1.day`);
  const far = grid(page).locator(".nx-far:has(.nx-far-dot)");
  await expect(far.first()).toBeVisible();
  await expect(grid(page).locator(".nx-far-dot[data-late]").first()).toBeVisible();
  for (const b of await far.all()) {
    const says = (await b.getAttribute("aria-label"))!;
    expect(await b.locator(".nx-far-dot[data-late]").count(), says).toBe(/^Comes too late|too late/i.test(says) ? 1 : 0);
  }
});
