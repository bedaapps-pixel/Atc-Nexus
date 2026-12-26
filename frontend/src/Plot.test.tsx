/** A chart by itself (Plot.tsx): its axis, what is not known, its words, and the keyboard. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HadiProvider } from "hadi-ui";
import { describe, expect, it, vi } from "vitest";
import { Plot, ticksOf, type Drawn } from "./Plot";

const bar = (values: Drawn["values"], more: Partial<Drawn> = {}): Drawn => ({ name: "Demand", as: "bar", look: "need", values, ...more });
const line = (values: Drawn["values"]): Drawn => ({ name: "Balance", as: "line", look: "rest", alarm: true, values });
const show = (series: Drawn[], onOpen?: (at: number) => void) =>
  render(<HadiProvider locale="en-GB"><Plot title="What the figures say" labels={["Dec", "Jan", "Feb"]} series={series} unit="KG" onOpen={onOpen} /></HadiProvider>);

describe("a chart", () => {
  it("has round steps that hold every figure, with zero among them", () => {
    expect(ticksOf(-58.5, 142.5)).toEqual([-100, 0, 100, 200]);
    expect(ticksOf(0, 0)).toEqual([0, 0.5, 1].slice(0, ticksOf(0, 0).length));
    for (const [low, high] of [[0, 1], [-0.004, 0], [-9_999_999.99, 9_999_999.99], [0, 7], [-3, 0], [0.1, 0.3], [-1e12, 5]] as const) {
      const all = ticksOf(low, high);
      expect(all).toContain(0);
      expect(all[0]).toBeLessThanOrEqual(low);
      expect(all.at(-1)).toBeGreaterThanOrEqual(high);
      expect(all.length).toBeLessThanOrEqual(7);
      expect(new Set(all).size).toBe(all.length);
    }
  });
  it("draws a label that comes twice as two, and gives each bar the colour of its own state", () => {
    const { container } = render(<HadiProvider locale="en-GB"><Plot title="By state" labels={["Same", "Same"]} series={[bar([1, 2], { looks: ["less", "good"] })]} /></HadiProvider>);
    expect([...container.querySelectorAll("svg rect[data-look]")].map((r) => r.getAttribute("data-look"))).toEqual(["less", "good"]);
  });
  it("leaves out no name, and cuts a long one", () => {
    const names = ["PB-0030", "Amberline Bushings", "Norrvik", "Hexley Gauges", "Dune Wire Works"];
    const { container } = render(<HadiProvider locale="en-GB"><Plot names title="Late" labels={names} series={[bar([1, 2, 3, 4, 5])]} /></HadiProvider>);
    expect([...container.querySelectorAll("svg g > text")].map((t) => t.textContent)).toEqual(["PB-0030", "Amberline…", "Norrvik", "Hexley Ga…", "Dune Wire…"]);
    expect(screen.getByRole("img", { name: "Amberline Bushings: Demand 2" })).toBeTruthy();
  });
  it("counts in whole things, and names a single one in its title alone", () => {
    expect(ticksOf(0, 1, 1)).toEqual([0, 1]);
    expect(ticksOf(0, 3, 1)).toEqual([0, 1, 2, 3]);
    expect(ticksOf(0, 0, 1)).toEqual([0, 1]);
    show([bar([1, 0, 1])]);
    expect(document.querySelector(".hd-legend")).toBeNull();
  });
  it("never hides a shortage by rounding, and writes a figure as every table does", async () => {
    show([bar([0.004, 1234.5, null]), line([-0.004, -1234.567, 3])]);
    expect(screen.getAllByRole("img").map((r) => r.getAttribute("aria-label"))).toEqual(["Dec: Demand < 0.01 KG, Balance > −0.01 KG", "Jan: Demand 1,234.5 KG, Balance −1,234.57 KG", "Feb: Demand —, Balance 3 KG"]);
    await userEvent.click(screen.getByRole("button", { name: "Show as a table" }));
    expect(screen.getAllByRole("row").map((r) => r.textContent)).toEqual(["In KGDemandBalance", "Dec< 0.01> −0.01", "Jan1,234.5−1,234.57", "Feb—3"]);
  });
  it("leaves a gap where a figure is not known, and stacks what belongs together", () => {
    show([bar([4, null, 2], { stack: "in" }), bar([3, 5, null], { name: "Late", look: "unsure", stack: "in" }), line([1, null, 2])]);
    expect(document.querySelectorAll('.nx-plot rect[data-look="need"]')).toHaveLength(2);
    expect(document.querySelector(".nx-plot-line")!.getAttribute("d")!.match(/M/g)).toHaveLength(2);
    const [first, second] = ["need", "unsure"].map((l) => document.querySelector(`.nx-plot rect[data-look="${l}"]`)!);
    expect(first!.getAttribute("x")).toBe(second!.getAttribute("x"));
    expect(Number(second!.getAttribute("y")) + Number(second!.getAttribute("height"))).toBeLessThan(Number(first!.getAttribute("y")) + 0.01);
  });
  it("is one stop of Tab: the arrows go through it, and Enter opens", async () => {
    const opened = vi.fn();
    show([bar([1, 2, 3])], opened);
    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement!.getAttribute("aria-label")).toMatch(/^Dec: /);
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}{Enter}");
    expect(opened).toHaveBeenLastCalledWith(2);
    await userEvent.keyboard("{Home} ");
    expect(opened).toHaveBeenLastCalledWith(0);
    await userEvent.tab();
    expect(document.activeElement).toBe(document.body);
  });
});
