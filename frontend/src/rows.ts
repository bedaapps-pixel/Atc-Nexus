import { useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
// By its place, because its name leads here (vite.config.ts).
import { useVirtualizer as useTheirs } from "../node_modules/@tanstack/react-virtual/dist/esm/index.js";
import { isLate } from "./late";
export { defaultRangeExtractor } from "../node_modules/@tanstack/react-virtual/dist/esm/index.js";

type Options = Parameters<typeof useTheirs<HTMLElement, Element>>[0];
type Rows = ReturnType<typeof useTheirs<HTMLElement, Element>>;

/** The rows of a long table that are drawn, each with its number in the list. The first line of `aria-rowindex` is the head's. */
const drawnIn = (box: HTMLElement | null) => [...(box?.querySelectorAll<HTMLElement>(":scope > table > tbody > tr[aria-rowindex]") ?? [])].map((row) => ({ row, i: Number(row.getAttribute("aria-rowindex")) - 2 }));
/** What is open under a row. */
const under = (row: HTMLElement) => (row.nextElementSibling?.classList.contains("hd-expanded") ? row.nextElementSibling.getBoundingClientRect().height : 0);

/** Tells the list something for which it neither draws again nor moves. */
function quietly(list: Rows, act: () => void): void {
  const { onChange } = list.options;
  const adjusts = list.shouldAdjustScrollPositionOnItemSizeChange;
  list.options.onChange = () => {};
  list.shouldAdjustScrollPositionOnItemSizeChange = () => false;
  try {
    act();
  } finally {
    list.options.onChange = onChange;
    list.shouldAdjustScrollPositionOnItemSizeChange = adjusts;
  }
}

/**
 * Stands between the library's long table and the rows it leaves out, until the library does this itself (0.18.0 does the
 * first). It takes every row for 34 pixels high, where ours have 48 to 90. So whenever other rows were drawn, all of them
 * jumped by the difference, and somebody who had just stopped a list pressed another row than the one they saw.
 *
 * - A row counts with the height it was seen with, and one never seen with the usual height of those seen first.
 * - When the list has come to rest, the rows in sight stay where they are, whatever is drawn above them.
 * - The table is drawn once for a move it is told of, and not once more a moment after it.
 */
export function useVirtualizer(options: Options): Rows {
  /** `plain` is what the library takes a closed row for; it changes with the size of the rows, and then all is measured anew. */
  const seen = useRef<{ plain: number; usual: number; of: Map<React.Key, number> } | null>(null);
  const key = options.getItemKey ?? ((i: number) => i);
  /** The library listens to a list once, and a list lives through a zoom, a filter and a sort: it asks for the measuring of today. */
  const newest = useRef(() => {});
  const rows: Rows = useTheirs({
    ...options,
    estimateSize: (i) => {
      const theirs = options.estimateSize(i);
      const known = seen.current;
      return known ? theirs - known.plain + (known.of.get(key(i) as React.Key) ?? known.usual) : theirs;
    },
    measureElement: (el, ...rest) => {
      const theirs = options.measureElement!(el, ...rest);
      const known = seen.current;
      return known ? theirs - known.plain + (known.of.get(key(Number((el as HTMLElement).dataset.index)) as React.Key) ?? known.usual) : theirs;
    },
    observeElementOffset: (list, heard) => {
      const box = list.scrollElement!;
      const move = (e: Event) => {
        newest.current();
        const rests = isLate(e);
        const { top, bottom } = box.getBoundingClientRect();
        const held = rests ? drawnIn(box).find(({ row }) => row.getBoundingClientRect().bottom > (top + bottom) / 2)?.row : undefined;
        const stood = held?.getBoundingClientRect().top ?? 0;
        flushSync(() => heard(box.scrollTop, false));
        const by = held?.isConnected ? held.getBoundingClientRect().top - stood : 0;
        if (Math.abs(by) >= 1) box.scrollTop += by;
      };
      box.addEventListener("scroll", move, { passive: true });
      return () => box.removeEventListener("scroll", move);
    },
  });
  /** Takes the heights of the rows that are drawn. What is drawn stays right by it, so nothing is drawn again, save the first time. */
  const measure = () => {
    if (options.enabled === false || rows.scrollElement?.closest("[data-print]")) return; // on paper every row is drawn
    const drawn = drawnIn(rows.scrollElement).filter(({ i }) => i < options.count);
    const closed = drawn.find(({ row }) => !under(row));
    if (!closed) return;
    const plain = options.estimateSize(closed.i);
    const sizes = drawn.map(({ row }) => row.getBoundingClientRect().height);
    if (!sizes.every(Boolean)) return; // not in sight, or no browser that lays out
    const known = seen.current;
    const of = known?.plain === plain ? known.of : new Map<React.Key, number>();
    drawn.forEach(({ i }, n) => of.set(key(i) as React.Key, sizes[n]!));
    if (known?.plain !== plain) {
      seen.current = { plain, usual: sizes.reduce((a, b) => a + b, 0) / sizes.length, of };
      return rows.measure();
    }
    quietly(rows, () => drawn.forEach(({ row, i }, n) => rows.resizeItem(i, sizes[n]! + under(row))));
  };
  useLayoutEffect(() => {
    newest.current = measure;
    measure();
  });
  return rows;
}
