/** What a person sets for themselves: how wide the panel and the columns are, which columns there are, and from one row to the next without closing the panel. */
import { expect, type Page } from "@playwright/test";
import { inside, PHONE, readable, test } from "./made";

const OPEN = "/orders?view=all&open=P/MO/26003";
const panel = (page: Page) => page.getByRole("complementary").last();
const grip = (page: Page) => page.getByRole("separator", { name: "Width of the panel" });
const wide = (page: Page) => page.locator(".hd-panel").evaluate((e) => Math.round(e.getBoundingClientRect().width));
const next = (page: Page) => page.getByRole("button", { name: "Next in the list" });
const previous = (page: Page) => page.getByRole("button", { name: "Previous in the list" });
const place = (page: Page) => page.locator(".nx-steps [role=status]");
const box = (page: Page) => page.locator(".nx-list .hd-scroll");
/** The open row, whole between the headings and the foot of its list. */
const openRowIsSeen = (page: Page) =>
  expect(async () => {
    const [row, list, head] = [(await page.locator(".nx-list tr[data-open]").boundingBox())!, (await box(page).boundingBox())!, (await page.locator(".nx-list thead").first().boundingBox())!];
    expect(row.y).toBeGreaterThanOrEqual(head.y + head.height - 1);
    expect(row.y + row.height).toBeLessThanOrEqual(list.y + list.height + 1);
  }).toPass();
/** As a link of the pages goes there: the made-up account forgets what was set when the document begins anew. */
const go = (page: Page, at: string) => page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate", { state: {} })); }, at);
/** To another page and back. */
const away = async (page: Page, back: string) => {
  await go(page, "/reports");
  await expect(page.locator(".hd-panel, .nx-groups")).toHaveCount(0);
  await go(page, back);
};
/** From the middle of the grip, so far sideways. */
const pull = async (page: Page, by: number) => {
  const at = (await grip(page).boundingBox())!;
  const [x, y] = [at.x + at.width / 2, at.y + 200];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + by, y, { steps: 5 });
  await page.mouse.up();
};

test.describe("the width of a panel", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("is pulled, kept for that page alone, and goes back with two presses", async ({ page }) => {
    await page.goto(OPEN);
    await expect(grip(page)).toBeVisible();
    const usual = await wide(page);
    expect(usual).toBe(416);
    await pull(page, -140);
    await expect.poll(() => wide(page)).toBe(usual + 140);
    await away(page, OPEN);
    await expect(grip(page)).toBeVisible();
    expect(await wide(page)).toBe(usual + 140);
    await expect(grip(page)).toHaveAttribute("aria-valuenow", String(usual + 140));
    await readable(page, ".hd-beside");
    // Another page has its own.
    await go(page, "/tasks?open=1");
    await expect(page.locator(".hd-panel")).toContainText("Why does it still wait?");
    expect(await wide(page)).toBe(usual);
    await go(page, OPEN);
    await expect(page.locator(".hd-panel")).toContainText("P/MO/26003");
    expect(await wide(page)).toBe(usual + 140);
    await grip(page).dblclick();
    await expect.poll(() => wide(page)).toBe(usual);
    await away(page, OPEN);
    await expect(grip(page)).toBeVisible();
    expect(await wide(page)).toBe(usual);
  });

  test("stops before the list or the panel is too small to read, also in a smaller window", async ({ page }) => {
    await page.goto(OPEN);
    await expect(grip(page)).toBeVisible();
    await pull(page, -900);
    const room = await page.locator(".hd-beside").evaluate((e) => e.clientWidth);
    await expect.poll(() => wide(page)).toBe(room - 480);
    await inside(page);
    await page.setViewportSize({ width: 1100, height: 800 });
    await expect.poll(async () => (await box(page).boundingBox())!.width).toBeGreaterThanOrEqual(470);
    await inside(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await pull(page, 900);
    await expect.poll(() => wide(page)).toBe(300);
    await inside(page);
    expect(await panel(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  });

  test("is set from the keyboard", async ({ page }) => {
    await page.goto(OPEN);
    await grip(page).focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => wide(page)).toBe(416 + 32);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => wide(page)).toBe(416 + 16);
    await page.keyboard.press("Home");
    await expect.poll(() => wide(page)).toBe(300);
    await page.keyboard.press("End");
    await expect(grip(page)).toHaveAttribute("aria-valuenow", (await grip(page).getAttribute("aria-valuemax"))!);
  });
});

