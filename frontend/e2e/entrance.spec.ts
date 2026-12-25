/** The page before the menu in a real browser: only there does the picture run through a real compiler. */
import { expect, type Page } from "@playwright/test";
import { inside, PHONE, test as made } from "./made";

/** No graphics card is asked for: the processor draws, here and on GitHub. */
const test = made.extend({
  launchOptions: [async ({ launchOptions }, go) => go({ ...launchOptions, args: [...(launchOptions.args ?? []), "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }), { scope: "worker" }],
});

/** The pages open signed in. The picture is refused where no graphics card draws it, so these tests ask for it all the same. */
async function door(page: Page, draws = true) {
  await page.addInitScript((draws) => {
    const real = HTMLCanvasElement.prototype.getContext as (kind: string, of?: object) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, of?: object) {
      return kind === "webgl2" && !draws ? null : real.call(this, kind, { ...of, failIfMajorPerformanceCaveat: false, preserveDrawingBuffer: true });
    } as typeof HTMLCanvasElement.prototype.getContext;
  }, draws);
  await page.goto("/overview");
  // On a phone the account stands behind the menu.
  if (page.viewportSize()!.width < 1024) await page.getByRole("button", { name: /menu/i }).first().click();
  await page.getByRole("button", { name: /^Account/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByLabel("User name")).toBeVisible();
}
const picture = (page: Page) => page.locator(".nx-entrance");
/** How many different colours stand in the picture: one that could not be drawn is a single one. */
const colours = (page: Page) =>
  picture(page).locator("canvas").evaluate((canvas) => {
    const small = Object.assign(document.createElement("canvas"), { width: 60, height: 40 }), to = small.getContext("2d")!;
    to.drawImage(canvas as HTMLCanvasElement, 0, 0, 60, 40);
    const { data } = to.getImageData(0, 0, 60, 40), seen = new Set<string>();
    for (let i = 0; i < data.length; i += 4) seen.add(`${data[i]! >> 4} ${data[i + 1]! >> 4} ${data[i + 2]! >> 4}`);
    return seen.size;
  });

test.use({ menu: "open", contextOptions: { reducedMotion: "reduce" } });

for (const [name, screen] of [["on a desk", {}], ["on a phone", PHONE]] as const)
  test.describe(name, () => {
    test.use(screen);
    test("the line is drawn, and the way in stands free over it", async ({ page }) => {
      await door(page);
      await expect(picture(page)).toHaveAttribute("data-picture", "drawn");
      await expect.poll(() => colours(page)).toBeGreaterThan(12);
      await inside(page);
      await expect(page.getByRole("button", { name: "Sign in" })).toBeInViewport({ ratio: 1 });
      await page.getByLabel("User name").click();
    });
  });

test("without a picture the mark stands there, and signing in works", async ({ page }) => {
  await door(page, false);
  await expect(page.locator(".nx-entrance-mark .nx-mark")).toBeVisible();
  await inside(page);
  await page.getByLabel("User name").fill("ann");
  await page.locator("input[type=password]").fill("a made-up one");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator(".hd-side")).toBeVisible();
});
