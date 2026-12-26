/** What changed since the plan before, the stars and the notes (R071 to R073) in a browser, with the made-up answers of src/made. */
import { expect, type Page } from "@playwright/test";
import { choose } from "./choose";
import { cut, inside, PHONE, readable, SCREENS, test, wider } from "./made";

const panel = (page: Page) => page.getByRole("complementary").or(page.getByRole("dialog")); // on a phone it covers the page
const star = (page: Page, name: string) => page.locator("main").getByRole("button", { name: `Follow ${name}`, exact: true }).first();
const open = async (page: Page, path: string) => {
  await page.goto(path);
  await expect(page.locator("main .hd-loading")).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByRole("button", { name: /^Follow/ }).first()).toBeAttached({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
};
/** What of the marks is drawn outside its cell, or over another mark. */
const astray = (page: Page) =>
  page.locator("td:has(.nx-marks)").evaluateAll((cells) => cells.flatMap((cell) => {
    const room = cell.getBoundingClientRect();
    const all = [...cell.querySelectorAll(".nx-marks > *")].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
    return all.some((r, i) => r.left < room.left - 0.5 || r.right > room.right + 0.5 || r.top < room.top - 0.5 || r.bottom > room.bottom + 0.5 || (i > 0 && r.left < all[i - 1]!.right - 0.5)) ? [cell.closest("tr")!.textContent] : [];
  }));

const PAGES = ["/orders", "/orders?open=P/MO/26001", "/materials?view=all", "/materials?view=all&open=OM-0001%7CL", "/following", "/following?view=materials", "/following?made=nobefore"];
for (const { name, of } of SCREENS)
  for (const theme of ["light", "dark"] as const)
    test.describe(`${name}, ${theme}`, () => {
      test.use({ ...of, colorScheme: theme });
      for (const at of PAGES)
        test(`${at} is whole and can be read`, async ({ page }) => {
          await page.goto(at);
          await expect(page.locator("main .hd-loading")).toHaveCount(0, { timeout: 20_000 });
          if (at.includes("open=")) await expect(panel(page).getByRole("heading", { name: /note/i }).first()).toBeVisible();
          else if (at.includes("nobefore")) await expect(page.getByText("You follow no order")).toBeVisible();
          else await expect(page.locator(".nx-list :is(.nx-star, .nx-became, .nx-noted)").first()).toBeAttached();
          await readable(page);
          for (const letters of ["Windows", "wide"]) {
            if (letters === "wide") await wider(page);
            await inside(page);
            expect(await astray(page)).toEqual([]);
            if (!at.startsWith("/following")) continue;
            if (name !== "390") expect(await cut(page)).toEqual([]);
            expect(await page.evaluate(() => document.scrollingElement!.scrollHeight - innerHeight)).toBe(0); // the cards move, and not the page
            if (name === "390") expect(await page.locator("li .nx-one").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))).toEqual([]);
          }
        });
    });

test("a star goes on by key without opening the row, stands on Following, and is taken off there", async ({ page }) => {
  await open(page, "/orders");
  const one = star(page, "P/MO/26043");
  await one.focus();
  expect(await one.evaluate((e) => getComputedStyle(e).opacity)).toBe("1"); // whoever comes by key sees it as with the mouse
  await page.keyboard.press("Space");
  await expect(one).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await page.getByRole("navigation").getByRole("link", { name: "Following" }).click();
  await expect(star(page, "P/MO/26043")).toHaveAttribute("aria-pressed", "true");
  await star(page, "P/MO/26043").click();
  await expect(star(page, "P/MO/26043")).toHaveAttribute("aria-pressed", "false");
});

test("the count at the foot and the filter agree", async ({ page }) => {
  await open(page, "/orders?view=all");
  const foot = page.locator(".nx-marks-foot");
  const said = Number((await foot.getByRole("button", { name: /got worse$/ }).innerText()).split(" ")[0]);
  await foot.getByRole("button", { name: /got worse$/ }).click();
  await expect(page).toHaveURL(/mark=worse/);
  await expect(page.locator(".nx-list tbody .nx-became")).toHaveCount(said);
  await page.getByRole("button", { name: /^Filters/ }).click();
  await choose(page.getByRole("combobox", { name: "Marks" }), "I follow");
  await expect(page).toHaveURL(/mark=followed/);
  await expect(page.locator(".nx-list tbody .nx-star[aria-pressed=false]")).toHaveCount(0);
  await expect(page.locator(".nx-list tbody .nx-star[aria-pressed=true]").first()).toBeVisible();
});

test("the arrow says beside the mouse how it stood", async ({ page }) => {
  await open(page, "/orders?view=all&mark=better");
  await page.locator(".nx-list tbody .nx-became").first().hover();
  await expect(page.getByRole("tooltip").filter({ visible: true }).first()).toContainText(/^(Got better)?.*Was “/);
});

test("a note is written, seen beside its row, and taken back after a question", async ({ page }) => {
  await open(page, "/orders?open=P/MO/26043");
  const p = panel(page).first();
  await p.getByRole("textbox", { name: "Write a note for the team" }).fill("Call them on Sunday");
  await p.getByRole("button", { name: /^Add/ }).click();
  await expect(p.getByRole("heading", { name: "1 note" })).toBeVisible();
  await expect(page.locator(".nx-list tbody tr", { hasText: "P/MO/26043" }).locator(".nx-noted")).toBeVisible();
  await p.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Take it back" }).click();
  await expect(p.getByText("Call them on Sunday")).toHaveCount(0);
});

test.describe("with a finger", () => {
  test.use(PHONE);
  test("the star is pressed in the panel, where it is large enough, and then stands on the card", async ({ page }) => {
    await open(page, "/orders?open=P/MO/26043");
    const one = page.getByRole("button", { name: /^Follow(ing)? P\/MO\/26043$/ });
    expect((await one.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await one.tap();
    await expect(one).toHaveAttribute("aria-pressed", "true");
    await page.goto("/following"); // the made-up answers begin anew with each page that is loaded
    await expect(page.getByText("P/MO/26001")).toBeVisible();
    await page.goto("/orders?mark=followed&view=all");
    await expect(page.locator(".nx-marks-line .nx-star").first()).toBeVisible();
  });
});
