import { flushSync } from "react-dom";
// By its place, because its name leads here (vite.config.ts).
import { useVirtualizer as useTheirs } from "../node_modules/@tanstack/react-virtual/dist/esm/index.js";
export { defaultRangeExtractor, elementScroll } from "../node_modules/@tanstack/react-virtual/dist/esm/index.js";

type Options = Parameters<typeof useTheirs<HTMLElement, Element>>[0];

/**
 * The long table of the library asks here for its rows.
 *
 * - It is told of a move once, and draws once for it. By itself it would hear 150 ms later that the move is over, and go
 *   through all of its rows again to draw the same ones.
 * - Home goes to the first row. On the way up the rows get their heights, and the table moves the list by each difference;
 *   a browser that is told to move a list gives up its own way there, and the list stood still some rows below the first.
 *
 * The browser tests keep the library packed together with this file: after a change here remove `nexus-made` in the folder for
 * what is temporary, or they try the old one.
 */
export const useVirtualizer = (options: Options) =>
  useTheirs({
    ...options,
    observeElementOffset: (list, heard) => {
      const box = list.scrollElement!;
      const ends = new AbortController();
      const on = { passive: true, signal: ends.signal };
      const goes = (home: boolean) => (list.shouldAdjustScrollPositionOnItemSizeChange = home ? () => false : undefined);
      box.addEventListener("scroll", () => flushSync(() => heard(box.scrollTop, false)), on);
      box.addEventListener("keydown", (e) => goes(e.key === "Home"), on);
      for (const over of ["scrollend", "wheel", "pointerdown", "touchstart"]) box.addEventListener(over, () => goes(false), on);
      return () => ends.abort();
    },
  });
