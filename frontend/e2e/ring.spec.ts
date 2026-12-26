/** The action ring over the pages: how it opens, what it is about, and where a press leads. On the answers of src/made. */
import { expect, type Locator, type Page } from "@playwright/test";
import { choose } from "./choose";
import { inside, PHONE, readable, test } from "./made";

/** It has no size of its own: what is seen are its pieces, and its middle. */
const ring = (page: Page) => page.locator(".nx-ring");
const about = (page: Page) => page.locator(".nx-ring-about");
const says = (page: Page) => page.locator(".nx-ring-says");
const labels = (page: Page) => ring(page).getByRole("menuitem").evaluateAll((all) => all.map((e) => e.lastElementChild!.textContent));
const middle = async (of: Locator) => {
  let b: Awaited<ReturnType<Locator["boundingBox"]>> = null;
  // The page under the ring may be drawn once more meanwhile, and the ring with it.
  await expect.poll(async () => (b = await of.boundingBox())).not.toBeNull();
  return { x: b!.x + b!.width / 2, y: b!.y + b!.height / 2 };
};
/** The first row of a list, in a cell that is no link. */
const row = (page: Page, nth = 0) => page.locator(".nx-list tbody tr[data-row], .nx-list tbody tr.nx-group ~ tr").nth(nth);
const opened = async (page: Page, at: string) => {
  await page.goto(at);
  await expect(page.locator(".nx-list tbody tr").first()).toBeVisible();
  // The ring comes after the page.
  await expect(page.locator(".nx-foot").getByRole("button", { name: "Actions", exact: false }).or(page.locator(".nx-foot-ring").getByRole("button")).first()).toBeVisible();
};
const wheel = async (page: Page, at: { x: number; y: number }, to?: Locator) => {
  await page.mouse.move(at.x, at.y);
  await page.mouse.down({ button: "middle" });
  await expect(about(page)).toBeVisible();
  if (to) {
    const end = await middle(to);
    await page.mouse.move(end.x, end.y, { steps: 6 });
  }
  await page.mouse.up({ button: "middle" });
};
const piece = (page: Page, name: string | RegExp) => ring(page).getByRole("menuitem", { name });
const pressPiece = async (page: Page, name: string | RegExp) => {
  const { x, y } = await middle(piece(page, name));
  await page.mouse.click(x, y);
};
/** The bar of a macro lies over the page: the last row can be moved out from under it. */
const lastRowIsFree = async (page: Page) => {
  const last = page.locator(".nx-list tbody tr[data-row]").last();
  await expect(async () => {
    await page.locator(".nx-list .hd-scroll").evaluate((e) => { e.scrollTop = e.scrollHeight; e.closest("#hd-main")!.scrollTop = 1e6; });
    const [row, bar] = [(await last.boundingBox())!, (await page.locator(".nx-macro").boundingBox())!];
    expect(row.y + row.height).toBeLessThanOrEqual(bar.y);
  }).toPass({ timeout: 15_000 });
};
const where = (page: Page) => decodeURIComponent(new URL(page.url()).pathname + new URL(page.url()).search).replaceAll("+", " ");

