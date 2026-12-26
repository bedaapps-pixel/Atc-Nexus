/** For the tests: how a person chooses from a list (Chooser.tsx). */
import { within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const nameOf = (option: HTMLElement) => option.querySelector("span")?.textContent ?? "";
const open = async (box: HTMLElement) => {
  await userEvent.click(box);
  return within(document.getElementById(box.getAttribute("aria-controls")!)!).getAllByRole("option");
};
const find = (all: HTMLElement[], what: string) => {
  const one = all.find((o) => nameOf(o) === what) ?? all.find((o) => o.dataset.value === what);
  if (!one) throw new Error(`“${what}” is not among: ${all.map(nameOf).join(", ")}`);
  return one;
};
/** Opens it and presses the choice of this name or value. Where several can be chosen, these alone are then. */
export async function choose(box: HTMLElement, ...what: string[]) {
  const all = await open(box);
  if (!all[0]!.closest("[aria-multiselectable]")) return userEvent.click(find(all, what[0]!));
  if (all.some((o) => o.dataset.value && o.ariaSelected === "true")) await userEvent.click(find(all, ""));
  for (const w of what) await userEvent.click(find(all, w));
  await userEvent.keyboard("{Escape}");
}
/** What can be chosen, in its order. It is closed again. */
export async function choicesOf(box: HTMLElement): Promise<string[]> {
  const names = (await open(box)).map(nameOf);
  await userEvent.keyboard("{Escape}");
  return names;
}
