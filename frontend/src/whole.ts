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
 * start of a column (`scroll-snap` in app.css); this covers what is left at the other edge while it rests, and helps a
 * wheel over a column so wide that the browser would always take it back to where it was.
 * The list below stays as wide as it was, so it can be moved and pressed there too.
 */
export function useWholeColumns(within: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const list = within.current;
    const box = list?.querySelector<HTMLElement>(".hd-scroll");
    const table = box?.querySelector("table");
    if (!list || !box || !table) return;
    const say = (name: string, size: number) => list.style.setProperty(name, `${size}px`);
    /** The starts of the columns that move, and the end of the last one, from the start of the table. */
    const edges = () => {
      const heads = [...table.querySelectorAll<HTMLElement>("thead tr:last-child > *")];
      const stays = table.querySelector<HTMLElement>("tbody [data-pin]");
      const pinned = stays && getComputedStyle(stays).position === "sticky" ? 1 : 0;
      const from = table.getBoundingClientRect();
      return heads.length > pinned ? [...heads.slice(pinned).map((h) => h.getBoundingClientRect().left - from.left), from.width] : [0, 0];
    };
    const settle = () => {
      const at = edges();
      const { cover, tail } = spare(at, box.clientWidth - at[0]!, box.scrollLeft);
      const seen = box.getBoundingClientRect();
      const outer = list.getBoundingClientRect();
      say("--held", at[0]!);
      say("--tail", tail);
      say("--cover", cover);
      say("--cover-top", seen.top - outer.top + box.clientTop);
      say("--cover-end", outer.right - seen.left - box.clientLeft - box.clientWidth);
      say("--cover-high", box.clientHeight);
    };
    let timer = 0;
    let was = box.scrollLeft;
    let stood = was; // where it rested last
    let turned = 0; // how far the wheel was turned sideways since
    let down = 0; // and up or down: a list that is read downwards drifts a little
    const rest = () => {
      window.clearTimeout(timer);
      const by = Math.abs(turned) > down ? turned : 0;
      turned = down = 0;
      if (Math.abs(by) >= 40 && Math.abs(box.scrollLeft - stood) < 2) {
        const stops = edges().slice(0, -1).map((e, _, all) => e - all[0]!);
        const next = by > 0 ? stops.find((e) => e > stood + 2) : stops.findLast((e) => e < stood - 2);
        if (next !== undefined) box.scrollLeft = next;
      }
      stood = box.scrollLeft;
      settle();
    };
    const moved = () => {
      if (Math.abs(box.scrollLeft - was) < 1) return;
      was = box.scrollLeft;
      say("--cover", 0);
      window.clearTimeout(timer);
      // An older Safari does not say when a list has come to rest, and Chrome may say it before it tells of the last move.
      timer = window.setTimeout(rest, 400);
    };
    const wheel = (e: WheelEvent) => {
      const unit = e.deltaMode ? 40 : 1; // some browsers count lines
      const aside = e.shiftKey && !e.deltaX;
      turned += (aside ? e.deltaY : e.deltaX) * unit;
      if (!aside) down += Math.abs(e.deltaY) * unit;
    };
    settle();
    const watch = new ResizeObserver(settle);
    for (const each of [list, box, table]) watch.observe(each);
    box.addEventListener("scroll", moved, { passive: true });
    box.addEventListener("scrollend", rest);
    box.addEventListener("wheel", wheel, { passive: true });
    return () => {
      window.clearTimeout(timer);
      watch.disconnect();
      box.removeEventListener("scroll", moved);
      box.removeEventListener("scrollend", rest);
      box.removeEventListener("wheel", wheel);
    };
  });
}
