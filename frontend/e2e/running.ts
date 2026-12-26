/** What the tests on the running Nexus share, after nexus.spec.ts: they read what it published, and change nothing. */
import { expect, type Page } from "@playwright/test";
import { asOnWindows } from "./windows";

/** The password that nexus.spec.ts leaves ann with. */
export const OWN = "Ann-chose-this-2030";
export async function signIn(page: Page) {
  await asOnWindows(page.context());
  await page.goto("/");
  await page.getByLabel(/name/i).first().fill("ann");
  await page.locator('input[type="password"]').fill(OWN);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByRole("navigation").getByRole("link").first()).toBeVisible();
}
/** Whether a page is released in this Nexus, or switched on for a trial. */
export const has = async (page: Page, name: string) => (await page.getByRole("navigation").getByRole("link").evaluateAll((all) => all.map((e) => (e as HTMLElement).title || (e as HTMLElement).innerText))).includes(name);
