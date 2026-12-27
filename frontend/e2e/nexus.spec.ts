import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { asOnWindows } from "./windows";
import { choose } from "./choose";

const samples = process.env.NEXUS_SAMPLES!;
const files = readdirSync(samples).map((f) => join(samples, f));
const many = process.env.NEXUS_MANY!;
const password = "Ann-chose-this-2030";

/** Every head of every table on the page is whole, whatever is open beside it. A tenth of a pixel is enough for an “…”. */
async function whole(page: Page, where: string) {
  const cut = await page.getByRole("columnheader").evaluateAll((heads) =>
    heads.flatMap((h) => {
      const texts = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
      for (let t = texts.nextNode(); t; t = texts.nextNode()) {
        const line = document.createRange();
        line.selectNodeContents(t);
        let box = t.parentElement!;
        while (box !== h && getComputedStyle(box).overflowX === "visible") box = box.parentElement!;
        if (line.getBoundingClientRect().width > box.getBoundingClientRect().width + 0.02) return [h.textContent];
      }
      return [];
    }),
  );
  expect(cut.map((h) => `${where}: “${h}” is cut`)).toEqual([]);
}
/**
 * A figure that is cut reads as another one: “1,234,5…”, or “223” of 223,087 at the edge of a list. Every one that is
 * drawn stands on one line and whole in each box that would cut it. Only a list that can be moved may cut one, at its far
 * edge or under a column that stays, and there a fade has to stand over it (edge.ts).
 * What is wholly out of sight in a box that can be moved is no fault. Only what a test opens is seen.
 */
const figures = async (page: Page, where: string) =>
  expect(async () => {
    const cut = await page.evaluate(() => {
      const cut: string[] = [];
      const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let t = texts.nextNode(); t; t = texts.nextNode()) {
        const of = t.parentElement!;
        if (!of.checkVisibility({ visibilityProperty: true })) continue; // on a phone the list stays unseen under the panel that stands in its place
        if (of.closest(".nx-one, .nx-lines-2, .nx-name[title], .hd-sr, .hd-tabs")) continue; // a description is cut on purpose, and whole in its title; the row of tabs moves under a thumb
        for (const found of t.nodeValue!.matchAll(/−?\d(?:[\d,.]*\d)?/g)) {
          const line = document.createRange();
          line.setStart(t, found.index);
          line.setEnd(t, found.index + found[0].length);
          const at = line.getBoundingClientRect();
          if (!at.width) continue;
          const stays = [...(of.closest("tr")?.querySelectorAll("[data-pin]") ?? [])].filter((c) => getComputedStyle(c).position === "sticky" && c.computedStyleMap().get("inset-inline-start")?.toString() !== "auto");
          const under = stays.at(-1)?.getBoundingClientRect().right ?? 0;
          const stands = stays.some((c) => c.contains(of));
          if (stays.length && !stands && at.right <= under + 0.5) continue; // wholly under them, so out of sight
          const say = (how: string) => cut.push(`${found[0]} of “${t.nodeValue!.trim()}” ${how}`);
          if (new Set([...line.getClientRects()].map((r) => Math.round(r.top))).size > 1) say("is broken over two lines");
          for (let box = of; box !== document.body; box = box.parentElement!) {
            const css = getComputedStyle(box);
            if (css.display === "inline" || css.display === "contents") continue;
            const room = box.getBoundingClientRect();
            const cell = /^T[DH]$/.test(box.tagName);
            const moves = /auto|scroll/.test(css.overflowX);
            const left = room.left + box.clientLeft + (cell ? parseFloat(css.paddingLeft) : 0);
            const faded = moves && !!box.closest(".nx-list[data-more]") && at.left < room.left + box.clientLeft + box.clientWidth;
            const right = moves ? room.left + box.clientLeft + box.clientWidth : room.right - parseFloat(css.borderRightWidth) - (cell ? parseFloat(css.paddingRight) : 0); // without its scroll bar
            if (css.overflowX !== "visible" && (at.left < left - 0.02 || (at.right > right + 0.02 && !faded)) && !(moves && (at.right <= left + 0.5 || at.left >= right - 0.5))) say(`is cut by ${box.tagName}.${box.className}`);
            if (/hidden|clip/.test(css.overflowY) && (at.top < room.top - 1 || at.bottom > room.bottom + 1)) say(`is cut in height by ${box.tagName}.${box.className}`);
          }
          if (stays.length && !stands && !of.closest(".nx-list[data-moved]") && at.left < under - 0.5 && at.right > under + 0.5) say("is half under a column that stays");
        }
      }
      return cut;
    });
    expect(cut.map((f) => `${where}: ${f}`)).toEqual([]);
  }).toPass({ timeout: 2000 });
