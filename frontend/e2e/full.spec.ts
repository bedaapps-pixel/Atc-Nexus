/** The lists: their edges stand still while they are moved sideways, and each fills the window and comes back as it was. */
import { expect, type Page } from "@playwright/test";
import { inside, PHONE, readable, SCREENS, test } from "./made";
import { choose } from "./choose";

const box = (page: Page) => page.locator(".nx-list .hd-scroll");
const full = (page: Page) => page.getByRole("button", { name: "Full screen", exact: true });
const back = (page: Page) => page.getByRole("button", { name: "Normal size", exact: true });
/** The room that the list takes, against the window. */
const free = (page: Page) => page.locator(".nx-list").evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, innerWidth - r.right, innerHeight - r.bottom].map(Math.round); });
const FILLS = [0, 0, 0, 0];
const PAGES = ["/materials?view=all", "/materials?view=idle", "/plan", "/orders?view=all", "/shortages", "/procurement", "/reports", "/data/twice", "/settings"];

test("nothing at the edge of a list changes while it is moved, and it stays where the hand leaves it", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 945 });
  await page.goto("/materials?view=all&months=12");
  await expect(page.locator(".nx-list tbody th").first()).toBeVisible();
  const at = (await box(page).boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + 200);
  await page.evaluate(() => {
    const seen = new Set<string>();
    const [list, inner] = [document.querySelector(".nx-list")!, document.querySelector(".nx-list .hd-scroll")!];
    const look = () => {
      const heads = [...inner.querySelectorAll("thead tr:last-child > *")].map((h) => h.getBoundingClientRect().width);
      seen.add([getComputedStyle(list, "::after").inlineSize, getComputedStyle(inner).paddingInlineEnd, inner.clientWidth, inner.scrollWidth, ...heads].join(" "));
      document.body.dataset.seen = String(seen.size);
      requestAnimationFrame(look);
    };
    look();
  });
  let to = 0;
  for (const by of [37, 41, 130, 73, -55, 310]) {
    await page.mouse.wheel(by, 0);
    to += by;
    await expect.poll(() => box(page).evaluate((b) => b.scrollLeft)).toBe(to);
  }
  await page.waitForTimeout(500); // what pulled it back did so once it had come to rest
  expect(await box(page).evaluate((b) => b.scrollLeft)).toBe(to);
  expect(await page.evaluate(() => document.body.dataset.seen)).toBe("1");
  // The fade is painted, as high as the list, at the far edge and beside the columns that stay.
  const fades = await page.locator(".nx-list").evaluate((e) => ["::before", "::after"].map((of) => { const c = getComputedStyle(e, of); return [c.backgroundImage.startsWith("linear-gradient"), c.inlineSize, c.blockSize, c.pointerEvents]; }));
  const high = await box(page).evaluate((b) => `${b.clientHeight}px`);
  expect(fades).toEqual([[true, "40px", high, "none"], [true, "40px", high, "none"]]);
  // At its far end nothing is behind the edge any more, and nothing stands there.
  await box(page).evaluate((b) => (b.scrollLeft = 99_999));
  await expect(page.locator(".nx-list")).not.toHaveAttribute("data-more");
  await box(page).evaluate((b) => (b.scrollLeft = 0));
  await expect(page.locator(".nx-list")).not.toHaveAttribute("data-moved");
  // Nor over what stands there when no row fits.
  await expect(page.locator(".nx-list")).toHaveAttribute("data-more", "");
  await page.getByRole("searchbox").fill("nothing-is-called-this");
  await expect(page.getByText("No material fits")).toBeVisible();
  await expect(page.locator(".nx-list")).not.toHaveAttribute("data-more");
});

