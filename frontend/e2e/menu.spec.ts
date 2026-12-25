/** The menu at the side (menu.css, Models.tsx): how it stands on a screen. Its names and their order: parts.spec.ts. */
import { expect } from "@playwright/test";
import { PHONE, test } from "./made";

for (const height of [720, 939, 940, 945])
  test(`every entry is in sight at ${height}, with room for one more`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height });
    await page.goto("/orders");
    await expect(page.getByRole("navigation").getByRole("link").first()).toBeVisible();
    const { hidden, free, one } = await page.locator(".hd-side").evaluate((side) => {
      const [before, last] = [...side.querySelectorAll(".hd-side-list ul")].slice(-2).map((ul) => ul.getBoundingClientRect());
      return { hidden: side.scrollHeight - side.clientHeight, free: last!.top - before!.bottom, one: side.querySelector(".hd-side-list a")!.getBoundingClientRect().height };
    });
    expect(hidden).toBe(0);
    expect(free).toBeGreaterThan(one + 2);
  });

test("the open page is a tab that reaches the page, and the others do not", async ({ page }) => {
  await page.goto("/orders");
  const gaps = await page.locator(".hd-side").evaluate((side) => [...side.querySelectorAll(".hd-side-list a")].map((a) => [a.hasAttribute("aria-current"), side.getBoundingClientRect().right - a.getBoundingClientRect().right]));
  for (const [open, gap] of gaps) expect(gap).toBe(open ? 0 : 1);
});

test("at a desk it is always narrow: also for whoever left it wide, with nothing that makes it wide", async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem("been")) { sessionStorage.setItem("been", "1"); localStorage.setItem("hadi.menu.narrow", "false"); } });
  await page.goto("/orders");
  const side = page.locator(".hd-side");
  const width = async () => (await side.boundingBox())!.width;
  for (const size of [1024, 1280, 1920]) {
    await page.setViewportSize({ width: size, height: 900 });
    await expect(side).toBeVisible();
    expect(await width()).toBe(88);
  }
  await side.hover();
  expect(await width()).toBe(88);
  // What can be pressed there: the pages, then the account, Ask AI, the ring and the bell. Neither a mouse nor Tab finds more.
  await expect(side.getByRole("button")).toHaveCount(4);
  await expect(side.getByRole("button", { name: /menu (wide|narrow)/ })).toHaveCount(0);
  await side.getByRole("link").first().focus();
  const reached: string[] = [];
  for (let i = 0; i < 16; i++) {
    reached.push(await page.evaluate(() => (document.activeElement!.closest(".hd-side") ? (document.activeElement!.getAttribute("aria-label") ?? document.activeElement!.textContent!) : "")));
    await page.keyboard.press("Tab");
  }
  expect(reached.filter(Boolean)).toHaveLength(15);
  await page.reload();
  await expect(side).toBeVisible();
  expect(await width()).toBe(88);
});

test.describe("on a phone", () => {
  test.use(PHONE);
  test("the menu still opens, with the whole names", async ({ page }) => {
    await page.goto("/orders");
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(page.getByRole("navigation").getByRole("link", { name: "Shortage Analysis" })).toBeVisible();
    await page.getByRole("navigation").getByRole("link", { name: "Procurement" }).click();
    await expect(page).toHaveURL(/\/procurement/);
  });
});

for (const of of [{ viewport: { width: 1440, height: 900 } }, PHONE])
  test.describe(`the search on ${of.viewport.width}`, () => {
    test.use(of);
    test("has the same signs, small beside the names of the pages", async ({ page }) => {
      await page.goto("/orders");
      await expect(page.getByRole("table").first()).toBeVisible();
      if (of === PHONE) await page.getByRole("button", { name: "Search" }).first().click();
      else await page.keyboard.press("Control+K");
      const lines = page.getByRole("option");
      await expect(lines).toHaveCount(11);
      // The window grows into its place: what is measured is where it stands.
      const wrong = () => lines.evaluateAll((all) => all.flatMap((e) => {
        const high = e.getBoundingClientRect().height, sign = e.querySelector("svg")!.getBoundingClientRect();
        return high <= 50 && Math.round(sign.width) === 20 && Math.round(sign.height) === 20 && e.scrollWidth <= e.clientWidth ? [] : [`${e.textContent}: ${high} high, sign ${sign.width} × ${sign.height}, ${e.scrollWidth} of ${e.clientWidth} wide`];
      }));
      await expect.poll(wrong).toEqual([]);
    });
  });