/** Nothing in a side panel has to be looked for by moving its table sideways. */
async function fits(page: Page) {
  const wide = await page.getByRole("complementary").getByRole("table").evaluateAll((tables) => tables.filter((t) => t.parentElement!.scrollWidth > t.parentElement!.clientWidth + 1).map((t) => t.getAttribute("aria-label") ?? "a table"));
  expect(wide).toEqual([]);
}
/** Only a table, and the tabs above it, may be moved sideways: never the page, where a button could stand out of sight. */
async function inside(page: Page, where: string) {
  const wide = await page.locator(".nx-scroll, .hd-panel-body, .hd-dialog").evaluateAll((boxes) => boxes.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => `${b.className} is ${b.scrollWidth} wide in ${b.clientWidth}`));
  expect(wide.map((w) => `${where}: ${w}`)).toEqual([]);
}
async function moves(page: Page, where: string) {
  const list = page.locator(".nx-list .hd-scroll");
  const left = () => list.evaluate((box) => box.scrollLeft);
  const most = await list.evaluate((box) => box.scrollWidth - box.clientWidth);
  for (const by of [130, 170, 2000, -110, -165, -200, -2000]) {
    const from = await left();
    await page.mouse.wheel(by, 0);
    await page.waitForTimeout(400);
    await figures(page, `${where}, moved by ${by}`);
    // As far as it was turned, and it stays there: nothing pulls it to a column.
    expect(Math.abs((await left()) - Math.min(most, Math.max(0, from + by))), `${where}, moved by ${by} from ${from}`).toBeLessThanOrEqual(1);
  }
}
async function picture(page: Page, name: string) {
  await page.screenshot({ path: `pictures/${name}.jpg`, type: "jpeg", quality: 60 });
  await whole(page, name);
  await figures(page, name);
  await inside(page, name);
}
/** Nobody fills the day in for the person. */
async function today(page: Page) {
  if (!(await page.getByText("Choose a date").count())) return;
  await page.getByText("Choose a date").click();
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Riyadh" }).format(new Date());
  await page.getByRole("grid").getByRole("button", { name: day, exact: true }).click();
}
/** The day before today, also on the first of a month. */
async function yesterday(page: Page) {
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Riyadh" }).format(Date.now() - 86_400_000);
  await page.getByText("Choose a date").click();
  const button = page.getByRole("grid").getByRole("button", { name: day, exact: true });
  if (!(await button.count())) await page.getByRole("button", { name: "Previous month" }).click();
  await button.click();
}
/** What waits in the corner for a moment stands over nothing that is looked at here. */
async function quiet(page: Page) {
  for (const close of await page.locator(".hd-toast button").all()) await close.click().catch(() => undefined);
}
async function readable(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
}
/** On a phone the account stands behind the menu. */
async function account(page: Page) {
  if (page.viewportSize()!.width < 1024) await page.getByRole("button", { name: /menu/i }).first().click();
  await page.getByRole("button", { name: /Account of/ }).click();
}
async function theme(page: Page, name: "Light" | "Dark") {
  await account(page);
  await page.getByRole("menuitem", { name }).click();
  await expect(page.locator(".hd-root[data-theme]").first()).toHaveAttribute("data-theme", name.toLowerCase());
  await closed(page);
}
/** The menu of a phone. The first Escape closes the hint of the button that has the focus. */
const closed = (page: Page) =>
  expect(async () => {
    if (await page.locator(".hd-drawer").count()) await page.keyboard.press("Escape");
    expect(await page.locator(".hd-drawer").count()).toBe(0);
  }).toPass({ timeout: 8000 });

