/** Overview (T064, T129, p17) in a browser: how its two views stand on each screen, light and dark, by keyboard, and on the way back. */
import { expect, type Page } from "@playwright/test";
import { readable, SCREENS, test } from "./made";
import { choose } from "./choose";

const cards = (page: Page) => page.locator(".nx-hero, .nx-band li");
/** The drawing too, and what stands beside it, or that there is none. */
const there = async (page: Page) => {
  await expect(cards(page).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".nx-over-main, .nx-over-wait .hd-empty").first()).toBeVisible();
  await expect(page.locator(".nx-over .hd-loading")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
};
/** Nothing of the page is cut, but a description that is whole in its title; many weeks move in the frame of their drawing; and nothing is moved sideways. */
const whole = async (page: Page) =>
  expect(await page.evaluate(() => ({
    sideways: document.documentElement.scrollWidth > innerWidth,
    cut: [...document.querySelectorAll<HTMLElement>(".nx-over, .nx-over *")]
      .filter((e) => !e.closest(".hd-sr, .nx-one") && !e.closest("svg, .nx-over-who, .nx-hz") && getComputedStyle(e).display !== "inline" && e.scrollWidth > e.clientWidth + 1)
      .map((e) => `${e.tagName}.${e.className}: ${e.textContent!.slice(0, 40)}`),
    untitled: [...document.querySelectorAll<HTMLElement>(".nx-over .nx-one")].filter((e) => e.scrollWidth > e.clientWidth && e.title !== e.textContent).length,
  }))).toEqual({ sideways: false, cut: [], untitled: 0 });
