import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Field, HadiProvider } from "hadi-ui";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { Chooser, type Choice, type ChooserProps } from "./Chooser";
import { look } from "./look";
import { CHOOSER } from "./words/chooser";

const FEW: Choice[] = [{ value: "a", label: "Copper", count: 1204 }, { value: "b", label: "Steel", count: 0 }, { value: "c", label: "Steel plate" }, { value: "d", label: "Oil", disabled: true }];
const MANY: Choice[] = ["Copper", "Steel", "Oil", "Paper", "Resin", "Paint", "Bolts", "Gaskets", "Bushing"].map((label) => ({ value: label, label }));
const chosen = vi.fn();
function Held({ start = "", ...rest }: Partial<ChooserProps> & { start?: string }) {
  const [value, setValue] = useState(start);
  return <Chooser label="Material" options={FEW} all="All materials" {...rest} value={value} onChange={(v) => { chosen(v); setValue(v); }} />;
}
const draw = (props: Parameters<typeof Held>[0] = {}) => render(<HadiProvider look={look}><Held {...props} /></HadiProvider>);
const box = () => screen.getByRole<HTMLButtonElement>("combobox", { name: "Material" });
const at = () => document.querySelector("[role=option][data-at]")?.querySelector("span")?.textContent;
afterEach(() => { cleanup(); chosen.mockClear(); });

it("is worked by keyboard alone: a letter and the arrows find, Enter takes, and the focus is on the button again", async () => {
  draw();
  box().focus();
  await userEvent.keyboard("{ArrowDown}");
  expect(at()).toBe("All materials");
  await userEvent.keyboard("s");
  expect(at()).toBe("Steel");
  await userEvent.keyboard("s");
  expect(at()).toBe("Steel plate");
  await userEvent.keyboard("{Home}{ArrowDown}{Enter}");
  expect(chosen.mock.calls).toEqual([["a"]]);
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(document.activeElement).toBe(box());
  expect(box().textContent).toBe("Copper");
});
it("opens by a letter on the button, which counts: in a short list as its place, in a long one as what is searched", async () => {
  draw();
  box().focus();
  await userEvent.keyboard("st");
  expect(at()).toBe("Steel");
  cleanup();
  draw({ options: ["Oil", "Mona", "Omar"].map((label) => ({ value: label, label })) });
  box().focus();
  await userEvent.keyboard("omar{Enter}");
  expect(chosen.mock.calls).toEqual([["Omar"]]);
  chosen.mockClear();
  cleanup();
  draw({ options: ["Raw Material / Insulation", "Raw Material / Steel"].map((label) => ({ value: label, label })) });
  box().focus();
  await userEvent.keyboard("raw material / steel{Enter}");
  expect(chosen.mock.calls).toEqual([["Raw Material / Steel"]]);
  chosen.mockClear();
  cleanup();
  draw({ options: MANY });
  box().focus();
  await userEvent.keyboard("pai{Enter}");
  expect(chosen.mock.calls).toEqual([["Paint"]]);
});
it("a pointer opens it as it stands, whatever was typed on the button before", async () => {
  draw({ options: MANY });
  box().focus();
  await userEvent.keyboard("pai{Escape}");
  await userEvent.click(box());
  expect(screen.getByRole<HTMLInputElement>("combobox", { name: CHOOSER.search("Material") }).value).toBe("");
  expect(screen.getAllByRole("option")).toHaveLength(10);
});
it("says it when nothing has that name, and Enter then takes nothing", async () => {
  draw({ options: MANY });
  await userEvent.click(box());
  await userEvent.keyboard("zinc{Enter}");
  expect(screen.getByText(CHOOSER.nothing)).toBeTruthy();
  expect(chosen).not.toHaveBeenCalled();
});
it("Escape and the choice that is on already change nothing, and one that is closed is not taken", async () => {
  draw({ start: "a" });
  await userEvent.click(box());
  await userEvent.keyboard("{ArrowDown}{Escape}");
  await userEvent.click(box());
  await userEvent.click(screen.getByRole("option", { name: /^Copper/ }));
  await userEvent.click(box());
  await userEvent.click(screen.getByRole("option", { name: /^Oil/ }));
  await userEvent.keyboard("{End}{Enter}");
  expect(chosen).not.toHaveBeenCalled();
});
it("a filter that is on is taken off by its own button; one without “all” and one of a form have none", async () => {
  draw({ start: "b" });
  await userEvent.click(screen.getByRole("button", { name: CHOOSER.clear("Material") }));
  expect(chosen.mock.calls).toEqual([[""]]);
  expect(document.activeElement).toBe(box());
  expect(screen.queryByRole("button", { name: CHOOSER.clear("Material") })).toBeNull();
  for (const props of [{ start: "b", all: undefined }, { start: "b", form: true }]) {
    cleanup();
    draw(props);
    expect(screen.queryByRole("button")).toBeNull();
  }
});
it("shows the counts as figures, also a zero, and what of the address is not among the choices", async () => {
  draw({ start: "gone" });
  expect(box().textContent).toBe("gone");
  await userEvent.click(box());
  expect(screen.getAllByRole("option").map((o) => o.querySelector("b")!.textContent)).toEqual(["", "1,204", "0", "", ""]);
});
it("takes its name and what is wrong from the field around it", () => {
  render(<HadiProvider look={look}><Field label="Who does it" error="Somebody has to do it"><Chooser form label="Who does it" value="" says="Choose" options={FEW} onChange={chosen} /></Field></HadiProvider>);
  const who = screen.getByLabelText("Who does it");
  expect(who.getAttribute("aria-invalid")).toBe("true");
  expect(document.getElementById(who.getAttribute("aria-describedby")!)!.textContent).toBe("Somebody has to do it");
  expect(who.textContent).toBe("Choose");
});