test("the assistant beside a page is pulled too, and the page keeps its room", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/plan");
  await page.getByRole("button", { name: "Ask AI", exact: false }).first().click();
  const edge = page.getByRole("separator", { name: "Width of the assistant" });
  const width = () => page.locator(".hd-assistant").evaluate((e) => Math.round(e.getBoundingClientRect().width));
  await expect(edge).toBeVisible();
  expect(await width()).toBe(400);
  const at = (await edge.boundingBox())!;
  await page.mouse.move(at.x + 6, 300);
  await page.mouse.down();
  await page.mouse.move(at.x - 94, 300, { steps: 5 });
  await page.mouse.up();
  await expect.poll(width).toBe(500);
  await edge.press("End");
  await expect.poll(width).toBe(1440 - 648);
  await inside(page);
  await go(page, "/reports");
  // The page is there, not its address alone: one that comes while the window is narrow already closes what lies over it.
  await expect(page.locator(".hd-assistant")).toContainText("It sees: Reports");
  await expect.poll(width).toBe(1440 - 648);
  // Where it lies over the page it is pulled as well, and on a phone it has the whole screen.
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect.poll(width).toBe(1100 - 648);
  await page.setViewportSize({ width: 800, height: 800 });
  await expect(edge).toHaveCount(0);
  await expect.poll(width).toBe(400);
});

test.describe("next and previous", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("go through the list as it stands there, and the list follows", async ({ page }) => {
    await page.goto(OPEN);
    await expect(place(page)).toHaveText("4 of 240");
    const fifth = (await page.locator(".nx-list tbody tr[aria-rowindex='6']").textContent())!.match(/P\/MO\/\d+/)![0];
    await next(page).click();
    await expect(place(page)).toHaveText("5 of 240");
    await expect(next(page)).toBeFocused();
    await expect(panel(page)).toContainText(fifth);
    // Far beyond the rows that are drawn at first.
    for (let i = 0; i < 40; i++) await page.keyboard.press("Enter");
    await expect(place(page)).toHaveText("45 of 240");
    await openRowIsSeen(page);
    const ref = new URL(page.url()).searchParams.get("open")!;
    await expect(page.locator(".nx-list tr[data-open]")).toContainText(ref);
    // Closed, the person stands at the row that was read last.
    await page.keyboard.press("Escape");
    await expect(page.locator(".hd-panel")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest("tr")?.textContent ?? "")).toContain(ref);
  });

  test("closed, the row that was read last has the focus and keeps it, also where the one that was pressed is still in sight", async ({ page }) => {
    await page.goto("/orders?view=late");
    await page.locator(".nx-list tbody th button").first().click();
    for (const says of ["2 of 12", "3 of 12"]) {
      await next(page).click();
      await expect(place(page)).toHaveText(says);
    }
    const ref = new URL(page.url()).searchParams.get("open")!;
    await page.keyboard.press("Escape");
    await expect(page.locator(".hd-panel")).toHaveCount(0);
    await page.waitForTimeout(400); // Back looks for what was pressed a moment later
    expect(await page.evaluate(() => document.activeElement?.closest("tr")?.textContent ?? "")).toContain(ref);
  });

  test("keep the filters, and are off at both ends", async ({ page }) => {
    await page.goto("/orders?view=late");
    await page.locator(".nx-list tbody th button").first().click();
    await expect(place(page)).toHaveText("1 of 12");
    await expect(previous(page)).toBeDisabled();
    for (let i = 2; i <= 12; i++) {
      await next(page).click();
      await expect(place(page)).toHaveText(`${i} of 12`);
      await expect(panel(page)).toContainText("Late Material");
    }
    await expect(next(page)).toBeDisabled();
    await expect(previous(page)).toBeFocused(); // the button that was pressed is off
    await openRowIsSeen(page);
  });

  for (const [at, says] of [
    ["/materials?view=all&open=CW-0250|KG", / of 25$/],
    ["/procurement?open=supplier:Hexley+Gauges", /^4 of 14$/ /* 13 suppliers, and what nobody supplies */],
    ["/procurement?view=material&open=PB-0030|KG", / of 24$/],
    ["/tasks?open=1", /^1 of 4$/],
  ] as const)
    test(`are on ${at.split("&open")[0]!.split("?open")[0]}`, async ({ page }) => {
      await page.goto(at);
      await expect(place(page)).toHaveText(says);
      const before = await place(page).textContent();
      await next(page).click();
      await expect(place(page)).not.toHaveText(before!);
      await openRowIsSeen(page);
      await previous(page).click();
      await expect(place(page)).toHaveText(before!);
      await inside(page);
    });

  test("leave the focus where the person puts it afterwards", async ({ page }) => {
    await page.goto(OPEN);
    await next(page).click();
    await expect(place(page)).toHaveText("5 of 240");
    const search = page.getByRole("searchbox").first();
    await search.fill("no such order");
    await expect(place(page)).toHaveCount(0);
    await search.fill("");
    await expect(place(page)).toHaveText("5 of 240");
    await page.waitForTimeout(300); // when it is drawn again
    await expect(search).toBeFocused();
  });

  test("ask before typed words are lost", async ({ page }) => {
    await page.goto("/data/twice?made=twice&open=P%2FMO%2F00001%7CP%2FPCON%2F00002");
    await expect(place(page)).toBeVisible();
    const before = (await place(page).textContent())!;
    await panel(page).getByRole("textbox").last().fill("Both are written");
    const go = (await next(page).isEnabled()) ? next(page) : previous(page);
    await go.click();
    const asks = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    await expect(asks).toContainText("Leave this without saving?");
    await asks.getByRole("button", { name: "Cancel" }).click();
    await expect(place(page)).toHaveText(before);
    await expect(panel(page).getByRole("textbox").last()).toHaveValue("Both are written");
    await go.click();
    await asks.getByRole("button", { name: "Leave it" }).click();
    await expect(place(page)).not.toHaveText(before);
  });
});

