import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Field, HadiProvider } from "hadi-ui";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { Chooser, type Choice, type ChooserProps } from "./Chooser";
import { look } from "./look";
import { either, fitting, joined, partsOf, ROOM, tidy } from "./several";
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
it("of several each tick counts at once and the list stays: the same choices are the same text, and “all” takes them off", async () => {
  draw({ several: "materials", start: "c" });
  expect(box().textContent).toBe("Steel plate");
  await userEvent.click(box());
  await userEvent.click(screen.getByRole("option", { name: /^Copper/ }));
  await userEvent.keyboard("{ArrowDown} "); // Steel, with the space
  await userEvent.keyboard("{Enter}"); // and off again
  await userEvent.click(screen.getByRole("option", { name: /^Oil/ })); // closed
  expect(chosen.mock.calls.map(([v]) => partsOf(v))).toEqual([["a", "c"], ["a", "b", "c"], ["a", "c"]]);
  expect(screen.getAllByRole("option").map((o) => o.ariaSelected)).toEqual(["false", "true", "false", "true", "false"]);
  expect([box().textContent, box().title]).toEqual(["2 materials", "Copper, Steel plate"]);
  await userEvent.click(screen.getByRole("option", { name: "All materials" }));
  expect(chosen).toHaveBeenLastCalledWith("");
  await userEvent.keyboard("{Escape}");
  expect(document.activeElement).toBe(box());
  expect(screen.queryByRole("listbox")).toBeNull();
});
it("no tick is lost while the page is slow to draw, and what comes from elsewhere stands", async () => {
  const page = (value: string) => <HadiProvider look={look}><Chooser label="Material" several="materials" all="All materials" options={FEW} value={value} onChange={chosen} /></HadiProvider>;
  const { rerender } = render(page(""));
  await userEvent.click(box());
  await userEvent.click(screen.getByRole("option", { name: /^Copper/ }));
  await userEvent.click(screen.getByRole("option", { name: /^Steel plate/ }));
  expect(chosen).toHaveBeenLastCalledWith(joined(["a", "c"]));
  const on = () => screen.getAllByRole("option").flatMap((o) => (o.ariaSelected === "true" ? [o.dataset.value] : []));
  rerender(page("a")); // the first one is drawn
  expect(on()).toEqual(["a", "c"]);
  rerender(page(joined(["a", "c"])));
  rerender(page("b")); // Back
  expect(on()).toEqual(["b"]);
});
it("what is on stands first when a long list opens, and nothing moves while it is open", async () => {
  draw({ several: "materials", options: MANY, start: joined(["Resin", "Bolts"]) });
  await userEvent.click(box());
  const names = () => screen.getAllByRole("option").slice(0, 4).map((o) => o.dataset.value);
  expect(names()).toEqual(["", "Resin", "Bolts", "Copper"]);
  await userEvent.keyboard("pap{Enter}{Backspace}{Backspace}{Backspace}");
  expect(partsOf(chosen.mock.lastCall![0])).toEqual(["Paper", "Resin", "Bolts"]);
  expect(names()).toEqual(["", "Resin", "Bolts", "Copper"]);
});
it("takes no more than the address of a page can hold, and lets go of what is on", async () => {
  window.history.replaceState(null, "", `/?q=${"x".repeat(ROOM - 12)}`);
  draw({ several: "materials", start: "a", options: [...FEW, { value: "long".repeat(5), label: "Long" }] });
  await userEvent.click(box());
  expect(screen.getAllByRole("option").map((o) => o.ariaDisabled)).toEqual([null, null, null, null, "true", "true"]);
  await userEvent.click(screen.getByRole("option", { name: "Long" }));
  expect(chosen).not.toHaveBeenCalled();
  expect(screen.getByRole("status").textContent).toBe(CHOOSER.full);
  await userEvent.click(screen.getByRole("option", { name: /^Copper/ }));
  expect(chosen.mock.calls).toEqual([[""]]);
  window.history.replaceState(null, "", "/");
});
it("after Back to what stood there before, a tick counts from that, and the ticks that Back took away stay away", async () => {
  const pick = vi.fn();
  const now = (value: string) => <HadiProvider look={look}><Chooser several="materials" all="All materials" label="Material" options={FEW} value={value} onChange={pick} /></HadiProvider>;
  const { rerender } = render(now("a"));
  await userEvent.click(box());
  await userEvent.click(document.querySelector("[role=option][data-value=b]")!);
  rerender(now(joined(["a", "b"])));
  rerender(now("a"));
  await userEvent.click(document.querySelector("[role=option][data-value=c]")!);
  expect(pick.mock.calls).toEqual([[joined(["a", "b"])], [joined(["a", "c"])]]);
});
it("reads an address that says something twice, or nothing, as the list would have written it", () => {
  expect(["", "a", joined([""]) + "\u001f", joined(["a", "a"]), joined(["a", "", "b"])].map(tidy)).toEqual(["", "a", "", "a", joined(["a", "b"])]);
});
it("takes of a search what the address has room for beside the filters", () => {
  const at = new URLSearchParams({ q: "x".repeat(500), category: "c".repeat(ROOM) });
  expect(fitting("copper", at)).toBe("copper");
  const some = fitting("م".repeat(200), at);
  expect(some.length).toBeGreaterThan(20);
  at.set("q", some);
  expect(at.toString().length).toBeLessThanOrEqual(3904);
  expect(fitting("م".repeat(200), new URLSearchParams())).toHaveLength(200);
});
it("says several names as a person does", () => {
  expect([[], ["LV"], ["LV", "MV"], ["LV", "MV", "HV"]].map(either)).toEqual(["", "LV", "LV or MV", "LV, MV or HV"]);
});
it("takes its name and what is wrong from the field around it", () => {
  render(<HadiProvider look={look}><Field label="Who does it" error="Somebody has to do it"><Chooser form label="Who does it" value="" says="Choose" options={FEW} onChange={chosen} /></Field></HadiProvider>);
  const who = screen.getByLabelText("Who does it");
  expect(who.getAttribute("aria-invalid")).toBe("true");
  expect(document.getElementById(who.getAttribute("aria-describedby")!)!.textContent).toBe("Somebody has to do it");
  expect(who.textContent).toBe("Choose");
});
