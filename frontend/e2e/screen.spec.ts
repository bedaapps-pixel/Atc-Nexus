/** The large screen (T143) in a browser: every page of it stands whole on a television, in a meeting and on a phone, dark and light. */
import { expect, type Page } from "@playwright/test";
import { inside, PHONE, readable, test } from "./made";

const NAMES = ["Where we stand", "Week by week", "Critical materials", "Overdue suppliers", "Product groups", "Shortages over the plans"];
const begin = async (page: Page, chosen: object, at = "/screen?made=") => {
  await page.addInitScript((c) => localStorage.setItem("nexus.screen", c), JSON.stringify({ every: 60, ...chosen }));
  await page.goto(at);
  await expect(page.getByRole("toolbar", { name: "Large screen" })).toBeAttached({ timeout: 20_000 });
};
const turned = async (page: Page, name: string) => {
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(page.locator(".nx-wall-body .hd-loading")).toHaveCount(0);
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity && !a.effect?.getTiming().delay && Number(a.effect?.getTiming().duration) < 3000).map((a) => a.finished.catch(() => undefined))); });
};
/** Nothing is cut, stands outside, or lies over something else. */
const whole = (page: Page, scrolls: boolean) =>
  page.evaluate((scrolls) => {
    const out: string[] = [];
    const wall = document.querySelector(".nx-wall-page")!.getBoundingClientRect();
    const foot = document.querySelector(".nx-wall-page > footer")!.getBoundingClientRect().top;
    const body = [...document.querySelectorAll<HTMLElement>(".nx-wall-body *, .nx-wall-page > header > :is(h1, p), .nx-wall-page > header > p *")].filter((e) => !e.closest(".hd-sr"));
    for (const e of body) {
      const at = e.getBoundingClientRect();
      if (!at.width) continue;
      if (at.right > wall.right + 1 || at.left < wall.left - 1 || (!scrolls && at.bottom > foot + 1)) out.push(`${e.tagName} ${e.textContent!.slice(0, 30)} stands outside`);
      const css = getComputedStyle(e);
      if (!e.closest("svg") && css.display !== "inline" && css.textOverflow !== "ellipsis" && e.scrollWidth > e.clientWidth + 2) out.push(`${e.tagName} ${e.textContent!.slice(0, 30)} is cut`);
    }
    const leaves = body.flatMap((e) => [...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.nodeValue!.trim()).map((n) => { const r = document.createRange(); r.selectNodeContents(n); return { says: n.nodeValue!, at: r.getBoundingClientRect(), of: e }; }));
    leaves.forEach((a, i) => leaves.slice(i + 1).forEach((b) => {
      // A letter fills some two thirds of the height of its line, so only that is held against each other.
      const [air, under] = [0.17 * a.at.height, 0.17 * b.at.height];
      if (Math.min(a.at.right, b.at.right) - Math.max(a.at.left, b.at.left) > 2 && Math.min(a.at.bottom - air, b.at.bottom - under) - Math.max(a.at.top + air, b.at.top + under) > 1) out.push(`“${a.says.slice(0, 30)}” over “${b.says.slice(0, 30)}”`);
    }));
    for (const drawn of document.querySelectorAll(".nx-wall-draw, .nx-stack")) {
      const box = drawn.getBoundingClientRect();
      for (const { says, at, of } of leaves) if (!drawn.contains(of) && Math.min(at.right, box.right, of.closest("small, b, h2")?.getBoundingClientRect().right ?? Infinity) - Math.max(at.left, box.left) > 2 && Math.min(at.bottom, box.bottom) - Math.max(at.top, box.top) > 0.4 * at.height) out.push(`“${says.slice(0, 30)}” over a drawing`);
    }
    return [...new Set(out)];
  }, scrolls);

const WALLS = [
  { name: "television", of: { viewport: { width: 1920, height: 1080 } } },
  { name: "projector", of: { viewport: { width: 1024, height: 768 } } },
  { name: "wide", of: { viewport: { width: 2560, height: 1080 } } },
  { name: "phone", of: PHONE },
];
for (const { name, of } of WALLS)
  test.describe(name, () => {
    test.use(of);
    for (const theme of ["dark", "light"])
      for (const at of ["/screen?made=", "/screen?made=&months=12", "/screen?made=&months=1&group=Power+transformers", "/screen?made=long"])
        test(`every page stands whole, ${theme}, ${at.split("made=")[1]!.replace("&", "") || "as it begins"}`, async ({ page }) => {
          await begin(page, { theme }, at);
          for (const [i, page_] of NAMES.entries()) {
            if (i) await page.keyboard.press("ArrowRight");
            await turned(page, page_);
            await inside(page);
            await expect(async () => expect(await whole(page, name === "phone"), page_).toEqual([])).toPass({ timeout: 4000 });
            if (at.endsWith("made=")) await readable(page);
          }
        });
  });

test.describe("in a room", () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  test("the buttons go when nobody is at it, and come with the mouse", async ({ page }) => {
    await begin(page, {});
    const bar = page.getByRole("toolbar", { name: "Large screen" });
    await page.mouse.move(600, 600);
    await expect(bar).toBeVisible();
    await expect(page.locator(".nx-wall[data-rests]")).toHaveCount(1, { timeout: 8000 });
    await page.mouse.move(700, 640);
    await expect(page.locator(".nx-wall[data-rests]")).toHaveCount(0);
    await bar.getByRole("button", { name: "Set up" }).click();
    await readable(page);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/\/overview/);
    await expect(page.getByRole("navigation").first()).toBeVisible();
  });
  test("its letters are its own, whatever size somebody has for the pages", async ({ page }) => {
    const sizes = () => page.locator(".nx-wall :is(h1, h2, p, strong, td, th)").evaluateAll((all) => all.map((e) => getComputedStyle(e).fontSize));
    await begin(page, {});
    await turned(page, NAMES[0]!);
    const first = await sizes();
    await page.addInitScript(() => localStorage.setItem("hadi.size", JSON.stringify({ text: "larger", room: "comfortable" })));
    await page.goto("/screen?made=");
    await expect(page.locator("html[data-text=larger]")).toHaveCount(1);
    await turned(page, NAMES[0]!);
    expect(await sizes()).toEqual(first);
  });
  test("a plant without a plan has no large screen, and one whose files are old says so", async ({ page }) => {
    await page.goto("/screen?made=noplan");
    await expect(page).toHaveURL(/\/overview|\/materials/);
    await begin(page, {}, "/screen?made=old");
    await expect(page.locator(".nx-wall header [data-tone=warning]")).toBeVisible();
  });
});