for (const width of [1440, 390])
  test(`the words of the reports are whole, ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/reports", "/reports/requirements"]) {
      await page.goto(path);
      const words = page.locator(".nx-few");
      await expect(words.first()).toBeVisible();
      expect(await words.evaluateAll((all) => all.filter((e) => e.clientHeight < 14).map((e) => e.textContent))).toEqual([]);
    }
  });

test("the rescue plan of an order is wider at first, and is pulled by itself", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const width = async () => (await panel(page).boundingBox())!.width;
  const says = async () => Number(await grip(page).getAttribute("aria-valuenow"));
  // As wide as its edge says, also in a window that is made smaller, or a pull would begin with a jump.
  await page.goto("/orders?view=all&open=P/MO/26003&part=rescue");
  for (const to of [1280, 1440]) {
    await page.setViewportSize({ width: to, height: 900 });
    await expect.poll(async () => Math.abs((await width()) - (await says()))).toBeLessThanOrEqual(2);
  }
  await expect(page.locator(".nx-rescue")).toBeVisible();
  await expect.poll(width).toBeGreaterThan(640);
  await grip(page).focus();
  const before = await width();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  await expect.poll(async () => Math.round(before - (await width()))).toBe(64);
  await page.getByRole("button", { name: "Back to the order" }).click();
  await expect(page.locator(".nx-rescue")).toHaveCount(0);
  await expect.poll(width).toBeLessThan(430);
});

test.describe("the columns of Procurement", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const heads = (page: Page) => page.locator(".nx-groups thead th");
  const names = (page: Page) => heads(page).evaluateAll((all) => all.slice(1).map((h) => h.textContent));

  test("are hidden, put in another order and pulled, stay so, and come back", async ({ page }) => {
    await page.goto("/procurement");
    await expect(heads(page).first()).toBeVisible();
    const first = await names(page);
    expect(first).toEqual(["PO", "Open", "Action qty", "Needed by", "Scheduled", "Usable from", "Target day", "Days", "Orders"]);
    await page.getByRole("button", { name: "Columns" }).click();
    await expect(page.getByRole("checkbox", { name: "What to do, Material" })).toBeDisabled();
    await page.getByRole("checkbox", { name: "Usable from" }).click();
    await page.getByRole("button", { name: "Move to the start: Orders" }).click();
    const now = ["PO", "Open", "Action qty", "Needed by", "Scheduled", "Target day", "Orders", "Days"];
    await expect.poll(() => names(page)).toEqual(now);
    await readable(page, ".hd-columns");
    await page.keyboard.press("Escape");
    const po = page.getByRole("separator", { name: "Width of PO" });
    const before = (await heads(page).nth(1).boundingBox())!.width;
    await po.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await heads(page).nth(1).boundingBox())!.width).toBeGreaterThan(before + 40);
    // Each figure stands under its head.
    const rows = page.locator(".nx-groups tbody tr:not(.nx-group)");
    const [under, over] = [(await rows.first().locator("td").nth(6).boundingBox())!, (await heads(page).nth(7).boundingBox())!];
    expect(Math.abs(under.x - over.x)).toBeLessThanOrEqual(1);
    await away(page, "/procurement");
    await expect.poll(() => names(page)).toEqual(now);
    await inside(page);
    await page.getByRole("button", { name: "Columns" }).click();
    await page.getByRole("button", { name: "Reset the table" }).click();
    await expect.poll(() => names(page)).toEqual(first);
  });

  test("the first one is pulled too, both ways, and the right edge stands still", async ({ page }) => {
    await page.goto("/procurement");
    const grip = page.getByRole("separator", { name: "Width of Material" });
    const [first, table] = [heads(page).first(), page.locator(".nx-groups")];
    await expect(first).toBeVisible();
    const wide = async () => (await first.boundingBox())!.width;
    const pull = async (by: number) => {
      const { x, y, width } = (await grip.boundingBox())!;
      await page.mouse.move(x + width / 2, y + 8);
      await page.mouse.down();
      await page.mouse.move(x + width / 2 + by, y + 8, { steps: 4 });
      await page.mouse.up();
    };
    const [usual, edge] = [await wide(), (await table.boundingBox())!.width];
    await pull(150);
    await expect.poll(async () => Math.round((await wide()) - usual)).toBe(150);
    await pull(-250);
    await expect.poll(async () => Math.round((await wide()) - usual)).toBe(-100);
    expect((await table.boundingBox())!.width).toBeCloseTo(edge, 0);
    await away(page, "/procurement");
    await expect.poll(async () => Math.round((await wide()) - usual)).toBe(-100);
    await grip.dblclick();
    await expect.poll(async () => Math.round((await wide()) - usual)).toBe(0);
  });

  for (const [name, width, at] of [["beside its panel at 1280", 1280, "/procurement?open=supplier:Hexley+Gauges"], ["by material at 1280", 1280, "/procurement?view=material"], ["on a phone", 390, "/procurement"]] as const)
    test(`a code and a name are whole, ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 720 });
      await page.goto(at);
      await expect(page.locator(".nx-groups tbody th").first()).toBeVisible();
      const cut = await page.locator(".nx-groups tbody th .nx-two > *, .nx-groups .nx-head .nx-wraps").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2).map((e) => e.textContent));
      expect(cut).toEqual([]);
    });

  test("what stands over the days is still said when all of them are hidden", async ({ page }) => {
    await page.goto("/procurement?action=hold");
    const says = page.locator(".nx-groups tbody tr:not(.nx-group)").first();
    await expect(says).toContainText("On hold");
    await page.getByRole("button", { name: "Columns" }).click();
    for (const day of ["Scheduled", "Usable from", "Target day", "Days"]) await page.getByRole("checkbox", { name: day, exact: true }).click();
    await expect(says).toContainText("On hold");
  });

  test("a day stands on one line", async ({ page }) => {
    await page.goto("/procurement");
    await expect(heads(page).first()).toBeVisible();
    const broken = await page.locator(".nx-groups tbody td").evaluateAll((all) => all.filter((c) => /^\d{1,2} \w{3,4} \d{4}$/.test(c.textContent!.trim())).filter((c) => { const r = document.createRange(); r.selectNodeContents(c); return r.getClientRects().length > 1; }).map((c) => c.textContent));
    expect(broken).toEqual([]);
  });
});