const places = (page: Page) => page.locator(".nx-over > *").evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top)));

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const colorScheme of ["light", "dark"] as const)
      test(`stands whole and can be read, ${colorScheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        for (const at of ["/overview?made=", "/overview?months=1&group=-&all=1", "/overview?made=&from=2027-01&months=9", "/overview?made=&open=state:short", "/overview?made=&view=weeks", "/overview?months=1&view=weeks&group=-", "/overview?from=2026-12&months=12&view=weeks", "/overview?made=one", "/overview?made=empty", "/overview?made=old,reads"]) {
          await page.goto(at);
          await there(page);
          await whole(page);
          await readable(page);
        }
      });
    test("has its boxes in their order, and those beside each other end together", async ({ page }) => {
      for (const at of ["/overview?made=", "/overview?view=weeks"]) {
        await page.goto(at);
        await there(page);
        const boxes = await page.locator(".nx-over-box").evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { name: e.querySelector("h2")!.textContent!.replaceAll(/\d+/g, "#"), top: Math.round(r.top), foot: Math.round(r.bottom), right: Math.round(r.right) }; }));
        const [drawn, beside] = at.includes("weeks") ? ["By # May #, # orders are due and # can start", "#–# Dec"] : [name === "390" ? "Readiness of # orders" : "# orders wait for one answer each. Dune Wire Works alone holds # of them", "What if they answered?"];
        expect(boxes.map((b) => b.name)).toEqual([drawn, beside, "Critical materials", "Overdue suppliers", "Product groups"]);
        const rows = [...new Set(boxes.map((b) => b.top))];
        expect(rows).toHaveLength(name === "390" ? 5 : 3);
        for (const row of rows) {
          const those = boxes.filter((b) => b.top === row);
          expect(new Set(those.map((b) => b.foot)).size, `the boxes at ${row}`).toBe(1);
          expect(Math.max(...those.map((b) => b.right))).toBe(Math.max(...boxes.map((b) => b.right)));
        }
      }
    });
    test("Back finds the page as it was left", async ({ page }) => {
      await page.goto("/overview?made=&months=3&group=Power+transformers&if=supplier%3ANorrvik+Steel");
      await there(page);
      const link = page.getByRole("table", { name: "Overdue suppliers" }).getByRole("link").last();
      await link.scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
      const before = await places(page);
      await link.click();
      await expect(page).toHaveURL(/\/orders\?/);
      await page.goBack();
      await there(page);
      await expect(page).toHaveURL(/months=3&group=Power\+transformers&if=supplier/);
      await expect.poll(() => places(page)).toEqual(before);
    });
  });

test("another period moves nothing away while it is on its way", async ({ page }) => {
  await page.goto("/overview?made=slow");
  await there(page);
  await page.getByRole("radio", { name: "December" }).click();
  await expect(page.locator(".nx-over[aria-busy=true][data-old]")).toBeVisible();
  await expect(cards(page)).toHaveCount(6);
  await expect(page.getByText(/^Orders: December 2026/)).toBeVisible();
  await expect(page.locator(".nx-over[aria-busy=true]")).toHaveCount(0);
});

test("a range of one's own: chosen, kept by a link and by Back", async ({ page }) => {
  await page.goto("/overview?made=");
  await there(page);
  await page.getByRole("radio", { name: "Own range" }).click();
  await choose(page.getByRole("combobox", { name: "First month" }), "From Jan 2027");
  await choose(page.getByRole("combobox", { name: "Last month" }), "To Mar 2027");
  await expect(page).toHaveURL(/from=2027-01&months=3/);
  await expect(page.getByText(/^January 2027 to March 2027\. /)).toBeVisible();
  const ready = cards(page).first();
  const n = (await ready.locator("strong").textContent())!;
  await ready.locator("a").click();
  await expect(page.getByRole("combobox", { name: "Period" })).toHaveAttribute("value", "2027-01.3");
  await expect(page.locator(".nx-orders tbody tr, table tbody tr").first()).toBeVisible();
  await expect(page.getByText(new RegExp(`\\b${n} (of|orders)`)).first()).toBeVisible();
  await page.goBack();
  await there(page);
  await expect(page.getByRole("combobox", { name: "Last month" })).toHaveAttribute("value", /.+/);
  await expect(page).toHaveURL(/months=3/);
});

test("by keyboard alone: every figure is reached and named, and a name of the flow opens its orders", async ({ page }) => {
  await page.goto("/overview?made=");
  await there(page);
  await page.getByRole("combobox", { name: "Product group" }).focus();
  const met: string[] = [];
  for (let i = 0; i < 100; i++) {
    await page.keyboard.press("Tab");
    const now = page.locator(":focus");
    if (!(await now.count())) break;
    const { said, ring } = await now.evaluate((e) => {
      const lit = (of: Element) => ((c) => (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 1) || (of instanceof SVGElement && c.stroke !== "none" && parseFloat(c.strokeWidth) > 1))(getComputedStyle(of));
      return { said: (e.getAttribute("aria-label") ?? (e.matches("input") ? e.closest("label")!.textContent : e.textContent) ?? "").trim(), ring: lit(e) || !!e.querySelector(".nx-node-hit") && lit(e.querySelector(".nx-node-hit")!) };
    });
    expect({ said, ring }).toEqual({ said: expect.stringMatching(/\S/), ring: true });
    met.push(said);
  }
  const says = [/^\d+ Ready Now$/, /^\d+ Purchase required$/, /^Start has come \d+ orders$/, /^\d+ .*Data Issue: no date/, /^\d+ Dune Wire Works\. Ask for a new date$/, /^Tick the best three$/, /^Dune Wire Works.*frees \d+ of the \d+ it holds$/, /^Orders that wait for the late lines of Norrvik Steel: \d+$/, /^Show all 24$/, /^Power transformers/];
  for (const what of says) expect(met.filter((m) => what.test(m)), String(what)).toHaveLength(1);
  await page.locator(".nx-node").nth(3).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".nx-over-side h2")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".nx-node").nth(3)).toBeFocused();
  // A button that gives its place to the list gets it back with the keyboard on it.
  await page.getByRole("button", { name: "Tick the best three" }).click();
  await page.getByRole("button", { name: "See them" }).press("Enter");
  await expect(page.locator(".nx-over-side h2")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "See them" })).toBeFocused();
});

test("the weeks go by the arrows, and a press on one shows it", async ({ page }) => {
  await page.goto("/overview?made=&view=weeks");
  await there(page);
  const line = page.getByRole("slider", { name: "Week" });
  await line.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/week=2026-12-22/);
  await expect(page.locator(".nx-week-of h2")).toHaveText("22–31 Dec");
  await page.locator(".nx-week").nth(5).click();
  await expect(page.locator(".nx-week-of h2")).toHaveText("15–21 Jan");
  await page.reload();
  await expect(page.locator(".nx-week-of h2")).toHaveText("15–21 Jan");
});

test("the week that is chosen is in sight where the weeks move in their frame, and the names of the lanes stay", async ({ page }) => {
  /** Whether the mark of the week stands right of the names and inside the frame. */
  const seen = () => page.evaluate(() => {
    const [frame, mark, names] = [".nx-hz", ".nx-now", ".nx-hz-under"].map((s) => document.querySelector(s)!.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect];
    return mark.left >= names.right - 1 && mark.right <= frame.right + 1 && Math.abs(names.left - frame.left) <= 1;
  });
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/overview?made=&view=weeks&from=2026-12&months=12&week=2027-10-01${width < 900 ? "&group=Power+transformers" : ""}`);
    await there(page);
    await expect.poll(seen).toBe(true);
    // Their words cannot be moved into sight, so they fit.
    expect(await page.locator(".nx-hz").evaluate((frame) => [...frame.querySelectorAll(".nx-hz-side text")].filter((t) => t.getBoundingClientRect().right > frame.getBoundingClientRect().right).map((t) => t.textContent))).toEqual([]);
    await page.getByRole("slider", { name: "Week" }).focus();
    for (const key of ["Home", "End", "ArrowLeft"]) {
      await page.keyboard.press(key);
      await expect.poll(seen).toBe(true);
    }
  }
});

