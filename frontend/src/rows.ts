import { flushSync } from "react-dom";
// By its place, because its name leads here (vite.config.ts).
import { useVirtualizer as useTheirs } from "../node_modules/@tanstack/react-virtual/dist/esm/index.js";
export { defaultRangeExtractor, elementScroll } from "../node_modules/@tanstack/react-virtual/dist/esm/index.js";

type Options = Parameters<typeof useTheirs<HTMLElement, Element>>[0];

/**
 * The long table of the library asks here for its rows. It is told of a move once, and draws once for it. By itself it
 * would hear 150 ms later that the move is over, and go through all of its rows again to draw the same ones.
 */
export const useVirtualizer = (options: Options) =>
  useTheirs({
    ...options,
    observeElementOffset: (list, heard) => {
      const box = list.scrollElement!;
      const move = () => flushSync(() => heard(box.scrollTop, false));
      box.addEventListener("scroll", move, { passive: true });
      return () => box.removeEventListener("scroll", move);
    },
  });