test.describe.configure({ mode: "serial" });
let page: Page;
const faults: string[] = [];
test.beforeAll(async ({ browser }) => {
  page = await (await asOnWindows(await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-GB", timezoneId: "Asia/Riyadh", reducedMotion: "reduce" }))).newPage();
  page.on("pageerror", (e) => faults.push(e.message));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("status of 4") && faults.push(m.text()));
});
test.afterAll(() => expect(faults).toEqual([]));

test("signs in and chooses a password of one's own", async () => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
  await picture(page, "1-sign-in");
  await readable(page, "sign-in");
  await page.getByLabel(/name/i).first().fill("ann");
  await page.locator('input[type="password"]').fill("not-this-one");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByText(/not right|wrong/i)).toBeVisible();
  await page.locator('input[type="password"]').fill("Try-Nexus-2030");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByLabel("The password you were given")).toBeVisible();
  await picture(page, "1b-first-password");
  await readable(page, "first password");
  await page.getByLabel("The password you were given").fill("Try-Nexus-2030");
  await page.getByLabel("New password", { exact: true }).fill(password);
  await page.getByLabel("New password again").fill(password);
  await page.getByRole("button", { name: "Save the password" }).click();
  await expect(page.getByText("No plan yet")).toBeVisible();
  await picture(page, "1c-no-plan-yet");
  await readable(page, "no plan yet");
});

test("takes the files, shows what they say, and publishes", async () => {
  await page.getByRole("link", { name: "Upload the Odoo files" }).click();
  await page.locator('input[type="file"]').setInputFiles(files);
  await picture(page, "2-data-upload");
  await today(page);
  await page.getByRole("button", { name: "Check the files" }).click();
  await expect(page.getByRole("button", { name: /^Publish the plan of/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "What was found in the new files" })).toBeVisible();
  // The day stands large before publishing, and on the button too.
  const day = (await page.getByRole("group", { name: "The day of the files" }).locator(".hd-figure-lg").innerText()).trim();
  expect(day).toMatch(/^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]+ \d{4}$/);
  await expect(page.getByText("Today", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: `Publish the plan of ${day}`, exact: true })).toBeVisible();
  await quiet(page);
  await picture(page, "3-data-preview");
  await page.getByRole("button", { name: /^Publish the plan of/ }).click();
  await expect(page.getByText("The plan in use", { exact: true })).toBeVisible();
  await quiet(page);
  await picture(page, "3b-data");
  await page.getByText("Deliveries and stock report differ").click();
  await expect(page.getByRole("complementary").getByText("PRESSBOARD-3").first()).toBeVisible();
  await picture(page, "4-data-findings");
  await fits(page);
  await readable(page, "data");
});

test("keeps the plan in use when files are bad", async () => {
  await page.locator('input[type="file"]').setInputFiles(["a", "b", "c", "d"].map((n) => ({ name: `${n}.xlsx`, mimeType: "application/octet-stream", buffer: readFileSync(files[0]!) })));
  await today(page);
  await page.getByRole("button", { name: "Check the files" }).click();
  await expect(page.getByText(/were not taken|same file|twice/i).first()).toBeVisible({ timeout: 30_000 });
  await picture(page, "4b-data-refused");
  await page.reload();
  await expect(page.getByText("The plan in use", { exact: true })).toBeVisible();
  const close = page.getByRole("button", { name: "Close", exact: true });
  if (await close.isVisible()) await close.click();
});

test("refuses files of an earlier day, the same ones too, and says what can be done", async () => {
  await page.goto("/data");
  await page.locator('input[type="file"]').setInputFiles(files);
  await yesterday(page);
  await page.getByRole("button", { name: "Check the files" }).click();
  const why = page.getByText(/files of an earlier day are not published/);
  await expect(why).toContainText("No other plan that is kept is old enough to go back to");
  await expect(why).toBeInViewport();
  await picture(page, "4c-data-earlier-day");
  await page.reload();
  await expect(page.getByRole("group", { name: "The day of the files" })).toBeHidden(); // nothing waits
});

test("shows the tour once: at the first page after the first sign-in that has a plan", async () => {
  const tour = page.locator(".nx-tour-card");
  await page.goto("/");
  await expect(tour.getByRole("heading", { name: "Begin the day here" })).toBeVisible();
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/orders$/);
  const kept = page.waitForResponse((r) => r.url().endsWith("/api/me/own") && r.ok());
  await tour.getByRole("button", { name: "Skip the tour" }).click();
  await expect(page).toHaveURL(/\/overview$/);
  await kept;
  // The account holds it, and not this browser: another computer does not show it either.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator(".nx-hero")).toBeVisible();
  await expect(tour).toHaveCount(0);
});

