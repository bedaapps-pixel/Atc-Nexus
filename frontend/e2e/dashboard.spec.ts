/** My dashboard (T132) in a browser: how it stands on each screen, light and dark, what a hand pulls, and that it can all be done without one. */
import { expect, type Page } from "@playwright/test";
import { readable, SCREENS, test } from "./made";
import { choose } from "./choose";

const AT = "/overview?view=mine&made=board";
const there = async (page: Page) => {
  await expect(page.locator(".nx-mine")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".nx-mine .hd-loading")).toHaveCount(0);
  await expect(page.locator(".nx-card, .nx-gallery li").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
};
/** A slicer that does not touch a card is named under its title, and takes nothing of it. */
const named = async (page: Page) =>
  expect(await page.locator(".nx-card-missed").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().top < e.closest("header")!.querySelector("h2")!.getBoundingClientRect().bottom - 1).length)).toBe(0);
/** Nothing is moved sideways or cut but a name that is whole in its title, and no card lies over another. */
const whole = async (page: Page) =>
  expect(await page.evaluate(() => {
    const boxes = [...document.querySelectorAll(".nx-card")].map((e) => e.getBoundingClientRect());
    return {
      sideways: document.documentElement.scrollWidth > innerWidth,
      over: boxes.filter((a, i) => boxes.some((b, k) => k > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)).length,
      out: [...document.querySelectorAll<HTMLElement>(".nx-card > *")].filter((e) => e.getBoundingClientRect().bottom > e.parentElement!.getBoundingClientRect().bottom + 1).map((e) => `${e.parentElement!.getAttribute("aria-label")}: ${e.className || e.tagName}`),
    };
  })).toEqual({ sideways: false, over: 0, out: [] });
/** The line under a drawing lies neither over it nor over what stands under the card's body. */
const clear = async (page: Page) =>
  expect(await page.locator(".nx-card .nx-where").evaluateAll((all) => all.filter((w) => {
    const line = w.getBoundingClientRect();
    const [drawn, foot] = [w.closest(".nx-plot")!.querySelector(".nx-plot-frame > svg")!, w.closest(".nx-card")!.querySelector("footer")].map((e) => e?.getBoundingClientRect());
    return line.height > 0 && (line.top < drawn!.bottom - 1 || (!!foot && line.bottom > foot.top + 1));
  }).length)).toBe(0);
const [STARTS, BELOW] = ["Orders by the month they start", "Materials below zero, week by week"] as const;
/** Nothing of the line under a drawing goes out of its card or lies over the next word, and the drawing keeps a height that can be read. */
const inOneLine = async (page: Page) =>
  expect(await page.locator(".nx-card .nx-where").evaluateAll((all) => all.map((w) => {
    const parts = [...w.querySelectorAll("li, b, .nx-where-ways > button")].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
    const card = w.closest(".nx-card")!.getBoundingClientRect();
    return {
      out: parts.filter((r) => r.right > card.right || r.left < card.left).length,
      over: parts.filter((a, i) => parts.some((b, k) => k > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)).length,
      low: w.closest(".nx-plot")!.querySelector(".nx-plot-frame")!.getBoundingClientRect().height < 90,
    };
  }))).toEqual([{ out: 0, over: 0, low: false }, { out: 0, over: 0, low: false }]);
