/** The chats of Ask AI: the panel beside the page and over the whole window, the list of the chats, and one that is deleted. On the answers of src/made. */
import { expect, type Page } from "@playwright/test";
import { inside, readable, SCREENS, test } from "./made";

const opens = async (page: Page, phone: boolean) => {
  await page.goto("/orders?view=all&made=talks");
  await expect(page.locator("#hd-main .hd-tab, #hd-main [role=tab]").first()).toBeVisible();
  if (phone) await page.getByRole("button", { name: /Ask AI/ }).first().click();
  else await page.keyboard.press("Control+i");
  await expect(page.locator(".nx-chat")).toBeVisible();
  await page.locator(".nx-chat").getByRole("button", { name: "Chats", exact: true }).click();
  await expect(page.locator(".nx-talks li").first()).toBeVisible();
};
/** What stands in it wider than its place, and is not meant to be moved sideways. */
const tooWide = (page: Page) =>
  page.locator(".nx-chat").evaluate((chat) =>
    [...chat.querySelectorAll<HTMLElement>("*")]
      .filter((e) => { const css = getComputedStyle(e); return e.clientWidth > 0 && css.display !== "inline" && css.overflowX === "visible" && e.scrollWidth > e.clientWidth + 1; })
      .map((e) => `${e.tagName} ${e.className} “${e.textContent?.slice(0, 40)}”`));

for (const { name, of } of SCREENS) {
  const phone = name === "390";
  test.describe(`at ${name}`, () => {
    test.use(of);
    for (const colorScheme of ["light", "dark"] as const)
      test(`the list and an answer can be read, nothing is cut, ${colorScheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await opens(page, phone);
        expect(await tooWide(page)).toEqual([]);
        await readable(page, ".nx-chat");
        // The frame of the box to ask in has its colours, beside the page and over all of it.
        expect(await page.locator(".nx-chat .hd-askbox").evaluate((e) => getComputedStyle(e).backgroundImage)).toContain("conic-gradient");
        await page.locator(".nx-talks li > button:first-child").nth(1).click();
        await expect(page.locator(".nx-chat .hd-assistant-list")).toContainText(/\w{3}/);
        await expect(page.locator(".nx-chat").getByRole("textbox")).toBeVisible();
        expect(await tooWide(page)).toEqual([]);
        await inside(page);
        await readable(page, ".nx-chat");
      });
  });
}

test("over the whole window nothing of the page lies on it, and it goes back beside the page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await opens(page, false);
  await page.locator(".nx-talks li > button:first-child").nth(1).click();
  const chat = page.locator(".nx-chat");
  await chat.getByRole("button", { name: "Full screen" }).click();
  await expect.poll(async () => { const b = (await chat.boundingBox())!; return [b.x, b.y, b.width, b.height].map(Math.round); }).toEqual([0, 0, 1440, 900]);
  // Whatever stands at a point of the window belongs to the chat.
  const others = await page.evaluate(() => {
    const out: string[] = [];
    for (let x = 5; x < innerWidth; x += 45) for (let y = 5; y < innerHeight; y += 45) {
      const at = document.elementFromPoint(x, y);
      if (!at?.closest(".nx-chat")) out.push(`${x} ${y} ${at?.className}`);
    }
    return out;
  });
  expect(others).toEqual([]);
  await chat.getByRole("button", { name: "Beside the page" }).click();
  await expect.poll(async () => (await chat.boundingBox())!.width).toBeLessThan(900);
  await expect(page.getByRole("tab", { name: /^All/ })).toBeVisible();
});

test("a chat is deleted only after a second press, and is gone from the list", async ({ page }) => {
  await opens(page, false);
  const rows = page.locator(".nx-talks li");
  const before = await rows.count();
  const first = rows.filter({ has: page.getByRole("button", { name: /^More for/ }) }).first();
  await first.getByRole("button", { name: /^More for/ }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(rows).toHaveCount(before);
  await page.getByRole("button", { name: "Delete the chat" }).click();
  await expect(rows).toHaveCount(before - 1);
});