test("shows what runs short, why, and what to do", async () => {
  await page.getByRole("navigation").getByRole("link", { name: "Explorer" }).click();
  await expect(page.getByRole("table", { name: "Material Explorer: Runs short" })).toBeVisible();
  await quiet(page);
  await picture(page, "5-materials");
  // Two columns that stay, what there is, and three whole months (T072).
  const third = (await page.locator("th[scope=col]:not(.hd-lead)").nth(4 + 3 * 3 - 1).boundingBox())!;
  expect(third.x + third.width).toBeLessThan(1441);
  await readable(page, "materials");
  await page.getByRole("table").getByText(/^[A-Z]+-/).first().click();
  await expect(page.getByRole("heading", { name: "What to do" })).toBeVisible();
  await picture(page, "6-material");
  await fits(page);
  await readable(page, "material");
  await theme(page, "Dark");
  await picture(page, "7-material-dark");
  await readable(page, "material, dark");
  await page.goBack();
  await expect(page.getByRole("heading", { name: "What to do" })).toBeHidden();
  await readable(page, "materials, dark");
  await page.goto("/data");
  await expect(page.getByText("The plan in use", { exact: true })).toBeVisible();
  await picture(page, "7b-data-dark");
  await readable(page, "data, dark");
  await page.goto("/materials");
  await expect(page.getByRole("table", { name: "Material Explorer: Runs short" })).toBeVisible();
});

test("narrows by what is to be done, and the address keeps it", async () => {
  await choose(page.getByRole("combobox", { name: "Action" }), "Purchase required");
  await expect(page).toHaveURL(/do=buy/);
  const table = page.getByRole("table", { name: "Material Explorer: Runs short" });
  const some = await table.locator("tbody tr strong").allInnerTexts();
  await page.reload();
  await expect(table.locator("tbody tr strong")).toHaveText(some);
  await table.locator("tbody tr strong").first().click();
  await expect(page.getByRole("complementary").getByText("Purchase required")).toBeVisible();
  await page.getByRole("complementary").getByRole("button", { name: "Close" }).click();
  await choose(page.getByRole("combobox", { name: "Action" }), "");
});

test("gives the same rows to Excel", async () => {
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  const file = await saved;
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
  const inFile = execFileSync("python3", ["-c", "import sys, openpyxl; print('\\n'.join(r[0].value for r in openpyxl.load_workbook(open(sys.argv[1], 'rb'))['Data'].iter_rows(min_row=2)))", (await file.path())!], { encoding: "utf8" });
  const onScreen = await page.getByRole("table", { name: "Material Explorer: Runs short" }).locator("tbody tr > th").allInnerTexts();
  expect(inFile.trim().split("\n")).toEqual(onScreen.map((t) => t.trim()).filter(Boolean));
  expect(onScreen.length).toBeGreaterThan(3);
});

test("finds a material from the keyboard", async () => {
  await page.keyboard.press("Control+K");
  await page.keyboard.type("bushing 36");
  await expect(page.getByRole("option", { name: /BUSH-MV-36/ })).toBeVisible();
  await picture(page, "8-search-dark");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "BUSH-MV-36" })).toBeVisible();
});

