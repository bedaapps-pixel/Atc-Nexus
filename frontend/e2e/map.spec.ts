/** The map of an order and two of a kind side by side (T131), in a browser: whole on each screen, light and dark, by keyboard, with long codes and wide letters. */
import { expect, type Page } from "@playwright/test";
import { inside, PHONE, readable, SCREENS, test, wider } from "./made";

const MAPS = ["/orders/map?of=P/MO/26373", "/orders/map?of=P/MO/26559", "/orders/map?of=P/MO/26067", "/orders/map?of=P/MO/26445", "/orders/map?of=P/MO/26301", "/orders/map?of=P/MO/26373&open=material:CP-1206%7CKG"];
const PAIRS = ["/orders/compare?a=P/MO/26373&b=P/MO/26559", "/materials/compare?a=BM-0170%7CPC&b=BL-0010%7CPC", "/procurement/compare?a=supplier:Hexley+Gauges&b=supplier:Amberline+Bushings"];
const there = async (page: Page) => {
  await expect(page.locator("main .nx-over-box").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("main .hd-loading")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
};
/** Nothing is cut but what is whole in its title or can be moved, and no piece, line of words or button lies over another. */
const whole = async (page: Page, at: string) => {
  await inside(page);
  expect(await page.evaluate(() => {
    const own = [...document.querySelectorAll<HTMLElement>(".nx-map-page *, .nx-vs-page *")].filter((e) => !e.closest(".hd-sr, svg, .hd-scroll, .nx-plot") && e.offsetParent);
    const cut = own.filter((e) => getComputedStyle(e).display !== "inline" && !["auto", "scroll"].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1 && e.title !== e.textContent && !e.querySelector("[title]") && !e.closest(".nx-pick")).map((e) => `${e.tagName}.${e.className} cuts ${e.textContent!.slice(0, 50)}`);
    /** What of it is in sight: the drawing of a deep order moves in its frame. */
    const seen = (e: HTMLElement) => {
      const [r, room] = [e.getBoundingClientRect(), e.closest(".nx-map-room, .hd-scroll, .nx-lines")?.getBoundingClientRect()];
      return !room ? r : { left: Math.max(r.left, room.left), right: Math.min(r.right, room.right), top: Math.max(r.top, room.top), bottom: Math.min(r.bottom, room.bottom) };
    };
    const pieces = [...document.querySelectorAll<HTMLElement>(".nx-piece, .nx-over-box, .nx-vs-facts tbody td, .nx-vs-facts tbody th, .nx-vs-hints button")].filter((e) => e.offsetParent).map((e) => ({ e, r: seen(e) }));
    const over = pieces.flatMap(({ e, r }, i) => pieces.slice(i + 1).filter(({ e: f, r: q }) => !e.contains(f) && !f.contains(e) && r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1).map(({ e: f }) => `${e.textContent!.slice(0, 30)} over ${f.textContent!.slice(0, 30)}`));
    return { cut, over };
  }), at).toEqual({ cut: [], over: [] });
};

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const colorScheme of ["light", "dark"] as const)
      test(`stand whole and can be read, ${colorScheme}`, async ({ page }) => {
        test.slow(); // nine pages in one
        await page.emulateMedia({ colorScheme });
        for (const at of [...MAPS, ...PAIRS]) {
          await page.goto(at);
          await there(page);
          await whole(page, at);
          await readable(page);
        }
        await page.goto(MAPS[0]!);
        await there(page);
        if (name !== "390") expect(await page.locator(".nx-map-room").evaluate((e) => e.scrollWidth - e.clientWidth), "the order itself is in sight").toBeLessThanOrEqual(0);
        for (const at of [MAPS[1]!, ...PAIRS]) {
          await page.goto(at);
          await there(page);
          await wider(page);
          await whole(page, `${at} in wide letters`);
        }
      });
    test("those beside each other end together", async ({ page }) => {
      test.skip(name === "390", "a phone has them under each other");
      for (const at of [...MAPS, ...PAIRS]) {
        await page.goto(at);
        await there(page);
        const boxes = await page.locator(".nx-map-main > .nx-over-box, .nx-vs-two > *").evaluateAll((all) => all.map((e) => ({ top: Math.round(e.getBoundingClientRect().top), foot: Math.round(e.getBoundingClientRect().bottom) })));
        expect(boxes.length, at).toBeGreaterThanOrEqual(2);
        for (const b of boxes) for (const c of boxes) if (b.top === c.top) expect(b.foot, at).toBe(c.foot);
      }
    });
  });

