import { createContext, useEffect, useEffectEvent, useRef, type RefObject } from "react";

/** From the open row to the one before and the one after it, without going back to the list. */
export interface Steps {
  /** The keys of the list as it stands there: in its order, with its filters. */
  keys: string[];
  /** The one that is open. */
  now: string;
  onGo: (key: string) => void;
}
export const StepsHere = createContext<Steps | null>(null);

/** What was opened by a step and not by a press in the list: the focus stays on the button, and the list follows. */
let reached: { key: string; at: number; past: string[] } | null = null;
/** Also one that was passed: whoever presses fast is further than what is drawn. */
export const isReached = (key: string) => reached?.key === key || !!reached?.past.includes(key);
export function step({ keys, now, onGo }: Steps, by: 1 | -1): void {
  const last = reached && keys[reached.at] === reached.key ? reached : { key: now, at: keys.indexOf(now), past: [] };
  const at = last.at + by;
  const key = keys[at];
  if (key === undefined) return;
  reached = { key, at, past: [...last.past, last.key] };
  onGo(key);
}
/** The one that was stepped to last, and not one that was passed. */
export const isLast = (key: string) => reached?.key === key;
/** This one is drawn: opened by a step, and those before it are done with; or from the list, and no step is on its way. */
export function arrived(key: string): void {
  if (reached?.key === key) reached.past = [];
  else if (!isReached(key)) reached = null;
}

/** The panel that closed was reached by a step: the focus goes to its row, and Back does not take it to the one that was pressed at first (hooks.ts, `useBack`). */
let led = false;
export const isLed = () => led;
/** Another place in the history: what was before is none of it. */
export const forgetLed = () => void (led = false);

/** So often is looked where a row stands that is not drawn yet. Each look is nearer: ten are enough for some ten thousand rows, each with a few frames. */
const LOOKS = 60;
/** The row of a place in the list, for a list that says nothing of it itself: in a long one the drawn rows know their number, in Procurement each heading is one. */
function rowAt(list: HTMLElement, at: number): HTMLElement | null {
  if (list.querySelector("tr[aria-rowindex]")) return list.querySelector<HTMLElement>(`tbody tr[aria-rowindex="${at + 2}"]`);
  const all = list.querySelectorAll<HTMLElement>("tr.nx-group");
  return (all.length ? all : list.querySelectorAll<HTMLElement>("tbody tr[data-row], .hd-cards > li"))[at] ?? null;
}
const idle = () => !document.activeElement || document.activeElement === document.body;
/** Until then a list that comes back is put where it was before (hooks.ts, `useSpot`). */
const PUT = 8;
/** So many frames more it is held in sight: rows above it that are drawn for the first time take their own height by then. */
const HOLDS = 12;
/**
 * Brings the row that a step opened into sight. A long list draws only the rows in view (hadi-ui, `fill`): so it is moved
 * until the row is among them, and then no further than it takes.
 * When the panel closes the focus goes to that row, as it goes to the one that was pressed. On a phone the list is drawn
 * again only then, so there it is moved then.
 */
export function useFollow(within: RefObject<HTMLElement | null>, open: string | null | undefined): void {
  const last = useRef<HTMLElement | null>(null);
  /** What was open here a moment ago: a step on another page is none of this list. */
  const was = useRef<string | null>(null);
  useEffect(() => {
    const list = within.current;
    const goal = reached;
    const closes = !open && !!goal && was.current === goal.key;
    was.current = open ?? null;
    if (!open) {
      const row = last.current;
      last.current = reached = null;
      if (!closes) return;
      led = true;
      if (row?.isConnected) return idle() ? row.focus({ preventScroll: true }) : undefined;
    } else if (goal?.key !== open) return;
    if (!list || !goal) return;
    const { at } = goal;
    let [frame, wait, holds, looks, over, under] = [0, closes ? PUT : 0, HOLDS, 0, 0, Infinity];
    let before = "";
    const look = () => {
      if (wait-- > 0) return void (frame = requestAnimationFrame(look));
      const row = closes ? rowAt(list, at) : list.querySelector<HTMLElement>("[data-open]");
      const room = row?.closest<HTMLElement>(".hd-scroll, .hd-cards") ?? list.querySelector<HTMLElement>(".hd-scroll");
      if (!room?.clientHeight) return; // on a phone the panel stands in place of the list
      if (under === Infinity) under = room.scrollHeight;
      if (row) {
        const opens = row.querySelector<HTMLElement>(".hd-open, .hd-link, button");
        near(room, row);
        if (!closes) last.current = opens;
        else if (idle()) opens?.focus({ preventScroll: true });
        if (holds-- > 0) frame = requestAnimationFrame(look);
        return;
      }
      const drawn = [...room.querySelectorAll<HTMLElement>("tbody tr[aria-rowindex]")];
      const [first, end] = [drawn[0], drawn.at(-1)];
      if (!first || !end || looks++ > LOOKS) return;
      frame = requestAnimationFrame(look);
      // The rows of the place it was moved to come a frame or two later: until then those of before say nothing.
      const now = `${first.ariaRowIndex} ${end.ariaRowIndex}`;
      if (now === before) return;
      before = now;
      // Halves what is left of the way each time: how high the rows are that are not drawn is known to nobody.
      if (at < Number(first.ariaRowIndex) - 2) under = room.scrollTop;
      else over = room.scrollTop;
      room.scrollTop = (over + under) / 2;
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [open, within]);
}
/** The same for rows that know where they stand (DateRows.tsx). `go`: brings the row of a place into sight; with `focus` when the panel closes. */
export function useStepped(open: string | null | undefined, go: (at: number, focus: boolean) => void): void {
  const was = useRef<string | null>(null);
  const bring = useEffectEvent(go);
  useEffect(() => {
    const goal = reached;
    const before = was.current;
    was.current = open ?? null;
    if (!open) reached = null;
    if (!goal || goal.key !== (open ?? before)) return;
    // On a phone the panel stood in place of the rows, and they have their height again a moment later.
    if (!open) led = true;
    // Asked now: until then the panel gives the focus back to the row that was pressed at first, where that one is still there.
    const free = !open && idle();
    const frame = requestAnimationFrame(() => bring(goal.at, free));
    return () => cancelAnimationFrame(frame);
  }, [open]);
}
/** No further than it takes: clear of the headings above it and of the totals under it, which stay in sight. */
function near(room: HTMLElement, row: HTMLElement): void {
  const high = (of: string) => room.querySelector<HTMLElement>(of)?.getBoundingClientRect().height ?? 0;
  const [seen, at] = [room.getBoundingClientRect(), row.getBoundingClientRect()];
  const [top, bottom] = [seen.top + high("thead"), seen.top + room.clientTop + room.clientHeight - high("tfoot")];
  if (at.top < top) room.scrollTop -= top - at.top;
  else if (at.bottom > bottom) room.scrollTop += Math.min(at.bottom - bottom, at.top - top);
}
