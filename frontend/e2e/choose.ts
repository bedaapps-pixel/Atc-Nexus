import { expect, type Locator } from "@playwright/test";

/** Chooses from a list as a person does: opens it and presses the choice of this name or value. */
export async function choose(named: Locator, what: string) {
  const box = named.and(named.page().locator("button")); // once open, its search box has the name too
  await box.click();
  const list = box.page().locator(`[id="${await box.getAttribute("aria-controls")}"]`).getByRole("option");
  const same = list.filter({ has: box.page().getByText(what || "\u0000", { exact: true }) });
  await expect(list.first()).toBeVisible();
  await ((await same.count()) ? same.first() : list.and(box.page().locator(`[data-value="${what}"]`))).click();
  await expect(list).toHaveCount(0);
}
