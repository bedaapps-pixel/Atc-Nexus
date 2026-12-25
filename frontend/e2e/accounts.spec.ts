/** Accounts, Who may do what and My account (T119) in a browser, with the made-up answers of src/made. */
import { expect, type Page } from "@playwright/test";
import { cut, inside, PHONE, readable, SCREENS, test, wider } from "./made";
import { choose } from "./choose";

const still = async (page: Page) => {
  await expect(page.locator(".hd-loading")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
};
const panel = (page: Page) => page.getByRole("complementary");
const PASSWORD = "Made-Up-Word-0000";

for (const { name, of } of SCREENS)
  test.describe(name, () => {
    test.use(of);
    for (const theme of ["light", "dark"] as const)
      test(`they are whole and can be read, ${theme}`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.emulateMedia({ colorScheme: theme });
        for (const [path, says, picture] of [
          ["/settings/accounts", "Sami Long-Gone", "accounts"],
          ["/settings/accounts?open=new", "Name to sign in with", "account-new"],
          ["/settings/accounts?open=1", "This is the last Super Admin", "account-last"],
          ["/settings/accounts?open=2", "Who takes the open task?", "account"],
          ["/settings/accounts?open=5", "Open the account again", "account-closed"],
          ["/settings/rights", "Change how Nexus counts", "rights"],
          ["/account", "What I may do", "my-account"],
          ["/settings?made=noplan", "No plan yet", "settings-noplan"],
        ] as const) {
          await page.goto(path);
          await expect(page.getByText(says).first()).toBeAttached({ timeout: 20_000 });
          await still(page);
          // What is not saved yet stands over the end of the panel.
          if (picture === "account") await choose(page.getByRole("combobox", { name: "Role" }), "viewer");
          if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/${picture}-${name}-${theme}.png` });
          await readable(page);
          for (const letters of ["Windows", "wide"]) {
            if (letters === "wide") await wider(page);
            await inside(page);
            await expect.poll(() => cut(page)).toEqual([]);
            // Nothing in the panel or on the page is wider than its room.
            expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".hd-panel-body, .nx-scroll, .hd-scroll")].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.className))).toEqual([]);
          }
        }
      });
  });

test("an account from beginning to end, by keyboard: made, the password copied once, given a right, a new password, closed with its task, opened again", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // An installation without a plan begins here.
  await page.goto("/settings?made=noplan");
  await page.getByRole("tab", { selected: true }).focus();
  await page.keyboard.press("Home");
  await expect(page).toHaveURL(/\/settings\/accounts$/);
  await page.getByRole("button", { name: "New account" }).press("Enter");
  await expect(panel(page).getByRole("heading", { name: "New account" })).toBeFocused();
  await panel(page).getByRole("textbox", { name: "Name to sign in with" }).fill("lena");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Lena Buyer");
  await page.keyboard.press("Enter");
  await expect(panel(page).getByRole("heading", { name: "The account of Lena Buyer is made" })).toBeFocused();
  await expect(panel(page).getByText(PASSWORD)).toBeVisible();
  await panel(page).getByRole("button", { name: "Copy the password" }).press("Enter");
  await expect(page.getByText("The password is copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(PASSWORD);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByText(PASSWORD)).toHaveCount(0);
  // The keyboard goes back to where the panel was opened from. Pressed before that, Enter would open the new account again.
  await expect(page.getByRole("button", { name: "New account" })).toBeFocused();

  // A tick at the end of the list is not under what will be saved.
  await page.getByRole("button", { name: /Lena Buyer/ }).press("Enter");
  await expect(panel(page).getByRole("heading", { name: "Lena Buyer" })).toBeFocused();
  await panel(page).getByRole("checkbox", { name: /^Take Excel files/ }).press("Space");
  await expect(panel(page).getByText("Lena Buyer gets: Take Excel files.")).toBeVisible();
  const [tick, bar] = await Promise.all([panel(page).getByRole("checkbox", { name: /^Take Excel files/ }).boundingBox(), page.locator(".nx-save").boundingBox()]);
  expect(tick!.y + tick!.height).toBeLessThanOrEqual(bar!.y);
  await panel(page).getByRole("button", { name: "Save the changes" }).press("Enter");
  await expect(page.getByText("The account of Lena Buyer is changed.")).toBeVisible();
  await expect(page.getByRole("row", { name: /Lena Buyer/ })).toBeVisible();

  await panel(page).getByRole("button", { name: "Give a new temporary password" }).press("Enter");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused(); // the safe answer first
  await page.getByRole("button", { name: "Give a new password" }).press("Enter");
  await expect(panel(page).getByText(PASSWORD)).toBeVisible();
  await page.goBack();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByText(PASSWORD)).toHaveCount(0);

  await page.getByRole("button", { name: /Omar Planner/ }).press("Enter");
  await choose(panel(page).getByRole("combobox", { name: "Who takes the open task?" }), "Lena Buyer");
  await panel(page).getByRole("button", { name: "Close the account" }).press("Enter");
  await expect(page.getByRole("alertdialog")).toContainText("The open task goes to Lena Buyer.");
  await page.getByRole("alertdialog").getByRole("button", { name: "Close the account" }).press("Enter");
  await expect(page.getByRole("tab", { name: "Accounts" })).toHaveText("Accounts5");
  await panel(page).getByRole("button", { name: "Open the account again" }).press("Enter");
  await expect(page.getByRole("tab", { name: "Accounts" })).toHaveText("Accounts6");
});

test("a photo is cut to a small square in the browser, whatever was chosen", async ({ page }) => {
  await page.goto("/account");
  const wide = await page.evaluate(async () => {
    const paper = Object.assign(document.createElement("canvas"), { width: 1200, height: 700 });
    const pen = paper.getContext("2d")!;
    pen.fillStyle = "red";
    pen.fillRect(0, 0, 1200, 700);
    pen.fillStyle = "blue"; // the middle
    pen.fillRect(250, 0, 700, 700);
    return paper.toDataURL("image/png").split(",")[1]!;
  });
  // The pages are served with their answers inside, so what is sent is looked at where it is made.
  const sent = await page.evaluate(async (data) => {
    const { square } = (await import("/src/photo.ts" as string)) as { square: (f: Blob) => Promise<Blob | null> };
    const cut = (await square(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))])))!;
    const image = await createImageBitmap(cut);
    const pen = Object.assign(document.createElement("canvas"), { width: 256, height: 256 }).getContext("2d")!;
    pen.drawImage(image, 0, 0);
    const [red, , blue] = pen.getImageData(2, 128, 1, 1).data;
    return { type: cut.type, small: cut.size < 100 * 1024, size: [image.width, image.height], middle: blue! > 200 && red! < 60, text: await square(new Blob(["no photo"])) };
  }, wide);
  expect(sent).toEqual({ type: "image/jpeg", small: true, size: [256, 256], middle: true, text: null });
  await page.locator("input[type=file]").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: Buffer.from(wide, "base64") });
  await expect(page.getByText("Your photo is changed.")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use(PHONE);
  test("the panel takes the page, and Back finds the list", async ({ page }) => {
    await page.goto("/settings/accounts");
    await page.getByRole("listitem").filter({ hasText: "Omar Planner" }).getByRole("button", { name: "Details" }).click();
    await expect(panel(page).getByRole("heading", { name: "Omar Planner" })).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "Rana Reader" })).toHaveCount(0);
    await page.goBack();
    await expect(page.getByText("Rana Reader")).toBeVisible();
  });
});