test("works on a phone", async () => {
  await theme(page, "Light");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/materials");
  await expect(page.getByRole("table").or(page.getByRole("list")).first()).toBeVisible();
  await picture(page, "9-phone-materials");
  const short = (await page.getByRole("columnheader", { name: "Short" }).boundingBox())!;
  expect(short.x + short.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByText(/^[A-Z]+-[A-Z0-9.-]+$/).first().click();
  await expect(page.getByRole("heading", { name: "What to do" })).toBeVisible();
  await picture(page, "10-phone-material");
  await theme(page, "Dark");
  await picture(page, "11-phone-material-dark");
  await readable(page, "phone, dark");
  await page.goto("/data");
  await expect(page.getByText("The plan in use", { exact: true })).toBeVisible();
  await picture(page, "12-phone-data-dark");
  await theme(page, "Light");
  await picture(page, "13-phone-data");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto("/materials");
  await expect(page.getByRole("table").first()).toBeVisible();
  await page.getByRole("button", { name: /search/i }).first().click();
  await page.keyboard.type("oil mineral");
  await page.getByRole("option", { name: /OIL-MIN-01/ }).click();
  await expect(page.getByRole("heading", { name: "OIL-MIN-01" })).toBeVisible();
  await readable(page, "phone");
});

test("holds as many materials as a plant has, with long codes and names, on every width", async () => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/data");
  await page.locator('input[type="file"]').setInputFiles(readdirSync(many).map((f) => join(many, f)));
  await today(page);
  await page.getByRole("button", { name: "Check the files" }).click();
  await expect(page.getByRole("button", { name: /^Publish the plan of/ })).toBeVisible({ timeout: 45_000 });
  await quiet(page);
  await picture(page, "14-preview-against-the-plan-in-use");
  await page.getByRole("button", { name: /^Publish the plan of/ }).click();
  await expect(page.getByRole("heading", { name: "Other plans" })).toBeVisible();
  await quiet(page);
  await picture(page, "15-data-two-plans");
  await page.goto("/materials?view=all");
  const table = page.getByRole("table", { name: "Material Explorer: All" });
  await expect(table).toBeVisible();
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await picture(page, `16-many-${width}`);
  }
  // On paper every row stands, not only those in sight (hadi-ui), under the name of the page and the day of its files.
  await page.goto("/materials");
  const short = page.getByRole("table", { name: /^Material Explorer/ });
  await expect(short.locator("tbody tr").nth(20)).toBeVisible();
  const all = Number((await page.locator(".nx-list .hd-table-foot").innerText()).match(/([\d,]+) materials/)![1]!.replace(",", ""));
  await page.evaluate(() => addEventListener("beforeprint", () => { document.body.dataset.printed = String(document.querySelectorAll(".nx-list tbody tr:not([aria-hidden]) th").length); }));
  await page.pdf();
  expect(all).toBeGreaterThan(200);
  expect(Number(await page.evaluate(() => document.body.dataset.printed))).toBe(all);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".nx-paper")).toHaveCSS("display", "block");
  await page.emulateMedia({ media: null });
  // Twelve months are drawn smaller than a list as a rule is, so that the last of them stands on the sheet too.
  const small = () => page.evaluate(() => Number(document.documentElement.style.getPropertyValue("--nx-paper")));
  expect(await small()).toBeGreaterThan(0.4);
  await page.goto("/materials?months=12");
  await expect(short.locator("tbody tr").nth(20)).toBeVisible();
  await page.pdf();
  expect(await small()).toBeLessThan(0.45);
  await expect(page.locator(".nx-paper")).toHaveAttribute("data-says", /Material Explorer · Runs short · 12 months · files of/);
  // Procurement is a table again, so its headings stand on every sheet, and its head line says what was chosen.
  await page.goto("/procurement?action=late");
  await expect(page.locator(".nx-groups tbody th").first()).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".nx-groups thead")).toHaveCSS("display", "table-header-group");
  await expect(page.locator(".nx-paper")).toHaveAttribute("data-says", /Procurement · By Supplier, Late delivery · 6 months/);
  await page.emulateMedia({ media: null });
  // The largest figures the sample holds, seven digits of them below zero.
  await page.goto("/materials?view=all&q=millions");
  await expect(table.getByText(/^−\d,\d{3},\d{3}$/).first()).toBeVisible();
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await picture(page, `16b-millions-${width}`);
  }
  // The same exact, in the details: six and seven figures with two decimals.
  await page.goto("/materials?view=all&q=weighed");
  await table.getByText(/^Z-\d+$/).first().click();
  const months = page.getByRole("table", { name: /month by month/ });
  await expect(months.getByText(/^\d{3},\d{3}\.\d\d$/).first()).toBeVisible();
  for (const width of [1280, 1440, 1920, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(months).toBeVisible();
    await picture(page, `16c-tons-${width}`);
    await fits(page);
    await page.getByRole("table", { name: /^Orders that need/ }).scrollIntoViewIfNeeded();
    await picture(page, `16d-tons-orders-${width}`);
    if (width < 1000) continue;
    // Moved on and back beside the details, by less than a column.
    await table.locator("tbody tr").first().hover();
    await moves(page, `tons at ${width}`);
  }
  // Few rows, moved down first: their heads stay in sight, and the list is moved the same.
  await page.setViewportSize({ width: 1280, height: 620 });
  await expect.poll(() => table.evaluate((t) => t.scrollHeight - t.parentElement!.clientHeight)).toBeGreaterThan(100);
  await table.locator("tbody tr").first().hover();
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(250);
  await moves(page, "few rows, moved down");
  // On a phone without the details, and down again from the far edge, where a thumb is: nothing there may stand in the way.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/materials?view=all");
  await expect(table).toBeVisible();
  await page.mouse.move(385, 600);
  await moves(page, "list at 390");
  await page.mouse.wheel(130, 0);
  await page.waitForTimeout(250);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => table.evaluate((t) => t.parentElement!.scrollTop + scrollY)).toBeGreaterThan(300);
  await picture(page, "16e-many-moved-390");
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/materials?view=all");
  await expect(table).toBeVisible();
  // Down to the last row: the rows are drawn as they come into sight.
  await table.locator("tbody tr").first().hover();
  await page.mouse.wheel(0, 200_000);
  await page.waitForTimeout(400);
  await picture(page, "17-many-foot-1920");
  // A row half under the heads counts as one that is too small to press, so it is moved whole into sight first; one that
  // lies under them, with a head over a part of its button, counts so too, and is out of the look.
  await table.evaluate((t) => {
    // The cells of the head stay in sight, not their row.
    const heads = t.querySelector("thead tr:last-child th")!.getBoundingClientRect().bottom;
    const half = [...t.querySelectorAll("tbody tr")].map((r) => r.getBoundingClientRect()).find((r) => r.top < heads && r.bottom > heads);
    if (half) t.parentElement!.scrollTop -= heads - half.top;
    for (const r of t.querySelectorAll<HTMLElement>("tbody tr")) if (r.getBoundingClientRect().top < heads - 1) r.style.visibility = "hidden";
  });
  await readable(page, "many");
  await page.mouse.wheel(0, -200_000);
  await table.getByText(/LONG-CODE/).first().click();
  await expect(page.getByRole("heading", { name: "What to do" }).or(page.getByRole("heading", { name: /Month by month/ })).first()).toBeVisible();
  await picture(page, "18-long-words-1920");
  await page.setViewportSize({ width: 1280, height: 900 });
  await picture(page, "19-long-words-1280");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/materials?view=wait");
  await expect(page.getByText("if it comes").first()).toBeVisible();
  await picture(page, "19b-waits-for-a-delivery");
  await page.goto("/materials?view=all&q=nothing-is-called-this");
  await expect(page.getByText("No material fits")).toBeVisible();
  await picture(page, "20-nothing-found");
});

