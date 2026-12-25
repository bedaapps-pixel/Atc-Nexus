/** Overview (T064, p17) in a browser: how it stands on each screen, light and dark, by keyboard, and on the way back. */
import { expect, type Page } from "@playwright/test";
import { readable, SCREENS, test } from "./made";
import { choose } from "./choose";

const cards = (page: Page) => page.locator(".nx-over-card");
const there = async (page: Page) => {
  await expect(cards(page).first()).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
};
/** Nothing of the page is cut, but a description that is whole in its title; many months move in the frame of their chart; and nothing is moved sideways. */
const whole = async (page: Page) =>
  expect(await page.evaluate(() => ({
    sideways: document.documentElement.scrollWidth > innerWidth,
    cut: [...document.querySelectorAll<HTMLElement>(".nx-over, .nx-over *")]
      .filter((e) => !e.closest(".hd-sr, .nx-one") && !e.matches(".nx-plot-frame") && getComputedStyle(e).display !== "inline" && e.scrollWidth > e.clientWidth + 1)
      .map((e) => `${e.tagName}.${e.className}: ${e.textContent!.slice(0, 40)}`),
    untitled: [...document.querySelectorAll<HTMLElement>(".nx-over .nx-one")].filter((e) => e.scrollWidth > e.clientWidth && e.title !== e.textContent).length,
  }))).toEqual({ sideways: false, cut: [], untitled: 0 });
const places = (page: Page) => page.locator(".nx-over > *").evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top)));

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const colorScheme of ["light", "dark"] as const)
      test(`stands whole and can be read, ${colorScheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        for (const at of ["/overview?made=", "/overview?months=1&group=-&all=1", "/overview?made=&from=2027-01&months=9", "/overview?made=one", "/overview?made=empty", "/overview?made=old,reads"]) {
          await page.goto(at);
          await there(page);
          await whole(page);
          await readable(page);
        }
      });
    test("has its cards and lists in their order", async ({ page }) => {
      await page.goto("/overview?made=");
      await there(page);
      const at = await cards(page).evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }));
      const rows = new Set(at.map(([, top]) => top)).size;
      expect(rows).toBe(name === "390" ? 3 : 1);
      if (name === "390") {
        // Cards in rows of two, then the chart, the suppliers, the materials.
        const heads = await page.locator(".nx-over h2").evaluateAll((all) => all.map((e) => [e.textContent!.replace(/\d+/, "#"), e.getBoundingClientRect().top] as const).sort((a, b) => a[1] - b[1]).map(([t]) => t));
        expect(heads).toEqual(["Orders", "Materials, each code and unit once", "Readiness of # orders", "Overdue suppliers", "Critical materials"]);
      }
      // No card ends above the one beside it, and those of a row fill the page.
      const boxes = await page.locator(".nx-over > :is(section, figure), .nx-over-card").evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top), foot: Math.round(r.bottom), right: Math.round(r.right) }; }));
      for (const row of new Set(boxes.map((b) => b.top))) {
        const beside = boxes.filter((b) => b.top === row);
        expect(new Set(beside.map((b) => b.foot)).size, `the cards at ${row}`).toBe(1);
        expect(Math.max(...beside.map((b) => b.right))).toBe(Math.max(...boxes.map((b) => b.right)));
      }
    });
    test("Back finds the page as it was left", async ({ page }) => {
      await page.goto("/overview?made=&months=3&group=Power+transformers");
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
  await page.goto("/overview?made=slow");
  await there(page);
  await page.getByRole("radio", { name: "December" }).click();
  await expect(page.locator(".nx-over[aria-busy=true][data-old]")).toBeVisible();
  await expect(cards(page)).toHaveCount(6);
  await expect(page.getByText(/^Orders: December 2026/)).toBeVisible();
  await expect(page.locator(".nx-over[aria-busy=true]")).toHaveCount(0);
});

test("a range of one's own: chosen, kept by a link and by Back", async ({ page }) => {
  await page.goto("/overview?made=");
  await there(page);
  await page.getByRole("radio", { name: "Own range" }).click();
  await choose(page.getByRole("combobox", { name: "First month" }), "From Jan 2027");
  await choose(page.getByRole("combobox", { name: "Last month" }), "To Mar 2027");
  await expect(page).toHaveURL(/from=2027-01&months=3/);
  await expect(page.getByText(/^January 2027 to March 2027\. /)).toBeVisible();
  const ready = cards(page).first();
  const n = (await ready.locator("strong").textContent())!;
  await ready.click();
  await expect(page.getByRole("combobox", { name: "Period" })).toHaveAttribute("value", "2027-01.3");
  await expect(page.locator(".nx-orders tbody tr, table tbody tr").first()).toBeVisible();
  await expect(page.getByText(new RegExp(`\\b${n} (of|orders)`)).first()).toBeVisible();
  await page.goBack();
  await there(page);
  await expect(page.getByRole("combobox", { name: "Last month" })).toHaveAttribute("value", /.+/);
  await expect(page).toHaveURL(/months=3/);
});

test("by keyboard alone: every figure is reached and named, and a bar says its share", async ({ page }) => {
  await page.goto("/overview?made=");
  await there(page);
  await page.getByRole("radio", { name: "6 months" }).focus();
  const met: string[] = [];
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const now = page.locator(":focus");
    if (!(await now.count())) break;
    const { said, ring } = await now.evaluate((e) => ({ said: (e.getAttribute("aria-label") ?? e.textContent ?? "").trim(), ring: ((c) => (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 1) || (e instanceof SVGElement && c.stroke !== "none" && parseFloat(c.strokeWidth) > 1))(getComputedStyle(e)) }));
    expect({ said, ring }).toEqual({ said: expect.stringMatching(/\S/), ring: true });
    if (/^Uncovered Shortage \d+$/.test(said)) await expect(page.getByRole("tooltip").first()).toContainText(/^\d+ of \d+ orders\. Something is covered by neither/);
    met.push(said);
  }
  const says = [/^Ready Now \d+ of \d+ open orders/, /^Purchase required \d+ materials/, /^Product group of this chart$/, /^Data Issue \d+$/, /^\d+ of them: Overdue Incoming — Delivery Date Unconfirmed$/, /^Orders that wait for the late lines of Norrvik Steel: \d+$/, /^Show all \d+$/];
  for (const what of says) expect(met.filter((m) => what.test(m)), String(what)).toHaveLength(1);
});
