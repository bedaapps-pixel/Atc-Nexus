import { createContext, useEffect, useRef, type RefObject } from "react";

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
/** This one is drawn: opened by a step, and those before it are done with; or from the list, and no step is on its way. */
export function arrived(key: string): void {
  if (reached?.key === key) reached.past = [];
  else if (!isReached(key)) reached = null;
}

/** So often is looked where a row stands that is not drawn yet. Each look is nearer: ten are enough for some ten thousand rows, each with a few frames. */
const LOOKS = 60;
/**
 * Brings the row that a step opened into sight. A long list draws only the rows in view (hadi-ui, `fill`): so it is moved
 * until the row is among them, and then no further than it takes.
 * When the panel closes the focus goes to that row, as it goes to the one that was pressed.
 */
export function useFollow(within: RefObject<HTMLElement | null>, open: string | null | undefined): void {
  const last = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const list = within.current;
    if (!open) {
      const row = last.current;
      last.current = null;
      if (reached && row?.isConnected && (!document.activeElement || document.activeElement === document.body)) row.focus({ preventScroll: true });
      reached = null;
      return;
    }
    if (reached?.key !== open || !list) return;
    const { at } = reached;
    let [frame, looks, over, under] = [0, 0, 0, Infinity];
    let before = "";
    const look = () => {
      const row = list.querySelector<HTMLElement>("[data-open]");
      const room = row?.closest<HTMLElement>(".hd-scroll, .hd-cards") ?? list.querySelector<HTMLElement>(".hd-scroll");
      if (!room?.clientHeight) return; // on a phone the panel stands in place of the list
      if (under === Infinity) under = room.scrollHeight;
      if (row) {
        last.current = row.querySelector<HTMLElement>(".hd-open, .hd-link, button");
        return near(room, row);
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
/** No further than it takes: clear of the headings above it and of the totals under it, which stay in sight. */
function near(room: HTMLElement, row: HTMLElement): void {
  const high = (of: string) => room.querySelector<HTMLElement>(of)?.getBoundingClientRect().height ?? 0;
  const [seen, at] = [room.getBoundingClientRect(), row.getBoundingClientRect()];
  const [top, bottom] = [seen.top + high("thead"), seen.top + room.clientTop + room.clientHeight - high("tfoot")];
  if (at.top < top) room.scrollTop -= top - at.top;
  else if (at.bottom > bottom) room.scrollTop += Math.min(at.bottom - bottom, at.top - top);
}
