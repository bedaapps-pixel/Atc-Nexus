/** A long list is told of its moves only as often as it has other rows to draw, and its rows rest from the mouse while the wheel moves it fast. */
import { fireEvent, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCalm } from "./calm";
import { isLate } from "./late";

const [HIGH, SIGHT] = [900 * 40, 400];
const told = vi.fn();
const pressed = vi.fn();
/** Rows are drawn from so far above the place it was told of to so far below it. */
let [above, below] = [500, 1000];
let at = 0;
function List({ long = true, turn = 0 }: { long?: boolean; turn?: number }) {
  const box = useRef<HTMLDivElement>(null);
  useCalm(box);
  const hears = () => { told(); at = room().scrollTop; };
  return (
    <div ref={box} data-turn={turn}>
      <div className="hd-scroll" ref={(el) => { el?.addEventListener("scroll", hears); return () => el?.removeEventListener("scroll", hears); }}>
        <table aria-rowcount={long ? 900 : undefined}><tbody>
          <tr aria-hidden data-room="above" /><tr data-row><td><button onClick={pressed}>Open</button></td></tr><tr aria-hidden data-room="below" />
        </tbody></table>
      </div>
    </div>
  );
}
const room = () => document.querySelector<HTMLElement>(".hd-scroll")!;
const pane = () => document.querySelector<HTMLElement>(".nx-glass")!;
const over = () => pane().hasAttribute("data-over");
const moveTo = (top: number, left = 0) => { room().scrollTop = top; room().scrollLeft = left; fireEvent.scroll(room()); };
const wheelTo = (top: number) => { fireEvent.wheel(room()); moveTo(top); };
const stands = () => vi.advanceTimersByTime(1000);
beforeEach(() => {
  vi.useFakeTimers();
  told.mockClear();
  pressed.mockClear();
  [above, below, at] = [500, 1000, 0];
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const [from, to] = [at - above, at + SIGHT + below];
    const [top, high] = this.dataset.room === "above" ? [0, Math.max(0, from)] : this.dataset.room === "below" ? [to, HIGH - to] : [0, 0];
    return this.dataset.room ? new DOMRect(0, top - room().scrollTop, 300, high) : new DOMRect(0, 0, 300, SIGHT);
  });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(SIGHT);
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(HIGH);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("a long list that is moved", () => {
  it("is told after some way, and where it stands in the end, once", () => {
    render(<List />);
    for (let top = 50; top < 450; top += 50) moveTo(top);
    expect(told).not.toHaveBeenCalled();
    moveTo(450);
    expect(told).toHaveBeenCalledTimes(1);
    moveTo(480);
    expect(told).toHaveBeenCalledTimes(1);
    stands();
    expect(told).toHaveBeenCalledTimes(2);
    stands();
    expect(told).toHaveBeenCalledTimes(2);
  });
  it("is told sooner where the rows run short on the side it goes to", () => {
    render(<List />);
    moveTo(5000);
    told.mockClear();
    [above] = [300];
    moveTo(4950); // 250 are left
    expect(told).not.toHaveBeenCalled();
    moveTo(4930);
    expect(told).toHaveBeenCalledTimes(1);
    [below] = [300];
    moveTo(4980);
    expect(told).toHaveBeenCalledTimes(1);
    moveTo(5000);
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
    moveTo(HIGH - SIGHT, 50);
    expect(told).toHaveBeenCalledTimes(3);
  });
  it("counts from where it was told last, also when the page is drawn again in between", () => {
    const { rerender } = render(<List />);
    moveTo(200);
    rerender(<List turn={1} />);
    expect(told).not.toHaveBeenCalled();
    moveTo(460);
    expect(told).toHaveBeenCalledTimes(1);
    moveTo(500);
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
  it("whoever hears every move can tell one that is told late", () => {
    const heard: boolean[] = [];
    const hears = (e: Event) => heard.push(isLate(e));
    document.addEventListener("scroll", hears, true);
    render(<List />);
    moveTo(50);
    stands();
    document.removeEventListener("scroll", hears, true);
    expect(heard).toEqual([false, true]);
  });
});

describe("the mouse over a list that is moved", () => {
  it("meets the pane while the wheel moves it fast, and the row when it is slow, or stands, or the mouse moves", () => {
    render(<List />);
    expect(over()).toBe(false);
    wheelTo(40);
    expect(over()).toBe(true);
    for (let top = 43; top < 60; top += 3) {
      wheelTo(top);
      vi.advanceTimersByTime(30);
    }
    expect(over()).toBe(false);
    for (const ends of [stands, () => fireEvent.pointerMove(pane())]) {
      wheelTo(room().scrollTop + 50);
      expect(over()).toBe(true);
      ends();
      expect(over()).toBe(false);
    }
  });
  it("meets none for a finger, the keys or the bar at the side, nor while a button is held", () => {
    render(<List />);
    moveTo(60);
    expect(over()).toBe(false);
    fireEvent.wheel(room(), { buttons: 1 });
    moveTo(120);
    expect(over()).toBe(false);
  });
});
