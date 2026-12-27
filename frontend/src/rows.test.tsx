import { act, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useVirtualizer } from "./rows";

let drew = 0;
let list: ReturnType<typeof useVirtualizer>;
function Table() {
  const box = useRef<HTMLDivElement>(null);
  const rows = useVirtualizer({ count: 300, getScrollElement: () => box.current, estimateSize: () => 50, overscan: 4 });
  list = rows; // eslint-disable-line react-hooks/globals
  drew++;
  return <div ref={box} data-testid="box">{rows.getVirtualItems().map((r) => <p key={r.key}>{r.index}</p>)}</div>;
}
beforeEach(() => {
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(400);
});
afterEach(() => vi.restoreAllMocks());

test("a move draws the rows that are due once, and nothing is drawn again when it is over", async () => {
  const { getByTestId } = render(<Table />);
  drew = 0;
  const box = getByTestId("box");
  act(() => { box.scrollTop = 3000; box.dispatchEvent(new Event("scroll")); });
  expect(list.getVirtualItems().map((r) => r.index)).toContain(60);
  expect(drew).toBe(1);
  await act(() => new Promise((r) => setTimeout(r, 250))); // the library's own end of a move comes after 150
  expect(drew).toBe(1);
});
