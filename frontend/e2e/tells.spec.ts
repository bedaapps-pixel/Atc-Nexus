/** The card that opens where the pointer rests: it is found, stands beside what it speaks of and never on it, and is reached by keyboard and finger. */
import { expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { PHONE, inside, test } from "./made";

const card = (page: Page) => page.locator(".nx-tell");
/** Moves there as a hand does, and rests. What is read late moves the page under a hand that came early: then it moves again. */
async function rest(page: Page, on: string) {
  const at = page.locator(on).first();
  await expect(async () => {
    await at.scrollIntoViewIfNeeded();
    const box = (await at.boundingBox())!;
    const [x, y] = [box.x + Math.min(box.width / 2, 40), box.y + box.height / 2];
    await page.mouse.move(x, y - 8);
    await page.mouse.move(x, y);
    await expect(card(page), `a card over ${on} of ${page.url()}`).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
}
const away = async (page: Page) => { await page.mouse.move(700, 2); await expect(card(page)).toBeHidden(); };
/** In the window, and not over what it speaks of. */
async function beside(page: Page) {
  const [own, of] = await page.evaluate(() => [".nx-tell", "[data-told]"].map((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }));
  expect(own!.left).toBeGreaterThanOrEqual(0);
  expect(own!.top).toBeGreaterThanOrEqual(0);
  expect(own!.right).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(own!.bottom).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(own!.left < of!.right && own!.right > of!.left && own!.top < of!.bottom && own!.bottom > of!.top, "it lies on what it speaks of").toBe(false);
}

const PLACES: [string, string, RegExp][] = [
  ["/materials?view=all", "tbody tr:nth-child(3) td:nth-child(9)", /^Balance, Dec 2026[\s\S]*Usable now[\s\S]*Balance at the end of each month/],
  ["/materials?view=all", "tbody tr:nth-child(3) th .hd-open", /Balance at the end of each month[\s\S]*Usable now/],
  ["/materials?view=all", "tbody tr:nth-child(3) .nx-name", /Balance at the end of each month[\s\S]*Usable now/],
  ["/materials?view=all&by=week", "tbody tr:nth-child(1) td:nth-child(9)", /^Balance, 8–14 Dec 2026/],
  ["/orders?view=all", "tbody tr:nth-child(4) .hd-status", /The most severe thing|Usable stock|Stock covers/],
  ["/orders?view=all", "tbody tr:nth-child(4) th", /P\/MO\//],
  ["/procurement", ".nx-group .hd-link", /Its open deliveries/],
  ["/shortages", "tbody tr:nth-child(2) td[data-kind=number]:nth-last-child(4)", /./],
  ["/overview", ".nx-band li:nth-child(2)", /Press to see which/],
  ["/overview?view=weeks", ".nx-lane-of .nx-lane-n", /^Due, and able to start/],
  ["/reports/projection", "tbody tr:nth-child(1) td[data-kind=number]", /Its figures are those of Material Explorer/],
  ["/materials", ".nx-plan", /^Plan \d+/],
  ["/orders?view=all", "thead th:nth-child(7) .hd-clip", /^State/],
];
for (const scheme of ["light", "dark"] as const)
  test(`every kind of thing says what it is, in ${scheme}`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    let at = "";
    for (const [to, on, says] of PLACES) {
      if (at !== to) await page.goto((at = to));
      await expect(page.locator("main .hd-loading")).toHaveCount(0);
      await rest(page, on);
      await expect(card(page), `${to} ${on}`).toHaveText(says, { useInnerText: true });
      await expect(card(page)).not.toContainText("Reading…");
      await beside(page);
      expect((await new AxeBuilder({ page }).include(".nx-tell").withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => `${to} ${on} ${v.id} ${v.nodes[0]!.html}`)).toEqual([]);
      await away(page);
    }
  });

test("a name of a material reads one row where the list was never read", async ({ page }) => {
  const asked: string[] = [];
  await page.exposeFunction("asked", (url: string) => void asked.push(url));
  await page.addInitScript(() => {
    // On a fast line the whole list is there by itself after a quiet moment (ahead.ts), and then no row is asked for.
    Object.defineProperty(navigator, "connection", { value: { saveData: true } });
    let made = window.fetch;
    const told = (url: RequestInfo | URL, init?: RequestInit) => { void (window as unknown as { asked: (u: string) => void }).asked(String(url)); return made(url, init); };
    Object.defineProperty(window, "fetch", { get: () => told, set: (f: typeof fetch) => (made = f) });
  });
  await page.goto("/procurement?view=material");
  await page.waitForTimeout(3_000);
  await rest(page, ".nx-group .hd-link");
  await expect(card(page)).toContainText("Balance at the end of each month");
  const rows = asked.filter((u) => u.startsWith("/api/materials?"));
  expect(rows).toHaveLength(1);
  expect(rows[0]).toContain("key=");
});

test("by keyboard: ? opens it, it goes along with the arrows, and Escape shuts only the card", async ({ page }) => {
  await page.goto("/materials?view=all");
  await page.locator("tbody tr:nth-child(2) th .hd-open").click();
  await expect(page.locator(".hd-panel table").first()).toBeVisible();
  await page.locator("tbody tr:nth-child(2) td:nth-child(8) button").focus();
  await page.keyboard.press("Shift+?");
  await expect(card(page)).toBeVisible();
  await expect(page.getByRole("status").filter({ has: card(page) })).toHaveCount(1);
  const first = await card(page).innerText();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => card(page).innerText()).not.toBe(first);
  // Also where the list has to move for it.
  for (let i = 0; i < 25; i++) await page.keyboard.press("ArrowDown");
  await expect(card(page)).toBeVisible();
  await expect.poll(() => page.locator(".hd-table-scroll, .hd-scroll").first().evaluate((e) => [e, ...e.querySelectorAll("*")].some((x) => x.scrollTop > 0))).toBe(true);
  await beside(page);
  await page.keyboard.press("Escape");
  await expect(card(page)).toBeHidden();
  await expect(page.locator(".hd-panel")).toBeVisible();
  // Where somebody writes, it is a question mark.
  await page.getByRole("searchbox").first().focus();
  await page.keyboard.type("?");
  await expect(card(page)).toBeHidden();
});

test("it goes with a press, with the wheel, and stays away while a list is open", async ({ page }) => {
  await page.goto("/materials?view=all");
  const figure = "tbody tr:nth-child(3) td:nth-child(8)";
  await rest(page, figure);
  await page.mouse.wheel(0, 40);
  await expect(card(page)).toBeHidden();
  await page.mouse.move(700, 2);
  await rest(page, figure);
  await page.mouse.down();
  await expect(card(page)).toBeHidden();
  await page.mouse.up();
});

test("it stands beside a row that is half out of its list too", async ({ page }) => {
  await page.goto("/materials?view=all");
  await rest(page, "tbody tr:nth-child(3) td:nth-child(8)");
  await away(page);
  // A list moved so far that a few pixels of one row are left at its end. The rows take their height as they come in sight.
  await expect(async () => {
    const [x, y, left] = await page.evaluate(() => {
      const box = document.querySelector<HTMLElement>(".nx-list .hd-scroll")!;
      const end = box.getBoundingClientRect().top + box.clientHeight;
      const top = (r: Element) => r.getBoundingClientRect().top;
      const next = [...box.querySelectorAll("tbody tr")].filter((r) => r.children.length > 6).find((r) => top(r) > end - 7);
      if (!next) return [0, 0, 0];
      box.scrollTop += top(next) - (end - 6);
      return [next.children[6]!.getBoundingClientRect().left + 20, end - 3, end - top(next)];
    });
    expect(left).toBeCloseTo(6, 0);
    await page.mouse.move(x!, y! - 100);
    await page.mouse.move(x!, y!);
    await expect(card(page)).toBeVisible({ timeout: 2_000 });
    expect(await page.locator("tr:has([data-told])").evaluate((r) => r.closest(".hd-scroll")!.getBoundingClientRect().bottom - r.getBoundingClientRect().top)).toBeLessThan(20);
  }).toPass({ timeout: 15_000 });
  await beside(page);
  const [own, row] = await page.evaluate(() => [".nx-tell", "tr:has([data-told])"].map((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }));
  expect(Math.abs(row!.top - own!.bottom), "it stands right over its row").toBeLessThan(16);
});

const plain = (words: string) => words.toLowerCase().replaceAll(",", "").replace(/\s+/g, " ");
test("a figure is of its own column, also where columns are hidden and in another order", async ({ page }) => {
  for (const [at, hide, first, row] of [["/procurement", "Usable from", "Orders", ".nx-groups tbody tr:not(.nx-group)"], ["/materials?view=all", "QC Hold", "Usable", ".nx-list tbody tr:nth-child(3)"]] as const) {
    await page.goto(at);
    await expect(page.locator(row).first()).toBeVisible();
    await page.getByRole("button", { name: "Columns" }).click();
    await page.getByRole("checkbox", { name: hide, exact: true }).click();
    await page.getByRole("button", { name: `Move to the start: ${first}`, exact: true }).click();
    await page.keyboard.press("Escape");
    const heads = await page.locator("thead tr").last().locator("th").evaluateAll((all) => all.map((h) => (h.matches(".hd-lead") ? "The boxes to tick" : (h.querySelector(".hd-th-sort, .hd-clip") ?? h).textContent!.trim())));
    expect(heads.map(plain), at).not.toContain(plain(hide));
    expect(heads.every(Boolean), heads.join(" | ")).toBe(true);
    let seen = 0;
    for (const n of [3, 5, 6]) {
      const cell = page.locator(row).first().locator("> *").nth(n);
      if (heads[n] === "Marks" || !(await cell.innerText()).trim() || (await cell.getAttribute("colspan"))) continue; // the marks have signs of their own
      await cell.evaluate((c) => c.setAttribute("data-tried", ""));
      await rest(page, "[data-tried]");
      const of = await card(page).locator(".nx-tell-head").innerText();
      expect(plain(of), `${at}: ${heads.join(" | ")}`).toContain(plain(heads[n]!));
      await cell.evaluate((c) => c.removeAttribute("data-tried"));
      await away(page);
      seen++;
    }
    expect(seen, at).toBeGreaterThan(1);
  }
});

test("what lies under it stays within reach: a press goes through, and Ctrl K takes its place", async ({ page }) => {
  await page.goto("/materials?view=all");
  await rest(page, "tbody tr:nth-child(3) td:nth-child(8)");
  const own = (await card(page).boundingBox())!;
  const under = page.locator("tbody tr:nth-child(6) td:nth-child(8) button");
  const box = (await under.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  expect(x > own.x && x < own.x + own.width && y > own.y && y < own.y + own.height, "the card lies over that figure").toBe(true);
  await page.mouse.move(x, y, { steps: 6 });
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator(".hd-panel")).toBeVisible();
  await page.goto("/materials?view=all");
  await rest(page, "tbody tr:nth-child(3) td:nth-child(8)");
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(card(page)).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("whoever does not want them turns them off, and on again", async ({ page }) => {
  const figure = "tbody tr:nth-child(3) td:nth-child(8)";
  const press = async () => {
    await page.getByRole("button", { name: /^Account of/ }).click();
    await page.getByRole("menuitem", { name: "Explain what I point at" }).click();
  };
  await page.goto("/materials?view=all");
  await rest(page, figure);
  await press();
  const box = (await page.locator(figure).boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 4);
  await page.mouse.move(box.x + 20, box.y + 14);
  await page.waitForTimeout(900);
  await expect(card(page)).toHaveCount(0);
  await press();
  await rest(page, figure);
});

test.describe("by finger", () => {
  test.use(PHONE);
  test("a touch on a figure opens it, and the touch that shuts it presses nothing", async ({ page }) => {
    await page.goto("/overview");
    await page.locator(".nx-band li:nth-child(2) h2").tap();
    await expect(card(page)).toBeVisible();
    await inside(page);
    await beside(page);
    const before = page.url();
    const way = page.locator(".nx-band li:nth-child(4) a").first();
    const box = (await way.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(card(page)).toBeHidden();
    expect(page.url()).toBe(before);
    await way.tap();
    await expect(page).not.toHaveURL(before);
  });
});