test("cuts no figure where scroll bars take room, as on Windows", async ({ playwright }) => {
  // The browser of a test hides them otherwise, and with them what they cover.
  const real = await playwright.chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  const there = await (await asOnWindows(await real.newContext({ storageState: await page.context().storageState(), baseURL: new URL(page.url()).origin }))).newPage();
  for (const [width, height] of [[1280, 720], [1440, 900], [1920, 945]] as const) {
    await there.setViewportSize({ width, height });
    for (const search of ["weighed", "millions"]) {
      await there.goto(`/materials?view=all&q=${search}`);
      await there.getByRole("table", { name: "Material Explorer: All" }).locator("tbody tr strong").first().click();
      const months = there.getByRole("table", { name: /month by month/ });
      await expect(months).toBeVisible();
      expect(await months.evaluate((t) => { const body = t.closest<HTMLElement>(".hd-panel-body")!; return body.offsetWidth - body.clientWidth; }), "a bar that takes room").toBeGreaterThan(5);
      // A bar on Windows is up to 17 wide, and the one here less.
      await there.addStyleTag({ content: ".hd-panel-body::-webkit-scrollbar { inline-size: 17px }" });
      await picture(there, `20b-bars-${search}-${width}`);
      await fits(there);
    }
  }
  await real.close();
});