/** The tick of a row, or the arrow that unfolds it, and the name beside it, from the start of the list. */
const leads = (page: Page) =>
  box(page).evaluate((b) => {
    const from = b.getBoundingClientRect().left + b.clientLeft;
    const rows = [b.querySelector("thead tr:last-child")!, ...[...b.querySelectorAll("tbody tr")].filter((r) => r.querySelector(":scope > .hd-lead")).slice(0, 5)];
    return rows.map((r) => [r.querySelector(".hd-lead")!, r.querySelector("[data-pin]:not(.hd-lead)")!].map((c) => Math.round(c.getBoundingClientRect().left - from)));
  });
for (const [name, viewport, zoom] of [["1440", { width: 1440, height: 900 }, 1], ["1024 and drawn larger", { width: 1024, height: 768 }, 2], ["700", { width: 700, height: 900 }, 0]] as const)
  test(`the tick of a row stays beside its name when the list is moved, ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    for (const at of ["/materials", "/orders", "/shortages", "/reports/requirements"]) {
      await page.goto(at);
      await expect(page.locator(".nx-list tbody .hd-lead").first(), at).toBeVisible();
      for (let i = 0; i < zoom; i++) await page.getByRole("button", { name: "Larger", exact: true }).click();
      const before = await leads(page);
      for (const [lead] of before) expect(lead, at).toBe(0);
      const by = await box(page).evaluate((b) => ((b.scrollLeft = 300), b.scrollLeft));
      if (!by) continue; // it fits as it is
      await expect(page.locator(".nx-list"), at).toHaveAttribute("data-moved", "");
      for (const [lead, pin] of await leads(page)) {
        expect(lead, at).toBe(0);
        expect(pin, at).toBeGreaterThan(20);
      }
      // Nothing lies over it: it is what the pointer finds there, in the head and in a row, and it can be pressed.
      const press = page.locator(".nx-list tbody .hd-lead :is(input, button)").first();
      expect(await page.locator(".nx-list :is(thead tr:last-child, tbody tr) .hd-lead").evaluateAll((all) => all.slice(0, 4).filter((c) => { const r = c.getBoundingClientRect(); return !c.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }).length), at).toBe(0);
      // And the fade of what lies under the columns that stay begins where they end.
      const fade = await page.locator(".nx-list").evaluate((e) => {
        const [first] = e.querySelectorAll("tbody tr:has([data-pin])");
        const stay = [...first!.querySelectorAll("[data-pin]:not(.hd-lead)")].slice(0, e.hasAttribute("data-one") ? 1 : undefined);
        return Math.abs(stay.at(-1)!.getBoundingClientRect().right - e.getBoundingClientRect().left - parseFloat(getComputedStyle(e, "::before").insetInlineStart));
      });
      expect(fade, at).toBeLessThanOrEqual(1);
      await press.click();
      if (at.startsWith("/reports")) {
        await expect(press, at).toHaveAttribute("aria-expanded", "true");
        // What it unfolds is in sight, whole, wherever the list was moved to.
        const [under, room] = [(await page.locator(".hd-expanded .nx-from").boundingBox())!, (await box(page).boundingBox())!];
        expect(under.x, at).toBeGreaterThanOrEqual(room.x + (await leads(page))[1]![1]!);
        expect(under.x + under.width, at).toBeLessThanOrEqual(room.x + room.width + 1);
      } else await expect(press, at).toBeChecked();
      expect(await box(page).evaluate((b) => b.scrollLeft), at).toBe(by);
    }
  });

for (const screen of SCREENS)
  test.describe(screen.name, () => {
    test.use(screen.of);
    test("every list fills the window, and Escape or the button brings it back", async ({ page }) => {
      for (const at of PAGES) {
        await page.goto(at);
        await expect(page.locator(".nx-list tbody tr, .nx-list li, .nx-list .hd-empty").first(), at).toBeVisible();
        const before = await free(page);
        await full(page).click();
        await expect(back(page)).toBeFocused();
        expect(await free(page), at).toEqual(FILLS);
        await inside(page);
        await page.keyboard.press("Escape");
        await expect(full(page)).toBeFocused();
        expect(await free(page), at).toEqual(before);
        await full(page).click();
        await back(page).click();
        expect(await free(page), at).toEqual(before);
      }
    });
  });

for (const theme of ["light", "dark"] as const)
  test(`can be read over the whole window, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/materials?view=all");
    await full(page).click();
    await expect(page.locator(".nx-list tbody th").first()).toBeVisible();
    await readable(page);
  });