const rows = (page: Page) => page.locator(".nx-row").evaluateAll((all) => all.map((r) => [...r.querySelectorAll<HTMLElement>("[data-card]")].map((c) => c.dataset.card)));

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const colorScheme of ["light", "dark"] as const)
      test(`stands whole and can be read, ${colorScheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        for (const at of ["/overview?view=mine&made=", AT, `${AT}&by-supplier=Norrvik+Steel&by-group=Power+transformers`, "/overview?view=mine&made=&of=2", "/overview?view=mine&made=board,empty"]) {
          await page.goto(at);
          await there(page);
          await whole(page);
          await named(page);
          await readable(page);
        }
        await page.goto(AT);
        await there(page);
        // Each step of the time has its room too, and says all of its words (A167).
        for (const name of [STARTS, BELOW])
          for (const into = page.getByRole("region", { name }).getByRole("button", { name: "Into this time" }); await into.isEnabled(); ) {
            const steps = page.getByRole("region", { name }).getByRole("group", { name: "Time in sight" }).locator("li");
            const before = await steps.count();
            await into.click();
            await expect(steps).toHaveCount(before + 1);
            await expect(page.locator(".nx-card [aria-busy]")).toHaveCount(0);
            await whole(page);
            await inOneLine(page);
          }
        await readable(page);
        await page.goto(AT);
        await there(page);
        await page.getByRole("button", { name: "Arrange" }).click();
        await whole(page);
        await readable(page);
      });
  });

test.describe("on a narrow page", () => {
  test.use({ viewport: { width: 740, height: 900 } });
  test("on paper no card lies over the next, and each keeps what it says", async ({ page }) => {
    for (const at of [AT, "/overview?view=mine&made=&of=2"]) {
      await page.goto(at);
      await there(page);
      await page.emulateMedia({ media: "print" });
      await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
      await whole(page);
      await clear(page);
      const cut = await page.locator(".nx-card svg").evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().bottom > e.closest(".nx-cell")!.getBoundingClientRect().bottom + 1).length);
      expect(cut, "drawings that go on under their card").toBe(0);
      await page.emulateMedia({ media: "screen" });
    }
  });
  test("the way from the start to the answer is a table where its names have no room beside each other", async ({ page }) => {
    const flow = page.locator('[data-card="o6"]');
    for (const [width, drawn] of [[390, false], [1440, true]] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/overview?view=mine&made=&of=2");
      await there(page);
      await flow.scrollIntoViewIfNeeded();
      await expect(flow.locator("table")).toHaveCount(drawn ? 0 : 1);
      await expect(flow.locator(".nx-flow-room")).toHaveCount(drawn ? 1 : 0);
      await expect(flow.getByRole("button", { name: "Show as a table" })).toHaveCount(drawn ? 1 : 0);
    }
    // The window is pulled while it is drawn: on the way nothing is drawn less than nothing wide (made.ts hears the browser complain).
    for (const width of [420, 1440, 390]) await page.setViewportSize({ width, height: 900 });
    await expect(flow.locator("table")).toHaveCount(1);
  });
});

test.describe("with a pointer", () => {
  test.use({ viewport: { width: 1920, height: 945 } });
  test.beforeEach(async ({ page }) => {
    await page.goto(AT);
    await there(page);
  });

  test("a card is pulled beside another, and Undo brings it back", async ({ page }) => {
    await page.getByRole("button", { name: "Arrange" }).click();
    const box = async (id: string) => (await page.locator(`[data-card="${id}"]`).boundingBox())!;
    const [from, to] = [await box("late"), await box("ready")];
    await page.mouse.move(from.x + 100, from.y + 22);
    await page.mouse.down();
    await page.mouse.move(to.x + 200, to.y + 60, { steps: 6 });
    await page.mouse.move(to.x + 20, to.y + 60, { steps: 3 });
    await expect(page.locator('[data-line="before"]')).toHaveCount(1);
    await page.mouse.up();
    expect((await rows(page)).slice(0, 2)).toEqual([["late", "ready", "short", "late_lines"], ["starts"]]);
    await page.getByRole("button", { name: "Undo" }).click();
    expect((await rows(page)).slice(0, 2)).toEqual([["ready", "short", "late_lines"], ["starts", "late"]]);
  });

  test("the line between two shares the width, the one under a row gives it its height, and a row stays full", async ({ page }) => {
    await page.getByRole("button", { name: "Arrange" }).click();
    const card = page.locator('[data-card="starts"]');
    const before = (await card.boundingBox())!;
    const pull = async (at: { x: number; y: number }, x: number, y: number) => {
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x + x, at.y + y, { steps: 5 });
      await page.mouse.up();
    };
    await pull({ x: before.x + before.width + 7, y: before.y + 150 }, -300, 0);
    const after = (await card.boundingBox())!;
    expect(Math.round(before.width - after.width)).toBeGreaterThan(200);
    await pull({ x: 1000, y: after.y + after.height + 7 }, 0, 80);
    expect(Math.round((await card.boundingBox())!.height - after.height)).toBe(80);
    const ends = await page.locator(".nx-row").evaluateAll((all) => all.map((r) => Math.round(r.getBoundingClientRect().right - r.lastElementChild!.previousElementSibling!.getBoundingClientRect().right)));
    expect(ends.every((x) => Math.abs(x) <= 1)).toBe(true);
  });

  test("in a low row the line under the drawing gives its room to it, and the keys still go into the time", async ({ page }) => {
    const card = page.getByRole("region", { name: STARTS });
    const line = card.getByRole("group", { name: "Time in sight" });
    await expect(line).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await card.getByRole("button", { name: `${STARTS}: more` }).click();
      await page.getByRole("menuitem", { name: "Lower row" }).click();
      await clear(page);
      await whole(page);
    }
    await expect(line).toBeHidden();
    // Lower than it can be read at it does not go: the drawing lies over nothing that stands under it.
    expect(await page.locator(".nx-card:has(.nx-plot)").evaluateAll((all) => all.filter((c) => c.querySelector(".nx-plot-frame > svg")!.getBoundingClientRect().bottom > c.querySelector("footer")!.getBoundingClientRect().top + 1).length)).toBe(0);
    const places = card.locator(".hd-hit");
    await places.nth(2).focus();
    await page.keyboard.press("+");
    await expect(places.first()).toHaveAttribute("aria-label", /^1–15 Dec: /);
    await page.keyboard.press("-");
    await expect(places.first()).toHaveAttribute("aria-label", /^Before Dec: /);
  });

  test("the wheel goes into the time of a card and out again, and nothing moves away from under it (A167)", async ({ page }) => {
    for (const [name, counts] of [[STARTS, [8, 8, 31]], [BELOW, [28]]] as const) {
      const card = page.getByRole("region", { name });
      const [steps, places] = [card.getByRole("group", { name: "Time in sight" }).locator("li"), card.locator(".hd-hit")];
      const whole_ = await places.count();
      const frame = card.locator(".nx-plot-frame");
      await frame.scrollIntoViewIfNeeded();
      const to = (await card.getByRole(name === STARTS ? "button" : "img", { name: name === STARTS ? /^Jan: / : /^14 Feb: / }).boundingBox())!;
      const [x, y] = [to.x + to.width / 2, to.y + to.height / 2];
      await page.mouse.move(x - 4, y);
      await page.mouse.move(x, y);
      const stands = () => frame.evaluate((f) => { const r = f.getBoundingClientRect(); return [r.top, r.height].map(Math.round); });
      const before = await stands();
      for (const [i, count] of counts.entries()) {
        await page.mouse.wheel(0, -100);
        await expect(steps).toHaveCount(i + 2);
        await expect(places).toHaveCount(count);
        expect(await stands()).toEqual(before);
        await page.waitForTimeout(350);
      }
      await steps.first().getByRole("button").click();
      await expect(places).toHaveCount(whole_);
    }
  });

  test("a slicer filters all of it, Back takes it away, and the choice is there again on the way back from another page", async ({ page }) => {
    await choose(page.getByRole("combobox", { name: "Product group" }), "Power transformers");
    await expect(page).toHaveURL(/by-group=Power/);
    await expect(page.getByText("Not by product group").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("region", { name: "Ready Now" }).getByRole("link").click();
    await expect(page).toHaveURL(/\/orders\?.*group=Power/);
    await page.goBack();
    await there(page);
    await expect(page).toHaveURL(/by-group=Power/);
  });

  test("on paper a chart and a ring keep a height that can be read", async ({ page }) => {
    const plot = page.locator('[data-card="starts"] .nx-plot svg').first();
    const high = async () => Math.round((await plot.boundingBox())!.height);
    expect(await high()).toBeGreaterThan(150);
    await page.emulateMedia({ media: "print" });
    await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
    expect(await high()).toBeGreaterThan(150);
    expect((await page.locator('[data-card="groups"] .nx-ring-of > svg').boundingBox())!.height).toBeGreaterThan(90); // a sheet is drawn smaller
    await whole(page);
    await clear(page);
  });

  test("the keyboard goes on from the card that came, and from the one beside it that is left", async ({ page }) => {
    await page.getByRole("button", { name: "Arrange" }).click();
    const on = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-card]")?.dataset.card);
    await page.getByRole("button", { name: "Take off “Uncovered Shortage”" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(on).toBe("late_lines");
    await page.getByRole("button", { name: /^Put in Uncovered Shortage/ }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "Uncovered Shortage" })).toBeFocused();
  });

  test("the last row takes what the window leaves", async ({ page }) => {
    // A table is no higher than its row, however many lines it has.
    const row = page.locator(".nx-row").last();
    await expect(row.locator("tbody tr").nth(5)).toBeVisible();
    expect(Math.round((await row.boundingBox())!.height)).toBe(360);
    await page.goto("/overview?view=mine&made=");
    await there(page);
    await page.getByRole("button", { name: /^Put in Orders by the month/ }).click();
    await expect(page.locator(".nx-card")).toHaveCount(1);
    await expect.poll(async () => { const b = (await page.locator(".nx-card").boundingBox())!; return Math.round(b.y + b.height); }).toBeGreaterThan(900);
  });
});