test("is whole in the dark, in what opens over a page, and at the door", async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/materials?view=all&q=x-0004");
  await expect(page.getByRole("table", { name: "Material Explorer: All" }).getByText("X-0004", { exact: true })).toBeVisible();
  await picture(page, "21-one-row");
  await page.goto("/materials");
  await theme(page, "Dark");
  await picture(page, "22-materials-dark");
  await page.getByRole("button", { name: /Account of/ }).click();
  await picture(page, "23-account-menu-dark");
  await readable(page, "account menu, dark");
  await page.getByRole("menuitem", { name: "Change my password" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await picture(page, "24-change-password-dark");
  await readable(page, "change password, dark");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("checkbox", { name: "Short from" }).check();
  await picture(page, "25-columns-dark");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Filter: Short from" }).click();
  await picture(page, "26-column-filter-dark");
  await readable(page, "column filter, dark");
  await page.keyboard.press("Escape");
  await page.getByRole("table").getByText(/^[W-Z]-\d+$/).first().click();
  const balance = page.getByRole("table", { name: /month by month/ }).locator("tbody").getByRole("button").first();
  await balance.click();
  await expect(page.getByText("Deliveries usable this month")).toBeVisible();
  await picture(page, "27-a-figure-explains-itself-dark");
  await readable(page, "a figure explains itself, dark");
  await page.goto("/data");
  await page.getByRole("button", { name: "Use this plan" }).first().click();
  await expect(page.getByRole("alertdialog").or(page.getByRole("dialog"))).toBeVisible();
  await picture(page, "28-use-this-plan-dark");
  await page.getByRole("button", { name: "Use this plan" }).last().click();
  await expect(page.getByText(/^The plan of .* is in use\.$/)).toBeVisible();
  await quiet(page);
  await page.locator('input[type="file"]').setInputFiles(readdirSync(many).map((f) => join(many, f)));
  await today(page);
  await page.getByRole("button", { name: "Check the files" }).click();
  await expect(page.getByRole("button", { name: /^Publish the plan of/ })).toBeVisible({ timeout: 45_000 });
  await quiet(page);
  await picture(page, "29-preview-dark");
  await readable(page, "preview, dark");
  await page.setViewportSize({ width: 390, height: 844 });
  await picture(page, "30-phone-preview-dark");
  const news = (await page.getByRole("columnheader", { name: "New plan" }).boundingBox())!;
  expect(news.x + news.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // It asks first: a “no” leaves the upload where it is, a “yes” deletes it and nothing else.
  const drop = page.getByRole("button", { name: "Drop the upload" });
  await drop.click();
  await expect(page.getByRole("alertdialog", { name: "Drop the upload?" })).toBeVisible();
  await picture(page, "30a-phone-drop-asks-dark");
  await readable(page, "drop asks, dark");
  // A message that comes meanwhile stands over neither answer: a press on its cross would go through to the one below.
  await page.route("**/api/revision*", (r) => r.fulfill({ status: 400, json: { code: "offline", message: "" } }));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const message = page.locator(".hd-toast").filter({ hasText: "Nexus does not answer" });
  await expect(message).toBeVisible();
  const [said, keep] = [(await message.boundingBox())!, (await page.getByRole("button", { name: "Keep it" }).boundingBox())!];
  expect(said.y).toBeGreaterThanOrEqual(0);
  expect(said.y + said.height).toBeLessThanOrEqual(keep.y);
  await picture(page, "30a-phone-message-over-a-question-dark");
  await page.unroute("**/api/revision*");
  await message.getByRole("button").last().click();
  await expect(message).toBeHidden();
  await expect(page.getByRole("alertdialog", { name: "Drop the upload?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep it" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: /^Publish the plan of/ })).toBeVisible();
  // Two quick presses are one answer: the second falls neither on the answer again nor on what lies under the question.
  const sent: string[] = [];
  page.on("request", (r) => r.method() !== "GET" && sent.push(r.url()));
  await drop.dblclick();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  expect(sent).toHaveLength(0);
  await page.getByRole("alertdialog").getByRole("button", { name: "Drop the upload" }).dblclick();
  await expect(page.getByText("The upload is dropped. The plan in use did not change.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Publish the plan of/ })).toBeHidden();
  expect(sent).toHaveLength(1);
  await quiet(page);
  // The page ends where the last thing on it does.
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  await page.goto("/materials?view=wait");
  await expect(page.getByRole("table").getByRole("row").nth(1)).toBeVisible();
  await picture(page, "30b-phone-waits-dark");
  await page.goto("/materials");
  await page.getByRole("button", { name: /filter/i }).first().click();
  await picture(page, "31-phone-filters-dark");
  await page.keyboard.press("Escape");
  await page.goto("/materials");
  await account(page);
  await picture(page, "31b-phone-menu-dark");
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
  await picture(page, "32-phone-sign-in-dark");
  await page.setViewportSize({ width: 1440, height: 900 });
  await picture(page, "33-sign-in-dark");
  await readable(page, "sign-in, dark");
});