test("keeps the search, the order, the place, the ticks and the panel, and Escape closes the panel first", async ({ page }) => {
  await page.goto("/orders?view=all&q=ITEM");
  const list = page.locator(".nx-list");
  await list.getByRole("button", { name: "Start", exact: true }).click();
  await list.getByRole("button", { name: "Start", exact: true }).click();
  await list.locator("tbody input[type=checkbox]").first().check();
  await box(page).evaluate((b) => b.scrollTo(0, 900));
  const now = async () => ({
    down: await box(page).evaluate((b) => b.scrollTop),
    sorted: await list.locator("th[aria-sort=descending]").innerText(),
    chosen: await page.locator(".hd-bulk strong").innerText(),
    address: page.url(),
  });
  await expect.poll(async () => (await now()).down).toBeGreaterThan(800);
  const before = await now();
  await full(page).click();
  await expect(page.getByRole("searchbox")).toHaveValue("ITEM");
  expect(await now()).toEqual(before);
  await list.locator("tbody th button").nth(16).click(); // one in sight: twelve are drawn above it
  const panel = page.getByRole("complementary");
  await expect(panel).toBeVisible();
  await expect(back(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(back(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(full(page)).toBeVisible();
  expect(await now()).toEqual(before);
});

test("Escape empties the search and closes a menu before it leaves the window, and another page has its frame", async ({ page }) => {
  await page.goto("/materials?view=all");
  await full(page).click();
  await page.getByRole("searchbox").fill("OM");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await expect(back(page)).toBeVisible();
  await page.getByRole("button", { name: "Columns", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".hd-float")).toHaveCount(0);
  await expect(back(page)).toBeVisible();
  // The search of all pages leads to another one, which stands in its frame.
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog").getByRole("option", { name: "Overview" }).click();
  await expect(page.locator(".nx-band")).toBeVisible();
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await page.goBack();
  await expect(full(page)).toBeVisible();
});

test("fills the window also while it is read anew or cannot be read, and is on paper as before", async ({ page }) => {
  await page.goto("/materials?view=all");
  await expect(page.locator(".nx-list tbody th").first()).toBeVisible();
  await page.emulateMedia({ media: "print" });
  const drawn = () => page.evaluate(() => [...document.querySelectorAll(".nx-paper, .nx-list, .nx-list table")].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); }));
  const before = await drawn();
  await page.emulateMedia({ media: null });
  await full(page).click();
  await page.emulateMedia({ media: "print" });
  expect(await drawn()).toEqual(before);
  await page.emulateMedia({ media: null });
  await page.evaluate(() => (window.fetch = () => Promise.reject(new TypeError("no network"))));
  await choose(page.getByRole("combobox", { name: "Cut the months" }), "By week");
  await expect(page.getByText("The materials could not be read")).toBeVisible();
  await expect(back(page)).toBeVisible();
  expect(await free(page)).toEqual(FILLS);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("navigation").first()).toBeVisible();
});

test.describe("on a phone", () => {
  test.use(PHONE);
  test("shows more rows of the list than beside its bars", async ({ page }) => {
    await page.goto("/orders?view=all");
    await expect(page.locator(".nx-list tbody th").first()).toBeVisible();
    const high = () => box(page).evaluate((b) => b.clientHeight);
    const before = await high();
    await full(page).tap();
    await expect(back(page)).toBeVisible();
    expect(await high()).toBeGreaterThan(before + 150);
  });
});