test.describe("at a desk", () => {
  test("the wheel over an order: dragged to a piece and let go, it does it; pressed on one place, it stays", async ({ page }) => {
    await opened(page, "/orders");
    const at = await middle(row(page));
    await wheel(page, at);
    await expect(about(page)).toContainText("Order");
    const ref = (await about(page).locator("strong").textContent())!;
    expect(ref).toMatch(/^P\/MO\/\d+$/);
    expect(await labels(page)).toEqual(["Ask AI", "Open it", expect.stringMatching("What holds it"), expect.any(String), "Say why", "Copy number", "Give a task", "The page ›"]);
    await expect(page.locator("tr[data-ring]")).toContainText(ref);
    await page.keyboard.press("Escape");
    await expect(ring(page)).toHaveCount(0);
    await wheel(page, at, piece(page, /^Open it/));
    await expect(page.locator("aside.hd-panel h2")).toContainText(ref);
    expect(where(page)).toBe(`/orders?view=all&open=${ref}`);
  });

  test("each kind of thing has its ring, on whichever page it stands", async ({ page }) => {
    for (const [at, kind] of [["/materials", "Material"], ["/materials?view=idle", "Material"], ["/plan", "Material"], ["/shortages", "Material"], ["/procurement", "Supplier"], ["/reports/hold", "Material"]] as const) {
      await opened(page, at);
      const to = at === "/procurement" ? page.locator("tr.nx-group").first() : row(page);
      await wheel(page, { ...(await middle(to)), x: (await to.boundingBox())!.x + 200 });
      await expect(about(page).locator("small").first(), at).toHaveText(kind);
      expect(await labels(page)).toHaveLength(8);
      await page.keyboard.press("Escape");
    }
    await opened(page, "/tasks?view=team");
    await wheel(page, await middle(row(page)));
    await expect(about(page).locator("small").first()).not.toHaveText("Page");
    await page.keyboard.press("Escape");
    // Material Plan of one material is all about it, and a panel is about what it shows.
    await page.goto("/plan?open=CR-0015|KG");
    await expect(page.locator("table").first()).toBeVisible();
    await wheel(page, { x: 900, y: 20 });
    await expect(about(page)).toContainText("CR-0015");
    await page.keyboard.press("Escape");
  });

  test("the keys go on in a ring that was opened by the mouse, and one that was left open is not there when the person comes back", async ({ page }) => {
    await opened(page, "/orders");
    await wheel(page, await middle(row(page)));
    await pressPiece(page, /^Open it/);
    await expect(page.locator("aside.hd-panel")).toBeVisible();
    await wheel(page, { x: 700, y: 24 });
    await pressPiece(page, /^Show/);
    await expect(about(page)).toContainText("Show");
    await page.keyboard.press("Escape");
    await expect(about(page)).toContainText("Page");
    await expect(page.locator("aside.hd-panel")).toBeVisible();
    await page.goBack();
    await expect(ring(page)).toHaveCount(0);
    await page.goForward();
    await expect(page.locator("aside.hd-panel")).toBeVisible();
    await expect(ring(page)).toHaveCount(0);
    // Another shortcut takes the place of the ring.
    await wheel(page, { x: 700, y: 24 });
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(ring(page)).toHaveCount(0);
  });

  test("in a field the wheel stays the browser's", async ({ page }) => {
    await opened(page, "/orders");
    const { x, y } = await middle(page.getByRole("searchbox", { name: "Search the orders" }));
    await page.mouse.click(x, y, { button: "middle" });
    await expect(ring(page)).toHaveCount(0);
  });

  test("on a link the wheel stays the browser's", async ({ page }) => {
    await opened(page, "/overview").catch(() => undefined);
    const link = page.locator("#hd-main a[href*='open=']").first();
    await link.waitFor();
    const { x, y } = await middle(link);
    await page.mouse.move(x, y);
    await page.mouse.down({ button: "middle" });
    await expect(ring(page)).toHaveCount(0);
    await page.mouse.up({ button: "middle" });
    await page.keyboard.press("Control+.");
    await expect(about(page)).toContainText(/Material|Supplier|Order/);
  });

  test("Ctrl and . opens it at the row that has the focus; arrows, numbers and Escape do the rest, and the focus comes back", async ({ page }) => {
    await opened(page, "/orders");
    const name = row(page, 1).getByRole("button").first();
    await name.focus();
    await page.keyboard.press("Shift");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowUp");
    const before = await page.evaluate(() => document.activeElement!.textContent);
    await page.keyboard.press("Control+.");
    await expect(piece(page, /^Ask AI/)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(piece(page, /^Open it/)).toBeFocused();
    await page.keyboard.press("8");
    await expect(ring(page).getByRole("menu", { name: "The page" })).toBeAttached();
    await page.keyboard.press("Digit3");
    await expect(piece(page, /^Overview/)).toBeFocused();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(piece(page, /^The page/)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(ring(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement!.textContent)).toBe(before);
  });

  test("the menu key on a row opens the same as a list, and a list inside it", async ({ page }) => {
    await opened(page, "/orders");
    const name = row(page).getByRole("button").first();
    await name.focus();
    await page.keyboard.press("Shift+F10");
    const list = page.locator(".nx-ring-list");
    await expect(list.getByRole("menuitem")).toHaveCount(8);
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect(list.getByRole("menuitem", { name: "Go to" })).toBeVisible();
    await page.keyboard.press("Escape"); // to the list before it
    await expect(list.getByRole("menuitem", { name: "The page" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(name).toBeFocused();
    await page.keyboard.press("Shift+F10");
    await list.getByRole("menuitem", { name: "Open it" }).press("Enter");
    await expect(page.locator("aside.hd-panel")).toBeVisible();
  });

  test("near an edge the ring stands whole on the screen, and its sentence too", async ({ page }) => {
    await opened(page, "/orders");
    for (const [x, y] of [[1436, 896], [2, 2], [1436, 2], [2, 896]] as const) {
      await wheel(page, { x, y });
      const box = (await ring(page).locator("path").evaluateAll((all) => { const r = all.map((e) => e.getBoundingClientRect()); return [Math.min(...r.map((b) => b.left)), Math.min(...r.map((b) => b.top)), Math.max(...r.map((b) => b.right)), Math.max(...r.map((b) => b.bottom))]; })) as [number, number, number, number];
      expect(box[0]).toBeGreaterThanOrEqual(0);
      expect(box[1]).toBeGreaterThanOrEqual(0);
      expect(box[2]).toBeLessThanOrEqual(1440);
      const line = (await says(page).boundingBox())!;
      expect(line.y + line.height).toBeLessThanOrEqual(900);
      expect(line.x).toBeGreaterThanOrEqual(0);
      await page.keyboard.press("Escape");
    }
  });

  test("the ring of the page: other pages, months, dark, search, and what was opened last", async ({ page }) => {
    await opened(page, "/orders?open=P/MO/00001");
    await page.goto("/shortages");
    await opened(page, "/shortages");
    const open = async () => wheel(page, { x: 700, y: 24 });
    await open();
    expect(await labels(page)).toEqual(["Ask AI", "My morning", "Go to ›", "Show ›", "Export the list", "Search", "Last opened", "Macros ›"]);
    await expect(piece(page, /^Last opened/)).toHaveAttribute("aria-disabled", "true");
    await pressPiece(page, /^Show/);
    await pressPiece(page, /^12 months/);
    await expect(page.getByRole("combobox", { name: "Period" })).toHaveText("12 months"); // the page is there, not its address alone
    await open();
    await pressPiece(page, /^Show/);
    await pressPiece(page, /^6 months/);
    await expect(page.getByRole("combobox", { name: "Period" })).toHaveText("6 months");
    await expect(page).toHaveURL(/\/shortages$/);
    await open();
    await pressPiece(page, /^Show/);
    await pressPiece(page, /^Dark/);
    await expect(page.locator("[data-theme=dark]").first()).toBeVisible();
    await open();
    await pressPiece(page, /^Show/);
    await expect(piece(page, /^Full screen/)).toBeVisible();
    await expect(ring(page).getByRole("menuitem", { name: /side menu/i })).toHaveCount(0); // it stays narrow (menu.spec.ts)
    await pressPiece(page, /^Full screen/);
    await expect(page.locator("html[data-full]")).toHaveCount(1);
    await wheel(page, await middle(row(page, 3)));
    await page.keyboard.press("Escape"); // shuts the ring, and the list stays as it is
    await expect(ring(page)).toHaveCount(0);
    await expect(page.locator("html[data-full]")).toHaveCount(1);
    await wheel(page, await middle(row(page, 3)));
    await pressPiece(page, /^The page/);
    await pressPiece(page, /^Show/);
    await pressPiece(page, /^Normal size/);
    await expect(page.locator("html[data-full]")).toHaveCount(0);
    await open();
    await pressPiece(page, /^Search/);
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await open();
    await pressPiece(page, /^Go to/);
    expect(await labels(page)).toHaveLength(10);
    await pressPiece(page, /^MO Readiness/);
    await expect(page).toHaveURL(/\/orders/);
    await row(page).getByRole("button").first().click();
    await expect(page.locator("aside.hd-panel")).toBeVisible();
    await page.locator(".nx-foot").getByRole("button", { name: /^Actions/ }).click();
    await expect(about(page)).toContainText("Order"); // the button is about the panel that is open
    await page.keyboard.press("Escape");
    await page.goto("/materials");
  });

  test("a macro goes from page to page, and one that is made here comes back after a reload of the page", async ({ page }) => {
    await opened(page, "/shortages");
    const open = async () => wheel(page, { x: 700, y: 24 });
    await open();
    await pressPiece(page, /^My morning/);
    const bar = page.getByRole("region", { name: "Macro My morning" });
    await expect(bar).toContainText("1 of 3");
    await expect(page).toHaveURL(/\/procurement\?action=late/);
    await bar.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/orders\?view=ready/);
    await lastRowIsFree(page);
    await bar.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/view=material&action=purchase/);
    await expect(page.locator(".nx-paper")).toHaveAttribute("data-says", /Purchase required/); // the page is there, not its address alone
    await bar.getByRole("button", { name: "Done" }).click();
    await expect(bar).toHaveCount(0);

    await open();
    await pressPiece(page, /^Macros/);
    await pressPiece(page, /^Supplier round/);
    await expect(page.getByRole("region", { name: "Macro Supplier round" })).toContainText(/1 of \d/);
    await expect(page).toHaveURL(/supplier=supplier/);
    await page.getByRole("button", { name: "Stop" }).click();
    // What is kept is the page that stands there: a slow machine still shows the one before, under the new address.
    await expect(page.locator(".nx-paper")).toHaveAttribute("data-says", /By Supplier/i);

    await open();
    await pressPiece(page, /^Macros/);
    await pressPiece(page, /^New macro/);
    const make = page.getByRole("form", { name: "New macro" });
    await make.getByRole("button", { name: "Add this page" }).click();
    await page.getByRole("link", { name: "Overview" }).click();
    await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();
    await make.getByRole("button", { name: "Add this page" }).click();
    await expect(make).toContainText("2. Overview");
    await make.getByRole("textbox", { name: "Name of the macro" }).fill("Cables");
    await make.getByRole("button", { name: "Keep it" }).click();
    await expect(make).toHaveCount(0);
    await open();
    await pressPiece(page, /^Macros/);
    await pressPiece(page, /^Choose my ring/);
    const box = page.getByRole("dialog", { name: "Choose my ring" });
    await choose(box.getByRole("combobox", { name: "Place 1" }), "Cables");
    await choose(box.getByRole("combobox", { name: "Place 2" }), "Show");
    await expect(box.getByRole("combobox", { name: "Place 4" })).toHaveText("My morning"); // they change places
    await readable(page, ".hd-dialog");
    await box.getByRole("button", { name: "Save my ring" }).click();
    await expect(box).toHaveCount(0);
    await open();
    expect((await labels(page)).slice(0, 3)).toEqual(["Cables", "Show ›", "Go to ›"]);
    await pressPiece(page, /^Cables/);
    await expect(page.getByRole("region", { name: "Macro Cables" })).toContainText("1 of 2");
  });

  test("say why, give a task, copy: each in the window that the page has for it", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await opened(page, "/orders?view=ready");
    const waits = page.locator("tr[data-row]", { has: page.getByRole("button", { name: /^(Say why|Still needed)/ }) }).first();
    await wheel(page, await middle(waits));
    const ref = (await about(page).locator("strong").textContent())!;
    await pressPiece(page, /^Say why/);
    const box = page.getByRole("dialog");
    await expect(box).toContainText(ref);
    await box.getByRole("radio", { name: "Postponed" }).check();
    await box.getByRole("button", { name: /^Write/ }).or(box.locator(".hd-btn-main")).first().click();
    await expect(box).toHaveCount(0);
    await expect(page.locator("tr[data-row]", { hasText: ref })).toContainText("Postponed"); // the list was read again
    await wheel(page, await middle(row(page)));
    await pressPiece(page, /^Give a task/);
    await expect(page.getByRole("dialog", { name: "Give a task" })).toContainText(/order P\/MO/);
    await page.keyboard.press("Escape");
    await wheel(page, await middle(row(page)));
    const name = await about(page).locator("strong").textContent();
    await pressPiece(page, /^Copy number/);
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(name);
  });

  test("Ask AI opens beside the list, about what the pointer was on, and one can write at once", async ({ page }) => {
    await opened(page, "/orders");
    await wheel(page, await middle(row(page, 2)));
    const ref = (await about(page).locator("strong").textContent())!;
    await pressPiece(page, /^Ask AI/);
    const panel = page.getByRole("complementary", { name: "Ask AI" });
    await expect(panel).toContainText(ref);
    await expect(panel.getByRole("textbox")).toBeFocused();
    await expect(page.locator("aside.hd-panel h2")).toHaveCount(0);
    expect(where(page)).toBe("/orders");
  });

  test("whoever only reads cannot say why, and without the right to files nothing is exported", async ({ page }) => {
    await opened(page, "/orders?view=ready&made=reads,nofiles");
    await wheel(page, await middle(row(page)));
    await expect(piece(page, /^Say why/)).toHaveAccessibleName("Say why. Your account cannot write reasons");
    await pressPiece(page, /^Say why/);
    await expect(about(page)).toBeVisible(); // nothing happens
    await pressPiece(page, /^The page/);
    await expect(piece(page, /^Export/)).toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("Escape");
  });

  for (const theme of ["light", "dark"] as const)
    test(`it can be read, ${theme}`, async ({ page }) => {
      await page.addInitScript((to) => localStorage.setItem("hadi.nexus.theme", JSON.stringify(to)), theme);
      await opened(page, "/orders");
      await wheel(page, await middle(row(page, 2)));
      await readable(page, ".nx-ring-over");
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(150);
      await readable(page, ".nx-ring-over");
      expect(await ring(page).getByRole("menuitem").evaluateAll((all) => all.flatMap((e) => (e.scrollWidth > e.clientWidth + 1 ? [e.textContent] : [])))).toEqual([]);
    });
});

test.describe("on a phone", () => {
  test.use(PHONE);
  test("a long press opens it and does not press the row; a finger that moves scrolls", async ({ page }) => {
    await opened(page, "/orders").catch(() => undefined);
    const first = page.locator(".nx-list :is(tbody tr[data-row], li)").nth(1);
    const at = await middle(first);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", y = at.y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: at.x, y }] });
    await touch("touchStart");
    await expect(about(page)).toBeVisible();
    await touch("touchEnd");
    await expect(about(page)).toBeVisible();
    await expect(about(page)).toContainText("Order");
    await inside(page);
    await expect(page.locator("aside.hd-panel")).toHaveCount(0);
    const to = await middle(piece(page, /^Open it/));
    await page.touchscreen.tap(to.x, to.y);
    await expect(page.locator("aside.hd-panel")).toBeVisible();
    await page.goBack();
    await touch("touchStart");
    await touch("touchMove", at.y - 40);
    await page.waitForTimeout(600);
    await expect(ring(page)).toHaveCount(0);
    await touch("touchEnd");
  });

  test("a finger on words marks them, and one that the system took away chooses nothing", async ({ page }) => {
    await page.goto("/guide");
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchEnd" | "touchCancel", at?: { x: number; y: number }) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [at] : [] });
    await touch("touchStart", await middle(page.locator("#hd-main p, #hd-main li").first()));
    await page.waitForTimeout(600);
    await expect(ring(page)).toHaveCount(0);
    await touch("touchEnd");
    await opened(page, "/orders").catch(() => undefined);
    const at = await middle(page.locator(".nx-list :is(tbody tr[data-row], li)").nth(4));
    await touch("touchStart", at);
    await expect(about(page)).toBeVisible();
    await touch("touchCancel");
    await page.evaluate(() => {
      for (const [type, y] of [["pointermove", 8], ["pointerup", 30]] as const) window.dispatchEvent(new PointerEvent(type, { clientX: 20, clientY: y, pointerType: "touch", isPrimary: true }));
    });
    await expect(about(page)).toBeVisible();
    await expect(page.locator("aside.hd-panel")).toHaveCount(0);
  });

  test("the button has the same as a list, and the bar of a macro fits", async ({ page }) => {
    await page.goto("/shortages");
    await page.getByRole("button", { name: "Actions", exact: true }).tap();
    const list = page.locator(".nx-ring-list");
    await list.getByRole("menuitem", { name: "Macros" }).tap();
    await list.getByRole("menuitem", { name: "Before the meeting" }).tap();
    await expect(page.getByRole("region", { name: "Macro Before the meeting" })).toContainText("1 of 3");
    await inside(page);
    await page.getByRole("button", { name: "Next" }).tap();
    await expect(page).toHaveURL(/orders\?view=short/);
    await lastRowIsFree(page);
    await readable(page, ".nx-macro");
  });
});
