import { useEffect, type RefObject } from "react";

/**
 * For a list that is wider than its room: how much of the room to cover, so that no column stands half in sight, as a
 * figure cut by the edge reads as another one; and how much room to add behind the last column, so that the list can
 * come to rest at the start of a column there too. `edges` are the starts of the columns that move, and the last one's end.
 */
export function spare(edges: number[], room: number, left: number): { cover: number; tail: number } {
  const all = edges.map((e) => e - edges[0]!);
  const last = all[all.length - 1]!;
  if (last <= room + 1) return { cover: 0, tail: 0 };
  const seen = all.findLast((e) => e > left + 1 && e <= left + room + 1);
  const enough = all.slice(0, -1).find((e) => last - e <= room + 1);
  return {
    // A column wider than the whole room is left as it is: it has to be moved through.
    cover: seen === undefined || seen === last ? 0 : Math.max(0, left + room - seen),
    tail: enough === undefined ? 0 : Math.max(0, enough + room - last),
  };
}

/**
 * Keeps the figures at the edge of the table inside `within` whole. The browser itself brings the list to rest at the
 * start of a column (`scroll-snap` in app.css); this only covers what is left at the other edge while it rests.
 * The list below stays as wide as it was, so it can be moved and pressed there too.
 */
export function useWholeColumns(within: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const list = within.current;
    const box = list?.querySelector<HTMLElement>(".hd-scroll");
    const table = box?.querySelector("table");
    if (!list || !box || !table) return;
    const say = (name: string, size: number) => list.style.setProperty(name, `${size}px`);
    let rests = 0;
    let was = box.scrollLeft;
    const settle = () => {
      const heads = [...table.querySelectorAll<HTMLElement>("thead tr:last-child > *")];
      const stays = table.querySelector<HTMLElement>("tbody [data-pin]");
      const pinned = stays && getComputedStyle(stays).position === "sticky" ? 1 : 0;
      if (heads.length <= pinned) return;
      const from = table.getBoundingClientRect();
      const edges = [...heads.slice(pinned).map((h) => h.getBoundingClientRect().left - from.left), from.width];
      const { cover, tail } = spare(edges, box.clientWidth - edges[0]!, box.scrollLeft);
      const seen = box.getBoundingClientRect();
      const outer = list.getBoundingClientRect();
      say("--held", edges[0]!);
      say("--tail", tail);
      say("--cover", cover);
      say("--cover-top", seen.top - outer.top + box.clientTop);
      say("--cover-end", outer.right - seen.left - box.clientLeft - box.clientWidth);
      say("--cover-high", box.clientHeight);
    };
    const moved = () => {
      if (Math.abs(box.scrollLeft - was) < 1) return;
      was = box.scrollLeft;
      say("--cover", 0);
      window.clearTimeout(rests);
      rests = window.setTimeout(settle, 120);
    };
    settle();
    const watch = new ResizeObserver(settle);
    for (const each of [list, box, table]) watch.observe(each);
    box.addEventListener("scroll", moved, { passive: true });
    return () => {
      window.clearTimeout(rests);
      watch.disconnect();
      box.removeEventListener("scroll", moved);
    };
  });
}
