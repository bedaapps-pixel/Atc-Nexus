/** The Data page while files wait to be published: whole on a phone, and the place of somebody who works from the keyboard. */
import { expect, type Page } from "@playwright/test";
import { inside, PHONE, readable, test, wider } from "./made";

/** Files wait, until they are dropped here or, with `somebodyDrops`, by somebody else. */
const waits = (page: Page) =>
  page.addInitScript(() => {
    let made = window.fetch;
    const w = window as unknown as { dropped: boolean };
    w.dropped = false;
    const played = async (url: RequestInfo | URL, init?: RequestInit) => {
      if (/^\/api\/uploads\/9\/withdraw/.test(String(url))) return (w.dropped = true), new Response("{}");
      if (url === "/api/start") return new Response("{}", { status: 404 }); // then the plans are asked for by themselves, below
      const answer = await made(url, init);
      if (!/^\/api\/data/.test(String(url)) || w.dropped) return answer;
      const said = (await answer.json()) as { published: { summary: { conditions: object; findings: object } }[]; upload: unknown };
      const inUse = said.published[0]!;
      const findings = { ...inUse.summary.findings, no_start: 12_345, line_unread: 3 };
      said.upload = { ...inUse, id: 9, state: "ready", cutoff: "2026-12-21", publishedBy: null, publishedAt: null, until: "2026-12-29T09:00:00Z", inUse: false, files: [], summary: { ...inUse.summary, findings, against: { conditions: inUse.summary.conditions } } };
      return new Response(JSON.stringify(said));
    };
    Object.defineProperty(window, "fetch", { get: () => played, set: (f: typeof fetch) => (made = f) });
  });
const publish = (page: Page) => page.getByRole("button", { name: /^Publish the plan of/ });
const drop = (page: Page) => page.getByRole("button", { name: "Drop the upload" }).first();
const somebodyDrops = async (page: Page) => {
  await page.evaluate(() => { (window as unknown as { dropped: boolean }).dropped = true; dispatchEvent(new Event("focus")); });
  await expect(page.locator("form button", { hasText: "Check the files" })).toBeVisible(); // an open question hides the page from getByRole
};
const place = (page: Page) => page.evaluate(() => document.activeElement!.getAttribute("aria-label") ?? document.activeElement!.tagName);

test.beforeEach(async ({ page }) => {
  await waits(page);
  await page.goto("/data");
  await expect(publish(page)).toBeVisible({ timeout: 20_000 });
});

test.describe("with somebody at the keyboard", () => {
  test("who dropped the upload goes on from the new files", async ({ page }) => {
    await drop(page).focus();
    await page.keyboard.press("Enter");
    const sure = page.getByRole("alertdialog").getByRole("button", { name: "Drop the upload" });
    await sure.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Check the files" })).toBeVisible();
    await expect.poll(() => place(page)).toBe("New files");
  });
  test("whoever stood on the upload goes on from there when somebody else drops it", async ({ page }) => {
    await publish(page).focus();
    await somebodyDrops(page);
    await expect.poll(() => place(page)).toBe("New files");
  });
  test("also after “Keep it”, and with the question still open", async ({ page }) => {
    await drop(page).focus();
    await page.keyboard.press("Enter");
    const keep = page.getByRole("alertdialog").getByRole("button", { name: "Keep it" });
    await keep.press("Enter");
    await expect(page.getByRole("alertdialog")).toBeHidden();
    await expect(drop(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await somebodyDrops(page);
    await keep.press("Enter");
    await expect.poll(() => place(page)).toBe("New files");
  });
  test("also out of the open lines of a finding", async ({ page }) => {
    await page.getByRole("table", { name: "Findings in the files" }).locator("tbody tr strong").first().click();
    const close = page.getByRole("complementary").getByRole("button").first();
    await close.focus();
    await somebodyDrops(page);
    await expect(page.getByRole("complementary")).toBeHidden();
    await expect.poll(() => place(page)).toBe("New files");
  });
  test("whoever stands elsewhere stays there, and whoever left by themselves is not called back", async ({ page }) => {
    const link = page.getByRole("navigation").getByRole("link").first();
    await publish(page).focus();
    await link.focus();
    await somebodyDrops(page);
    await expect(link).toBeFocused();
    await page.reload();
    await publish(page).focus();
    await page.getByRole("heading", { name: "The plan in use" }).click();
    await expect(publish(page)).not.toBeFocused();
    const at = await place(page);
    await somebodyDrops(page);
    await page.waitForTimeout(300);
    expect(await place(page)).toBe(at);
  });
});

for (const width of [360, 390, 412])
  test.describe(`${width} wide, with a thumb`, () => {
    test.use({ ...PHONE, viewport: { width, height: 844 } });
    test("every heading and figure of both tables is whole", async ({ page }) => {
      for (const letters of ["Windows", "wide"]) {
        if (letters === "wide") await wider(page);
        const cut = await page.locator("th, td[data-kind=number]").evaluateAll((all) =>
          all.flatMap((cell) => {
            const texts = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
            for (let t = texts.nextNode(); t; t = texts.nextNode()) {
              if (t.parentElement!.closest(".hd-sr")) continue;
              const line = document.createRange();
              line.selectNodeContents(t);
              let box = t.parentElement!;
              while (box !== cell && getComputedStyle(box).overflowX === "visible") box = box.parentElement!;
              const [text, room] = [line.getBoundingClientRect(), box.getBoundingClientRect()];
              if (text.left < room.left - 0.05 || text.right > room.right + 0.05) return [`“${t.nodeValue}”: ${text.width} in ${room.width}`];
            }
            return [];
          }),
        );
        expect(cut, letters).toEqual([]);
        expect(await page.locator(".nx-close .hd-scroll").evaluate((e) => e.scrollWidth - e.clientWidth), "what changes is in sight without moving it").toBeLessThanOrEqual(0);
        await inside(page);
      }
      await readable(page);
      if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/data-${width}.png`, fullPage: true });
    });
  });
