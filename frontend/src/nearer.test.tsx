/** How one goes into the time of a chart: by wheel, keys, fingers and buttons, and when the page is left to scroll. */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { HadiProvider } from "hadi-ui";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNearer, useTurns, Where } from "./nearer";
import { written, type Sight } from "./sight";

const WHOLE: Sight = { first: "2026-12-01", months: 6, by: "month" };
function Chart({ busy, quiet, wheelOver }: { busy?: boolean; quiet?: boolean; wheelOver?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const near = useNearer(WHOLE);
  useTurns(box, quiet ? undefined : near, () => "2027-02-01", { busy, wheelOver });
  return (
    <HadiProvider locale="en-GB">
      <Where near={near} month={() => "2027-02-01"} />
      <div ref={box} data-testid="box"><i className="dates" data-testid="dates" /><p data-testid="rows">{written(near.now)}</p></div>
    </HadiProvider>
  );
}
const now = () => screen.getByTestId("rows").textContent;
let [clock, x] = [0, 0];
/** The pointer comes and moves over the drawing. */
const point = () => act(() => { for (let i = 0; i < 2; i++) screen.getByTestId("rows").dispatchEvent(new MouseEvent("pointermove", { bubbles: true, screenX: ++x, screenY: 5 })); });
/** One turn of the wheel, so long after the one before. Whether the page scrolls by it. */
const turn = (deltaY: number, { after = 1000, on = "rows", ...more }: { after?: number; on?: string } & WheelEventInit = {}) => {
  clock += after;
  const e = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true, ...more });
  act(() => void screen.getByTestId(on).dispatchEvent(e));
  return !e.defaultPrevented;
};
beforeEach(() => { vi.spyOn(performance, "now").mockImplementation(() => clock); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("the wheel over a chart", () => {
  it("goes in by a step at each notch, and out again; at either end the page scrolls", () => {
    render(<Chart />);
    point();
    expect(turn(100)).toBe(true);
    const seen = [now()];
    for (let i = 0; i < 3; i++) { expect(turn(-100)).toBe(false); seen.push(now()); }
    expect(seen).toEqual(["2026-12.6.month", "2027-01.4.half", "2027-02.2.week", "2027-02.1.day"]);
    expect(turn(-100)).toBe(true);
    for (let i = 0; i < 3; i++) expect(turn(100)).toBe(false);
    expect(now()).toBe("2026-12.6.month");
    expect(turn(100)).toBe(true);
  });
  it("never catches a page that is being scrolled, until the pointer moves on the drawing", () => {
    render(<Chart />);
    expect(turn(-100)).toBe(true);
    point();
    act(() => void document.dispatchEvent(new Event("scroll")));
    expect(turn(-100)).toBe(true);
    // The page moved under a pointer that stands still: a browser tells of it too.
    act(() => void screen.getByTestId("rows").dispatchEvent(new MouseEvent("pointermove", { bubbles: true, screenX: x, screenY: 5 })));
    expect(turn(-100)).toBe(true);
    expect(now()).toBe("2026-12.6.month");
    point();
    expect(turn(-100)).toBe(false);
    expect(now()).toBe("2027-01.4.half");
  });
  it("takes one long turn of a pad for one step, and lets nothing of it move the page", () => {
    render(<Chart />);
    point();
    for (let i = 0; i < 12; i++) expect(turn(-20, { after: 16 })).toBe(false);
    expect(now()).toBe("2027-01.4.half");
    // What is left of the turn out does not scroll the page either.
    expect(turn(60)).toBe(false);
    for (let i = 0; i < 12; i++) expect(turn(20, { after: 16 })).toBe(false);
    expect(now()).toBe("2026-12.6.month");
    expect(turn(20)).toBe(true);
  });
  it("leaves a turn to the side to the frame, and one with Shift", () => {
    render(<Chart />);
    point();
    expect(turn(-10, { deltaX: 90 })).toBe(true);
    expect(turn(-100, { shiftKey: true })).toBe(true);
    expect(now()).toBe("2026-12.6.month");
  });
  it("waits for the figures of a step, and hears nothing where a chart is only arranged", () => {
    const { rerender } = render(<Chart busy />);
    point();
    turn(-100);
    expect(now()).toBe("2026-12.6.month");
    rerender(<Chart quiet />);
    point();
    expect(turn(-100)).toBe(true);
  });
  it("counts over a part of it alone where the rest is a list, and with Ctrl everywhere", () => {
    render(<Chart wheelOver=".dates" />);
    point();
    expect(turn(-100)).toBe(true);
    expect(turn(-100, { on: "dates" })).toBe(false);
    expect(now()).toBe("2027-01.4.half");
    expect(turn(-100, { ctrlKey: true })).toBe(false);
    expect(now()).toBe("2027-02.2.week");
  });
});
describe("without a wheel", () => {
  it("+ goes in and − out, and with Ctrl they are the browser's own", () => {
    render(<Chart />);
    const box = screen.getByTestId("rows");
    fireEvent.keyDown(box, { key: "+" });
    fireEvent.keyDown(box, { key: "=" });
    expect(now()).toBe("2027-02.2.week");
    expect(fireEvent.keyDown(box, { key: "+", ctrlKey: true })).toBe(true);
    fireEvent.keyDown(box, { key: "-" });
    expect(now()).toBe("2027-01.4.half");
  });
  it("two fingers apart go in and together out; one finger is left to the page", () => {
    render(<Chart />);
    const box = screen.getByTestId("rows");
    const fingers = (...at: number[]) => ({ touches: at.map((clientX) => ({ clientX, clientY: 0 })), cancelable: true });
    expect(fireEvent.touchStart(box, fingers(50))).toBe(true);
    expect(fireEvent.touchMove(box, fingers(90))).toBe(true);
    fireEvent.touchStart(box, fingers(50, 100));
    fireEvent.touchMove(box, fingers(45, 105));
    expect(now()).toBe("2026-12.6.month");
    expect(fireEvent.touchMove(box, fingers(30, 120))).toBe(false);
    expect(now()).toBe("2027-01.4.half");
    fireEvent.touchMove(box, fingers(50, 100));
    expect(now()).toBe("2026-12.6.month");
  });
  it("says where one stands; each step is one press away, and the time beside it too", () => {
    render(<Chart />);
    const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    const able = (name: string) => !(screen.getByRole("button", { name }) as HTMLButtonElement).disabled;
    expect(["The time before", "The time after", "Back out"].map(able)).toEqual([false, false, false]);
    for (let i = 0; i < 3; i++) press("Closer: into this time");
    expect(able("Closer: into this time")).toBe(false);
    const where = screen.getByRole("group", { name: "Time in sight" });
    expect([...where.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["All 6 months", "Half months", "Weeks", "Days"]);
    expect(where.querySelector("[aria-live]")!.textContent).toBe("Feb 2027 by day");
    press("The time after");
    expect(now()).toBe("2027-03.1.day");
    press("Weeks");
    expect(now()).toMatch(/\.2\.week$/);
    press("All 6 months");
    expect(now()).toBe("2026-12.6.month");
    expect(where.querySelector("[aria-live]")!.textContent).toBe("");
  });
});