test("a piece is pressed from the keyboard, says what to do, and Escape gives the place back", async ({ page }) => {
  await page.goto(MAPS[0]!);
  await there(page);
  const piece = page.locator('.nx-piece[data-is="who"]').first();
  const name = (await piece.locator("b").textContent())!;
  await piece.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".nx-map-side h2")).toHaveText(name);
  await expect(page.locator(".nx-map-side h2")).toBeFocused();
  await expect(page).toHaveURL(/open=/);
  await page.keyboard.press("Escape");
  await expect(page.locator(".nx-map-side h2")).toHaveText("What to do");
  await expect(page).not.toHaveURL(/open=/);
  await expect(piece).toBeFocused();
});

test("two ticked orders are compared, and Back finds the list", async ({ page }) => {
  await page.goto("/orders?view=all");
  await expect(page.locator("tbody tr").nth(3)).toBeVisible();
  const ticks = page.locator("tbody input[type=checkbox]");
  await ticks.nth(0).check();
  await expect(page.getByRole("link", { name: "Compare the two" })).toHaveCount(0);
  await ticks.nth(1).check();
  await page.getByRole("link", { name: "Compare the two" }).click();
  await there(page);
  await expect(page).toHaveURL(/\/orders\/compare\?.*a=.+&b=.+/);
  await page.goBack();
  await expect(page.locator("tbody tr").nth(3)).toBeVisible();
});

test("the panel of an order leads to its map, and the map to the order of a part", async ({ page }) => {
  await page.goto("/orders?view=all&open=P/MO/26373");
  await page.getByRole("link", { name: "See it as a map" }).click();
  await there(page);
  await page.locator('.nx-piece[data-is="part"]').first().click();
  await page.getByRole("link", { name: "Draw this order" }).click();
  await expect(page).not.toHaveURL(/26373/);
  await there(page);
  await page.goBack();
  await expect(page).toHaveURL(/26373/);
});

test.describe("on a phone", () => {
  test.use(PHONE);
  test("whatever can be pressed is large enough for a finger", async ({ page }) => {
    for (const at of [MAPS[0]!, ...PAIRS]) {
      await page.goto(at);
      await there(page);
      expect(await page.locator("main :is(button, .nx-map-ways a, .nx-vs-ways a, .nx-up)").evaluateAll((all) => all.filter((e) => (e as HTMLElement).offsetParent && !e.closest(".nx-plot")).filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => `${e.textContent}: ${Math.round(e.getBoundingClientRect().height)}`)), at).toEqual([]);
    }
  });
});
test.describe("on a phone, the tables", () => {
  test.use(PHONE);
  test("cut no word into letters", async ({ page }) => {
    for (const at of [MAPS[0]!, ...PAIRS]) {
      await page.goto(at);
      await there(page);
      const table = page.locator(".nx-map-main").getByRole("button", { name: "Show as a table" });
      if (await table.count()) await table.click();
      expect(await page.locator("main :is(.nx-map-rows, .nx-vs-long) :is(td, th)").evaluateAll((all) => all.filter((e) => (e as HTMLElement).offsetParent && e.textContent!.trim().length > 8).filter((e) => e.getBoundingClientRect().width < 70).map((e) => `${e.textContent}: ${Math.round(e.getBoundingClientRect().width)}`)), at).toEqual([]);
    }
  });
});
test("the drawing gets shorter again when what is in stock is put together, and when the window does", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(MAPS[0]!);
  await there(page);
  const high = () => page.locator(".nx-map").evaluate((e) => (e as HTMLElement).offsetHeight);
  const before = await high();
  await page.setViewportSize({ width: 1440, height: 1300 });
  await expect.poll(high).toBeGreaterThan(before + 300);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(high).toBe(before);
  const rest = page.locator('.nx-piece[data-is="rest"]');
  if (await rest.count()) {
    await rest.click();
    await page.getByRole("button", { name: "Put those in stock together" }).click();
    await expect.poll(high).toBe(before);
  }
});
test("stands still for whoever asks for less movement", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(MAPS[1]!);
  await there(page);
  expect(await page.evaluate(() => document.getAnimations().filter((a) => (a.effect as KeyframeEffect).target?.closest(".nx-map-page")).length)).toBe(0);
});