for (const [width, height] of [[1920, 945], [1440, 900], [1280, 720]] as const)
  test(`the end of a long list is reached and stands still, ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/orders?view=all");
    await expect(page.locator(".nx-list tbody th").first()).toBeVisible();
    const last = page.locator(".nx-list tbody tr[aria-rowindex='241']");
    await box(page).hover();
    await expect(async () => {
      await page.mouse.wheel(0, 4000);
      await expect(last).toBeVisible({ timeout: 300 });
      const [row, list] = [(await last.boundingBox())!, (await box(page).boundingBox())!];
      expect(row.y + row.height).toBeLessThanOrEqual(list.y + list.height + 1);
    }).toPass({ timeout: 20_000 });
    await page.waitForTimeout(500); // it comes to rest
    const moves = await box(page).evaluate(async (e) => {
      const seen = new Set<number>();
      for (let i = 0; i < 40; i++) { seen.add(Math.round(e.scrollTop)); await new Promise(requestAnimationFrame); }
      return seen.size;
    });
    expect(moves).toBe(1);
  });

test.describe("on a phone", () => {
  test.use(PHONE);
  test("the ring lies over nothing, and next and previous stand over the order", async ({ page }) => {
    await page.goto("/orders?view=all");
    const ring = page.locator(".nx-foot-ring").getByRole("button");
    await expect(ring).toBeVisible();
    const [at, list] = [(await ring.boundingBox())!, (await page.locator(".nx-list").boundingBox())!];
    expect(at.y + at.height).toBeLessThanOrEqual(list.y);
    await expect(grip(page)).toHaveCount(0);
    await page.goto(OPEN);
    await expect(grip(page)).toHaveCount(0);
    await next(page).tap();
    await expect(place(page)).toHaveText("5 of 240");
    await inside(page);
    await readable(page, ".hd-panel");
    for (let i = 6; i <= 40; i++) await next(page).tap();
    await expect(place(page)).toHaveText("40 of 240");
    const ref = new URL(page.url()).searchParams.get("open")!;
    await page.getByRole("button", { name: "Back to the list" }).tap();
    const row = page.locator(".nx-list tbody tr").filter({ hasText: ref });
    await expect(row).toBeInViewport({ ratio: 0.99 }); // a row ends between two pixels
    await expect(row.locator(":focus")).toHaveCount(1);
  });
});
