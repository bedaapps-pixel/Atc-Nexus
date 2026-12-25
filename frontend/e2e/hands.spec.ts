/**
 * If material changed hands (T065; C35, A43), in the panel of an order in a browser: what is compared stands whole on every
 * width, it can be used without a mouse, and nothing is written. It serves the page with the answers of src/made.
 */
import { expect, type Page } from "@playwright/test";
import { BAR, readable, test, wider } from "./made";

interface Let {
  order: { ref: string };
  holds: object[];
  starts: { ref: string }[];
  takes: { code: string; givers: { ref: string }[] }[];
}
/** From the made-up plant: an order that would let others start, and one that lacks what another one has. */
async function some(page: Page): Promise<{ lets: Let; lacks: Let }> {
  await page.goto("/orders");
  await expect(page.locator(".nx-list tbody th").first()).toBeVisible({ timeout: 20_000 });
  return page.evaluate(async () => {
    const said = (path: string) => fetch(path).then((r) => r.json());
    const { rows } = (await said("/api/orders?revision=7&months=6")) as { rows: { n: number; held: object[] }[] };
    let lets: Let | undefined, lacks: Let | undefined;
    for (const r of rows.filter((x) => x.held.length)) {
      const a = (await said(`/api/orders/${r.n}/let-go?revision=7`)) as Let;
      if (a.starts.length) lets ??= a;
      if (a.takes.some((t) => t.givers.length)) lacks ??= a;
      if (lets && lacks) return { lets, lacks };
    }
    throw new Error("The made-up plant has none.");
  });
}
const panel = (page: Page) => page.getByRole("complementary");
const hands = (page: Page) => panel(page).locator("[data-part=hands]");
const at = (ref: string, part = "") => `/orders?view=all&open=${encodeURIComponent(ref)}${part}`;
const opened = (page: Page) => expect(hands(page).getByRole("heading", { name: "If it got what it lacks" })).toBeVisible();
/** What is wider than the room it has, in the part and in the panel. */
const cut = (page: Page) =>
  hands(page).evaluate((part) => {
    const right = part.getBoundingClientRect().right + 0.5;
    return [...part.querySelectorAll<HTMLElement>("*")]
      .filter((e) => e.offsetWidth > 1 && !e.closest(".hd-sr") && (e.getBoundingClientRect().right > right || (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline")))
      .map((e) => `${e.tagName} ${e.textContent}`);
  });

test("material changes hands: who could start, both orders before and after, and nothing is written", async ({ page }) => {
  const { lets, lacks } = await some(page);
  const written: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/") && r.method() !== "GET") written.push(r.url()); });

  await page.goto(at(lets.order.ref));
  await expect(hands(page)).toContainText("Advice only. Nexus moves nothing, here or in Odoo.");
  await expect(hands(page).getByRole("table")).toHaveCount(0);
  await hands(page).getByRole("button", { name: "Work it out" }).click();
  await opened(page);
  await expect(hands(page)).toContainText("Advice only.");
  const starts = hands(page).getByRole("table", { name: /could then start:$/ }).first();
  await expect(starts).toContainText("Ready Now");
  // The order that could start opens, and Back finds the part as it was.
  await starts.getByRole("button", { name: lets.starts[0]!.ref }).click();
  await expect(panel(page).getByRole("heading", { level: 2 })).toContainText(lets.starts[0]!.ref);
  await page.goBack();
  await expect(panel(page).getByRole("heading", { level: 2 })).toContainText(lets.order.ref);
  await opened(page);

  // One gives to another: the best of them stands there compared.
  await page.goto(at(lacks.order.ref, "&part=hands"));
  const giver = lacks.takes.find((t) => t.givers.length)!.givers[0]!.ref;
  const both = hands(page).getByRole("table", { name: `from ${giver} to ${lacks.order.ref}` });
  await expect(both).toContainText(`${lacks.order.ref} receives`);
  await expect(both).toContainText(`${giver} gives`);
  for (const head of ["Now", "After it"]) await expect(both.getByRole("columnheader", { name: head })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/\bsteps?\b/i);

  // More than there is: the reason stands at the quantity.
  const qty = hands(page).getByRole("textbox", { name: "Quantity to change hands" }).first();
  await qty.fill("9999999");
  await qty.press("Enter");
  await expect(hands(page)).toContainText(/That is more than the (other order has from stock|order still needs)\. At most [\d.,]+ .+ can change hands\./);
  await expect(both).toHaveCount(0);
  await readable(page);

  // Closed again, the order says what it said, and the list too.
  await hands(page).getByRole("button", { name: "Hide it" }).click();
  await expect(hands(page).getByRole("table")).toHaveCount(0);
  await expect(page).not.toHaveURL(/part=/);
  expect(written).toEqual([]);
});

test("without a mouse: opened, compared, closed", async ({ page }) => {
  const { lacks } = await some(page);
  await page.goto(at(lacks.order.ref));
  await hands(page).getByRole("button", { name: "Work it out" }).focus();
  await page.keyboard.press("Enter");
  await opened(page);
  await expect(hands(page).getByRole("button", { name: "Hide it" })).toBeFocused();
  const compare = hands(page).getByRole("button", { name: /^Hide .+ from / }).first();
  await compare.focus();
  await page.keyboard.press("Enter");
  await expect(hands(page).getByRole("textbox", { name: "Quantity to change hands" })).toHaveCount(0);
  await expect(hands(page).getByRole("button", { name: /^Compare .+ from / }).first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const)
  for (const width of [1440 - BAR, 1280 - BAR, 390])
    test(`nothing is cut and the page does not move sideways on ${width}, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize({ width, height: 900 });
      const { lets, lacks } = await some(page);
      for (const ref of [lets.order.ref, lacks.order.ref]) {
        await page.goto(at(ref, "&part=hands"));
        await opened(page);
        // The part stands at the top of the panel, under the name of the order.
        await expect(hands(page).getByRole("heading", { name: "If material changed hands" })).toBeInViewport();
        await wider(page); // the letters of the system are wider than ours
        await expect.poll(() => cut(page), ref).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        await readable(page);
      }
    });
