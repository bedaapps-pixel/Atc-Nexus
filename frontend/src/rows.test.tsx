import { act, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { tellsLate } from "./late";
import { useVirtualizer } from "./rows";

/** Every third row is twice as high as the others, and all of them are higher than the table says. */
const high = (i: number, zoom: number) => (i % 3 ? 50 : 100) * zoom;
let [drew, zoomed, print] = [0, 1, false];
let list: ReturnType<typeof useVirtualizer>;

function Table({ zoom = 1, count = 300 }: { zoom?: number; count?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const rows = useVirtualizer({ count, getScrollElement: () => box.current, estimateSize: () => 34 * zoom, getItemKey: (i) => `r${i}`, overscan: 4 });
  list = rows; // eslint-disable-line react-hooks/globals
  drew++;
  return (
    <div data-print={print || undefined}>
      <div ref={box} data-testid="box">
        <table><tbody>{rows.getVirtualItems().map((r) => <tr key={r.key} aria-rowindex={r.index + 2}><td>{r.index}</td></tr>)}</tbody></table>
      </div>
    </div>
  );
}

beforeEach(() => {
  [drew, zoomed, print] = [0, 1, false];
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(400);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(400);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return new DOMRect(0, 0, 400, this instanceof HTMLTableRowElement ? high(Number(this.getAttribute("aria-rowindex")) - 2, zoomed) : 400);
  });
});
afterEach(() => vi.restoreAllMocks());

const goes = (box: HTMLElement, top: number, e = new Event("scroll")) => act(() => { box.scrollTop = top; box.dispatchEvent(e); });
const real = (to: number, zoom: number) => Array.from({ length: to }, (_, i) => high(i, zoom)).reduce((a, b) => a + b, 0);

test("a row that was seen counts with its own height, and one that was not with the usual one", () => {
  const { getByTestId } = render(<Table />);
  expect(list.getTotalSize()).toBeGreaterThan(300 * 55); // and not 300 times 34
  for (let top = 0; top <= 3000; top += 200) goes(getByTestId("box"), top);
  const first = list.getVirtualItems()[0]!;
  expect(first.index).toBeGreaterThan(20);
  expect(first.start).toBe(real(first.index, 1));
});

test("a move draws once, and nothing is drawn again when it is over", async () => {
  const { getByTestId } = render(<Table />);
  drew = 0;
  goes(getByTestId("box"), 900);
  expect(drew).toBe(1);
  await act(() => new Promise((r) => setTimeout(r, 250)));
  goes(getByTestId("box"), 900, tellsLate());
  expect(drew).toBe(1);
});

test("a list that is made smaller on the open page learns its heights once, and keeps them", () => {
  const { getByTestId, rerender } = render(<Table />);
  goes(getByTestId("box"), 600);
  zoomed = 0.5;
  rerender(<Table zoom={0.5} />);
  for (let top = 600; top >= 0; top -= 100) goes(getByTestId("box"), top);
  for (let top = 0; top <= 1500; top += 100) goes(getByTestId("box"), top);
  const first = list.getVirtualItems()[0]!;
  expect(first.index).toBeGreaterThan(20);
  expect(first.start).toBe(real(first.index, 0.5));
});

test("on paper nothing is measured", () => {
  print = true;
  render(<Table />);
  expect(list.getTotalSize()).toBe(300 * 34);
});
