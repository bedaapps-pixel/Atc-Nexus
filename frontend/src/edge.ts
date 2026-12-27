import { useEffect, type RefObject } from "react";

/** The columns that stay. The ticks and the arrows before them stay too, and are none. */
const NAMES = "[data-pin]:not(.hd-lead)";
/** So near its foot a long list is held still (app.css, `data-last`). */
const [NEAR, TRIES] = [1200, 8];
/** So long after it was moved, in milliseconds, the rows it then draws may still take another height. */
const SETTLES = 500;
/**
 * The edges of a list that is wider than its room. A fade of one width says that there is more behind the far edge, and
 * another one that something lies under the columns that stay (app.css): a figure cut there is not read as another one.
 * Nothing at the edge changes its size while the list is moved, and the list stays where the hand leaves it.
 * It is measured only when something takes another size, and a scroll does no more than ask whether it is at an end.
 */
export function useEdge(within: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const list = within.current;
    const box = list?.querySelector<HTMLElement>(".hd-scroll");
    const table = box?.querySelector("table");
    if (!list || !box || !table) {
      for (const mark of ["data-more", "data-moved"]) list?.removeAttribute(mark); // nothing is drawn that could be cut
      return;
    }
    let end = { high: box.scrollHeight, tries: 0 };
    let moved = -SETTLES;
    /** Moved to its end, a long list draws other rows and ends elsewhere by then: it goes on to there, and does not chase it for ever. What somebody unfolds at the end is no such thing. */
    const goesOn = () => {
      if (performance.now() - moved > SETTLES || !table.hasAttribute("aria-rowcount")) return void (end = { high: box.scrollHeight, tries: 0 });
      const [high, most] = [box.scrollHeight, box.scrollHeight - box.clientHeight];
      const there = box.scrollTop > 0 && box.scrollTop >= Math.min(most, end.high - box.clientHeight) - 1;
      const again = there && most - box.scrollTop > 1 && end.tries < TRIES;
      end = { high, tries: again ? end.tries + 1 : there ? end.tries : 0 };
      if (again) box.scrollTop = high;
    };
    const more = () => {
      goesOn();
      const moves = box.scrollLeft > 1;
      const goes = box.scrollWidth - box.clientWidth - box.scrollLeft > 1;
      const last = box.scrollHeight - box.clientHeight - box.scrollTop < NEAR;
      list.toggleAttribute("data-moved", moves);
      list.toggleAttribute("data-more", goes);
      list.toggleAttribute("data-last", last);
    };
    /** Where the columns that stay end, from the start of the list, with the ticks and the arrows before them. */
    const held = () => {
      const stay = [...(table.querySelector("tbody tr:has([data-pin])")?.children ?? [])].filter((c) => c.matches("[data-pin]") && getComputedStyle(c).position === "sticky");
      const one = list.hasAttribute("data-one") ? stay.findIndex((c) => c.matches(NAMES)) + 1 : stay.length;
      return stay.slice(0, one).reduce((sum, c) => sum + c.getBoundingClientRect().width, 0);
    };
    /** Beside an open panel two columns that stay could leave no room for the figures: then only the first one stays. */
    const enough = () => {
      const wide = (h: HTMLElement) => h.getBoundingClientRect().width;
      const heads = [...(table.tHead?.rows[table.tHead.rows.length - 1]?.children ?? [])] as HTMLElement[];
      const [pins, move] = [heads.filter((h) => h.matches(NAMES)), heads.filter((h) => !h.matches("[data-pin], .hd-lead"))];
      const left = box.clientWidth - heads.filter((h) => !move.includes(h)).reduce((sum, h) => sum + wide(h), 0);
      list.toggleAttribute("data-one", pins.length > 1 && left < 2 * Math.max(0, ...move.map(wide)));
    };
    /** Everything is read before anything is written: a size that is asked for after a change makes the browser lay out the whole list again. */
    const measure = () => {
      enough();
      const seen = box.getBoundingClientRect();
      const outer = list.getBoundingClientRect();
      const sizes = {
        "--edge-top": seen.top - outer.top + box.clientTop,
        "--edge-end": outer.right - seen.left - box.clientLeft - box.clientWidth, // beside a scroll bar that takes room
        "--edge-high": box.clientHeight,
        "--edge-held": seen.left - outer.left + box.clientLeft + held(),
        "--edge-wide": box.clientWidth,
      };
      more();
      for (const [name, size] of Object.entries(sizes)) list.style.setProperty(name, `${size}px`);
      list.style.setProperty("--edge-drawn", table.style.zoom || "1"); // these are as they stand on the screen, and what is in the table is drawn so much larger
    };
    measure();
    const watch = new ResizeObserver(measure);
    for (const each of [list, box, table]) watch.observe(each);
    const move = () => {
      moved = performance.now();
      more();
    };
    box.addEventListener("scroll", move, { passive: true });
    return () => {
      watch.disconnect();
      box.removeEventListener("scroll", move);
    };
  });
}
