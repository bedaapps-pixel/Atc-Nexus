/** A long list is told of its moves only as often as it has other rows to draw, and its rows rest from the mouse meanwhile. */
import { fireEvent, render } from "@testing-library/react";
import { globSync, readFileSync } from "node:fs";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SPARE, useCalm } from "./calm";

const HIGH = 40;
const told = vi.fn();
const pressed = vi.fn();
function List({ long = true, turn = 0 }: { long?: boolean; turn?: number }) {
  const box = useRef<HTMLDivElement>(null);
  useCalm(box);
  return (
    <div ref={box} data-turn={turn}>
      <div className="hd-scroll" ref={(el) => { el?.addEventListener("scroll", told); return () => el?.removeEventListener("scroll", told); }}>
        <table aria-rowcount={long ? 900 : undefined}><tbody><tr data-row><td><button onClick={pressed}>Open</button></td></tr></tbody></table>
      </div>
    </div>
  );
}
const room = () => document.querySelector<HTMLElement>(".hd-scroll")!;
const pane = () => document.querySelector<HTMLElement>(".nx-glass")!;
const over = () => pane().hasAttribute("data-over");
const moveTo = (top: number, left = 0) => { room().scrollTop = top; room().scrollLeft = left; fireEvent.scroll(room()); };
beforeEach(() => {
  vi.useFakeTimers();
  told.mockClear();
  pressed.mockClear();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, 0, 300, HIGH));
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(900 * HIGH);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("a long list that is moved", () => {
  it("the library still has as many rows in reserve as is counted on", () => {
    const library = globSync("node_modules/hadi-ui/dist/*.js").map((f) => readFileSync(f, "utf8")).join("\n");
    expect([...library.matchAll(/overscan: (\d+)/g)].map((m) => Number(m[1]))).toContain(SPARE);
  });
  it("is told when half of its reserve is in sight, and at the rest", () => {
    render(<List />);
    for (let top = 40; top < 6 * HIGH; top += 40) moveTo(top);
    expect(told).not.toHaveBeenCalled();
    moveTo(6 * HIGH);
    expect(told).toHaveBeenCalledTimes(1);
    moveTo(6 * HIGH + 30);
    expect(told).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(told).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1000);
    expect(told).toHaveBeenCalledTimes(2);
  });
  it("is told at once when it is moved sideways, and at either end", () => {
    render(<List />);
    moveTo(80);
    expect(told).toHaveBeenCalledTimes(0);
    moveTo(80, 50);
    expect(told).toHaveBeenCalledTimes(1);
    moveTo(0, 50);
    expect(told).toHaveBeenCalledTimes(2);
    moveTo(900 * HIGH - 400, 50);
    expect(told).toHaveBeenCalledTimes(3);
    moveTo(900 * HIGH - 401, 50);
    expect(told).toHaveBeenCalledTimes(4);
  });
  it("counts from where it was told last, also when the page is drawn again in between", () => {
    const { rerender } = render(<List />);
    moveTo(5 * HIGH);
    rerender(<List turn={1} />);
    expect(told).not.toHaveBeenCalled();
    moveTo(7 * HIGH);
    expect(told).toHaveBeenCalledTimes(1);
    moveTo(8 * HIGH);
    rerender(<List turn={2} />);
    vi.advanceTimersByTime(1000);
    expect(told).toHaveBeenCalledTimes(2);
    expect(document.querySelectorAll(".nx-glass")).toHaveLength(1);
  });
  it("where all rows are drawn it is told of each move", () => {
    render(<List long={false} />);
    moveTo(10);
    moveTo(20);
    expect(told).toHaveBeenCalledTimes(2);
  });
});

describe("the mouse over a list that is moved", () => {
  it("meets the pane until the list stands still or the mouse moves", () => {
    render(<List />);
    expect(over()).toBe(false);
    moveTo(40);
    expect(over()).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(over()).toBe(false);
    moveTo(80);
    fireEvent.pointerMove(pane());
    expect(over()).toBe(false);
  });
  it("a press in that moment goes to what is under it, once, and with the keys that are held", () => {
    render(<List />);
    const button = document.querySelector("button")!;
    document.elementFromPoint = () => button;
    moveTo(40);
    fireEvent.pointerDown(pane());
    fireEvent.click(room(), { ctrlKey: true });
    expect(pressed).toHaveBeenCalledTimes(1);
    expect(pressed.mock.calls[0]![0]).toMatchObject({ ctrlKey: true });
    fireEvent.click(room());
    expect(pressed).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(button);
    fireEvent.click(button);
    expect(pressed).toHaveBeenCalledTimes(2);
  });
});
