import { useEffect, useRef, type RefObject } from "react";

/** The library draws this many rows beyond the sight on either side (`overscan` in its DataTable; calm.test.tsx asks whether it still does). */
export const SPARE = 12;
/** After so many milliseconds without another move the table is told where it stands. */
const RESTS = 120;
/** And after so many the rows are again under the mouse. A turn of the wheel comes sooner after the one before. */
const STILL = 150;
/** The moves that are told late, so that they are let through. */
const late = new WeakSet<Event>();
/**
 * A long list draws only the rows near the sight, and at every step of a scroll, sixty times a second, the table of the
 * library goes through all of them again, cell by cell. It has rows in reserve, so it is told of a move only when half of
 * them have come into sight, when it is moved sideways, at both ends, and at the rest. Whoever has to know of each step
 * listens at the document, which hears it before.
 *
 * While any list is moved, its rows run away under a mouse that rests: each lit up for a moment, and the browser looked
 * for it anew at every step. So a pane that nobody sees (`.nx-glass`, app.css) lies over them until the list stands still
 * or the mouse is moved: to switch it is one element, and to take the mouse from the rows would be all of them. A press
 * that comes sooner still goes to what is seen under it.
 */
export function useCalm(within: RefObject<HTMLElement | null>): void {
  /** Where the table was told that it stands. It outlives a drawing of the page, of which the table hears nothing. */
  const knows = useRef<{ box: HTMLElement; top: number; left: number } | null>(null);
  useEffect(() => {
    const list = within.current;
    const box = list?.querySelector<HTMLElement>(".hd-scroll");
    const table = box?.querySelector("table");
    if (!list || !box || !table) return;
    if (knows.current?.box !== box) knows.current = { box, top: box.scrollTop, left: box.scrollLeft };
    let high = 0;
    let rest: ReturnType<typeof setTimeout> | undefined;
    const waits = () => {
      clearTimeout(rest);
      rest = setTimeout(() => {
        const now = new Event("scroll");
        late.add(now);
        box.dispatchEvent(now);
      }, RESTS);
    };
    const pane = box.querySelector(":scope > .nx-glass") ?? document.createElement("i");
    if (!pane.isConnected) {
      pane.className = "nx-glass";
      pane.ariaHidden = "true";
      box.append(pane);
    }
    let rolls: ReturnType<typeof setTimeout> | undefined;
    const stands = () => {
      clearTimeout(rolls);
      rolls = undefined;
      pane.removeAttribute("data-over");
    };
    /** What a press met that came while the rows were not there. */
    let met: Element | null = null;
    const press = (e: PointerEvent) => {
      met = null;
      if (e.target !== pane) return;
      stands();
      met = document.elementFromPoint(e.clientX, e.clientY);
    };
    const click = (e: MouseEvent) => {
      const at = met;
      met = null;
      if (!at || !table.contains(at) || !(e.target instanceof Element) || !e.target.contains(at)) return; // it went to what both have around them
      e.stopPropagation();
      at.dispatchEvent(new MouseEvent("click", e));
    };
    const move = (e: Event) => {
      if (e.target === box && !late.has(e)) {
        clearTimeout(rolls);
        if (!rolls) pane.setAttribute("data-over", "");
        rolls = setTimeout(stands, STILL);
      }
      if (e.target !== box || !table.hasAttribute("aria-rowcount")) return; // without a count every row is drawn
      const was = knows.current!;
      const { scrollTop: top, scrollLeft: left } = box;
      high ||= table.querySelector("tbody tr[data-row]")?.getBoundingClientRect().height ?? 0;
      const ends = top <= 0 || top + box.clientHeight >= box.scrollHeight - 1;
      if (late.has(e) || ends || left !== was.left || Math.abs(top - was.top) >= (SPARE / 2) * high) {
        clearTimeout(rest);
        knows.current = { box, top, left };
      } else {
        e.stopPropagation();
        waits();
      }
    };
    if (knows.current.top !== box.scrollTop) waits();
    list.addEventListener("scroll", move, { capture: true, passive: true });
    list.addEventListener("pointermove", stands, { passive: true });
    list.addEventListener("pointerdown", press, { capture: true, passive: true });
    list.addEventListener("click", click, { capture: true });
    return () => {
      clearTimeout(rest);
      stands();
      list.removeEventListener("pointermove", stands);
      list.removeEventListener("pointerdown", press, { capture: true });
      list.removeEventListener("click", click, { capture: true });
      list.removeEventListener("scroll", move, { capture: true });
    };
  });
}