test("the choices over the page go on in a second line on a small desk, and none is cut", async ({ page }) => {
  for (const width of [920, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/overview?made=&from=2026-12&months=12");
    await there(page);
    const strip = await page.locator(".hd-pagebar").evaluate((bar) => {
      const [views, actions] = [".hd-pagebar-views", ".hd-pagebar-actions"].map((s) => bar.querySelector(s)!) as [Element, Element];
      return {
        over: Math.max(...[...views.children].map((e) => e.getBoundingClientRect().right)) > actions.getBoundingClientRect().left,
        cut: [...views.querySelectorAll(".hd-segmented")].filter((e) => e.scrollWidth > e.clientWidth || e.clientHeight > 40).length,
      };
    });
    expect(strip, String(width)).toEqual({ over: false, cut: 0 });
  }
});

test("beside the assistant the page keeps to the room that is left, and no words stand on others", async ({ page }) => {
  for (const width of [1280, 1440, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/overview?made=");
    await there(page);
    await page.keyboard.press("Control+i");
    await expect(page.getByRole("complementary", { name: "Ask AI" })).toBeVisible();
    /** The words of each line of figures, and of the drawing, that lie on others of their kind. */
    const over = () => page.evaluate(() => [".nx-band li h2", ".nx-node text"].flatMap((of) => {
      const all = [...document.querySelectorAll(of)].map((e) => { const r = document.createRange(); r.selectNodeContents(e); return { words: e.textContent, at: r.getBoundingClientRect() }; });
      return all.flatMap((a, i) => all.slice(i + 1).filter((b) => a.at.left < b.at.right && b.at.left < a.at.right && a.at.top < b.at.bottom - 3 && b.at.top < a.at.bottom - 3).map((b) => `${a.words} on ${b.words}`));
    }));
    await expect.poll(over, String(width)).toEqual([]);
  }
});

test("the page ends under its last box, also with the longest list beside its drawing", async ({ page }) => {
  // How far the page can be moved under the lowest of its boxes. It keeps its own margin there, and no more.
  const under = () => page.locator(".nx-over").evaluate((e) => Math.round(e.scrollHeight + e.getBoundingClientRect().top - e.scrollTop - Math.max(...[...e.querySelectorAll(".nx-over-box")].map((b) => b.getBoundingClientRect().bottom))));
  for (const size of [{ width: 1920, height: 945 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await page.goto("/overview?made=");
    await there(page);
    const margin = await under();
    expect(margin).toBeLessThan(40);
    for (const at of ["/overview?made=&open=when:passed", "/overview?made=&open=state:ready", "/overview?made=&view=weeks"]) {
      await page.goto(at);
      await there(page);
      if (at.includes("open")) expect(await page.locator(".nx-over-side .nx-over-rows").evaluate((e) => e.scrollHeight - e.clientHeight), "a list longer than its frame").toBeGreaterThan(400);
      expect(Math.abs((await under()) - margin), at).toBeLessThanOrEqual(1); // a part of a pixel is rounded
    }
  }
});

test("a name in hand leaves only its own orders in colour, and what is ticked turns green", async ({ page }) => {
  await page.goto("/overview?made=");
  await there(page);
  await page.locator(".nx-node[data-part=short]").hover();
  await expect(page.locator(".nx-ribbons[data-at] [data-part=short] path[data-lit]").first()).toBeVisible();
  await expect(page.locator(".nx-ribbons [data-part=ready] path[data-lit]")).toHaveCount(0);
  await expect(page.locator(".nx-ribbons path[data-free]")).toHaveCount(0);
  await page.getByRole("button", { name: "Tick the best three" }).click();
  await expect(page.locator(".nx-ribbons path[data-free]").first()).toBeVisible();
});

test("on paper everything stands under each other, and nothing is cut", async ({ page }) => {
  for (const at of ["/overview?made=&open=state:short", "/overview?made=&view=weeks"]) {
    await page.goto(at);
    await there(page);
    await page.setViewportSize({ width: 780, height: 1100 }); // as narrow as a sheet
    await page.emulateMedia({ media: "print" });
    const cut = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".nx-over-box, .nx-over-rows")].filter((e) => e.scrollHeight > e.clientHeight + 2 && getComputedStyle(e).overflow !== "visible").map((e) => e.className));
    expect(cut).toEqual([]);
    // What is no block, or hides what stands out of it, is cut off at the end of a sheet.
    expect(await page.locator(".nx-over-main, .nx-over-below, .nx-over-box").evaluateAll((all) => all.filter((e) => getComputedStyle(e).display !== "block" || getComputedStyle(e).overflow !== "visible").length)).toBe(0);
    await page.emulateMedia({ media: "screen" });
    await page.setViewportSize({ width: 1440, height: 900 });
  }
});

test("the printed page keeps its drawing, has no sheet without a word, and is as long in the largest letters", async ({ page }) => {
  test.slow(); // printed four times
  await page.addInitScript(() => localStorage.setItem("hadi.size", JSON.stringify({ text: new URLSearchParams(location.search).get("text"), room: "compact" })));
  // A browser counts the sheets while the paper still stands upright, which is as narrow as a small screen.
  const sheets = async (at: string, drawing: string) => {
    await page.goto(at);
    await expect(page.locator(drawing)).toBeVisible();
    await page.evaluate((d) => {
      const seen = window as unknown as { lost: boolean };
      seen.lost = false;
      new MutationObserver(() => { seen.lost ||= !document.querySelector(d); }).observe(document.body, { childList: true, subtree: true });
    }, drawing);
    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
    expect(await page.evaluate(() => (window as unknown as { lost: boolean }).lost), `${at}: the drawing is on the paper`).toBe(false);
    return (pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  };
  const first = await sheets("/overview?text=normal", ".nx-flow-room > svg");
  expect(first).toBeLessThanOrEqual(4);
  expect(await sheets("/overview?text=larger", ".nx-flow-room > svg")).toBe(first);
  expect(await sheets("/overview?view=weeks&text=larger", ".nx-hz > svg")).toBe(await sheets("/overview?view=weeks&text=normal", ".nx-hz > svg"));
});
