import { useEffect, useRef, type RefObject } from "react";
import { isLate, tellsLate } from "./late";

/** So much room with rows beyond the sight is kept, in pixels, while the table is not told that it is moved. */
const KEEPS = 240;
/** And after so many it is told in any case: a few rows at a time are drawn sooner than many. */
const FAR = 450;
/** After so many milliseconds without another move it is told where it stands. A browser says so itself (`scrollend`), but after each single turn of some wheels. */
const RESTS = 150;
/** A list that moves so many pixels in one step runs away under the mouse: nobody aims at a row of it. */
const FAST = 8;
/** So long after such a step the mouse meets the rows again: longer than two pictures of a slow screen, and sooner than somebody sees where the rows are now and presses. */
const MEETS = 100;
/** So long after a turn of the wheel a move is still its own. */
const TURNS = 400;
/**
 * The library lights the head of the column under the mouse. The mouse has not left the column when the pane comes in
 * between, and each head that goes out and on again makes the browser style the whole table.
 */
const stays = (e: Event) => e.stopPropagation();
/**
 * A long list draws only the rows near the sight, and at every step of a scroll, sixty times a second, the table of the
 * library goes through all of them again, cell by cell. It has rows in reserve, so it is told of a move only when they
 * run short on the side it moves to, after some way, when it is moved sideways, at both ends, and at the rest. Whoever
 * has to know of each step listens at the document, which hears it before.
 *
 * While the wheel moves any list fast, its rows run away under a mouse that rests: each lit up for a moment, and the
 * browser looked for it anew at every step. So a pane that nobody sees (`.nx-glass`, app.css) lies over them for as long:
 * to switch it is one element, and to take the mouse from the rows would be all of them. It is gone when
 * the list goes slowly, and as soon as the mouse is moved, so whoever aims at a row meets the row.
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

    const pane = box.querySelector(":scope > .nx-glass") ?? document.createElement("i");
    if (!pane.isConnected) {
      pane.className = "nx-glass";
      pane.ariaHidden = "true";
      box.append(pane);
    }
    pane.addEventListener("pointerover", stays);
    let [turned, stood] = [-Infinity, box.scrollTop];
    let lies: ReturnType<typeof setTimeout> | undefined;
    const lift = () => {
      if (!lies) return;
      clearTimeout(lies);
      lies = undefined;
      pane.removeAttribute("data-over");
    };
    /** Only the wheel, and with no button down: a finger has no row lit, and whoever drags is at work on what it began at. */
    const turn = (e: WheelEvent) => { turned = e.buttons ? -Infinity : performance.now(); };
    /** Whoever presses is at a row, and a list that still runs out does not take it from them before they let go. */
    const press = () => { turned = -Infinity; lift(); };
    const pass = () => {
      const by = Math.abs(box.scrollTop - stood);
      stood = box.scrollTop;
      if (by < FAST || performance.now() - turned > TURNS) return;
      if (!lies) pane.setAttribute("data-over", "");
      clearTimeout(lies);
      lies = setTimeout(lift, MEETS);
    };

    /** Between which heights rows are drawn: between the room for those above that are not, and for those below. */
    const look = (top: number) => {
      const zero = box.getBoundingClientRect().top - top;
      const found = { from: -Infinity, to: Infinity };
      for (const room of table.querySelectorAll(":scope > tbody > tr[aria-hidden]")) {
        const { top: begins, bottom: ends } = room.getBoundingClientRect();
        if (begins - zero <= top) found.from = Math.max(found.from, ends - zero);
        else found.to = Math.min(found.to, begins - zero);
      }
      return found;
    };
    let rest: ReturnType<typeof setTimeout> | undefined;
    const tell = () => {
      if (box.scrollTop === knows.current!.top) return;
      box.dispatchEvent(tellsLate());
      // The rows in sight were held where they are as they took their height: that is no move.
      stood = knows.current!.top = box.scrollTop;
    };
    const move = (e: Event) => {
      if (e.target !== box) return;
      if (!isLate(e)) pass();
      if (!table.hasAttribute("aria-rowcount")) return; // without a count every row is drawn
      const was = knows.current!;
      const { scrollTop: top, scrollLeft: left, clientHeight: high } = box;
      const goes = top - was.top;
      clearTimeout(rest);
      const ends = top <= 0 || top + high >= box.scrollHeight - 1;
      if (!isLate(e) && !ends && left === was.left && Math.abs(goes) < FAR) {
        const drawn = look(top);
        if (goes < 0 ? top - drawn.from >= KEEPS : drawn.to - top - high >= KEEPS) {
          e.stopPropagation();
          rest = setTimeout(tell, RESTS);
          return;
        }
      }
      knows.current = { box, top, left };
    };
    if (knows.current.top !== box.scrollTop) rest = setTimeout(tell, RESTS);
    list.addEventListener("scroll", move, { capture: true, passive: true });
    list.addEventListener("wheel", turn, { capture: true, passive: true });
    list.addEventListener("pointermove", lift, { capture: true, passive: true });
    list.addEventListener("pointerdown", press, { capture: true, passive: true });
    return () => {
      clearTimeout(rest);
      lift();
      list.removeEventListener("scroll", move, { capture: true });
      list.removeEventListener("wheel", turn, { capture: true });
      list.removeEventListener("pointermove", lift, { capture: true });
      list.removeEventListener("pointerdown", press, { capture: true });
    };
  });
}
