import { expect, type Locator } from "@playwright/test";

/** Chooses from a list as a person does: opens it and presses the choice of this name or value. Where several can be chosen, these alone are then. */
export async function choose(named: Locator, ...what: string[]) {
  const box = named.and(named.page().locator("button")); // once open, its search box has the name too
  await box.click();
  const list = box.page().locator(`[id="${await box.getAttribute("aria-controls")}"]`).getByRole("option");
  const of = (value: string) => list.and(box.page().locator(`[data-value="${value}"]`));
  await expect(list.first()).toBeVisible();
  const several = (await box.page().locator("[role=listbox][aria-multiselectable]").count()) > 0;
  if (several && (await box.getAttribute("value"))) await of("").click();
  for (const w of what) {
    const same = list.filter({ has: box.page().getByText(w || "\u0000", { exact: true }) });
    await ((await same.count()) ? same.first() : of(w)).click();
  }
  if (several) await box.page().keyboard.press("Escape");
  await expect(list).toHaveCount(0);
}
