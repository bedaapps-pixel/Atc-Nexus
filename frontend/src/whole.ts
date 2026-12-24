import { useEffect, type RefObject } from "react";

/**
 * Where a list that is wider than its room comes to rest, so that no column stands half in sight: a figure cut by the
 * edge reads as another one. `starts` and `end` are the edges of the columns that move, `room` is what they can be seen in.
 */
export function atRest(starts: number[], end: number, room: number, left: number, onwards: boolean): { left: number; spare: number } {
  const edges = [...starts, end].map((e) => e - starts[0]!);
  const last = edges[edges.length - 1]!;
  if (last <= room + 1) return { left: 0, spare: 0 };
  // Further the way it was going, so that what was brought into sight stays there.
  const stops = edges.slice(0, -1);
  const stop = onwards ? (stops.find((e) => e >= left - 1) ?? stops[stops.length - 1]!) : (stops.findLast((e) => e <= left + 1) ?? 0);
  // Never further than it takes to see the last column.
  const enough = stops.find((e) => last - e <= room + 1);
  const to = enough === undefined ? stop : Math.min(stop, enough);
  const seen = edges.findLast((e) => e > to && e <= to + room + 1);
  return { left: to, spare: seen === undefined ? 0 : Math.max(0, to + room - seen) };
}

/** Holds the table inside `within` to that, whenever its room, its columns or its place change. */
export function useWholeColumns(within: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const box = within.current?.querySelector<HTMLElement>(".hd-scroll");
    const table = box?.querySelector("table");
    if (!box || !table) return;
    let was = box.scrollLeft;
    const settle = () => {
      const heads = [...table.querySelectorAll<HTMLElement>("thead tr:last-child > *")];
      const stays = table.querySelector<HTMLElement>("tbody [data-pin]");
      const pinned = stays && getComputedStyle(stays).position === "sticky" ? 1 : 0;
      if (heads.length <= pinned) return;
      const from = table.getBoundingClientRect().left;
      const starts = heads.slice(pinned).map((h) => h.getBoundingClientRect().left - from);
      const outer = box.parentElement!.clientWidth - (box.offsetWidth - box.clientWidth);
      const { left, spare } = atRest(starts, table.getBoundingClientRect().width, outer - starts[0]!, box.scrollLeft, box.scrollLeft >= was);
      box.style.marginInlineEnd = `${spare}px`;
      box.scrollLeft = left;
      was = box.scrollLeft;
    };
    settle();
    const watch = new ResizeObserver(settle);
    watch.observe(box.parentElement!);
    watch.observe(table);
    box.addEventListener("scrollend", settle);
    return () => {
      watch.disconnect();
      box.removeEventListener("scrollend", settle);
    };
  });
}
