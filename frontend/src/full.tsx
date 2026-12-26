import { Button, useMedia } from "hadi-ui";
import { Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useOffer } from "./ring/offers";
import { FULL } from "./words";

/**
 * A list over the whole window. The page stays as it is, with its filters, order, place and open panel: only what stands
 * around the list is not drawn (app.css, `data-full`). It lasts until the button or Escape, or until another page opens.
 */
let state = { on: false, /** A list stands on the page. */ list: false };
const told = new Set<() => void>();
function put(next: Partial<typeof state>): void {
  state = { ...state, ...next };
  for (const tell of told) tell();
}
const hear = (tell: () => void) => {
  told.add(tell);
  return () => void told.delete(tell);
};
const useFull = () => useSyncExternalStore(hear, () => state);
export const leaveFull = () => put({ on: false });

/** What Escape closes first: a panel, a question, a menu. */
const OPEN = ".hd-panel, .hd-dialog, .hd-drawer, .hd-float";
/** On a phone the bar of the list would take a row of it, so there the button stands beside Filters. */
const useBeside = () => useMedia("(max-width: 640px)");

/** Set by a press: where the way back is another button than the way in, it takes the focus of the one that is gone. */
let moved = false;
const turn = (on: boolean) => {
  moved = true;
  put({ on });
};
function Press({ on }: { on: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!moved || !button.current?.checkVisibility()) return;
    moved = false;
    const at = document.activeElement;
    if (!at || at === document.body || !at.checkVisibility()) button.current.focus();
  }, [on]);
  return (
    <Button ref={button} variant="quiet" className="nx-full" icon={on ? <Minimize2 /> : <Maximize2 />} title={on ? "Back to the normal size (Esc)" : "The table over the whole window"} aria-label={FULL.label(on)} onClick={() => turn(!on)}>
      <span>{FULL.label(on)}</span>
    </Button>
  );
}
/** In the bar over a page: on a phone, and only where a list stands under it. */
export function FullBeside() {
  const { on, list } = useFull();
  return useBeside() && list ? <Press on={on} /> : null;
}
/** For the page of a list: the button for its bar, or null where that bar goes without. `there`: the list is drawn, and not something in its place. */
export function useFullList(there: boolean): ReactNode {
  const { on: asked } = useFull();
  const on = asked && there;
  const beside = useBeside();
  useOffer("full", there ? { on, turn: () => turn(!on) } : undefined);
  useLayoutEffect(() => {
    put({ list: there });
    return () => put({ list: false });
  }, [there]);
  useLayoutEffect(() => {
    if (!on) return;
    document.documentElement.toggleAttribute("data-full", true);
    return () => document.documentElement.removeAttribute("data-full");
  }, [on]);
  useEffect(() => {
    if (!on) return;
    // Asked before anybody has heard the key: what it closes is gone by the time it comes here.
    let free = false;
    const before = (e: KeyboardEvent) => { if (e.key === "Escape") free = !document.querySelector(OPEN); };
    const after = (e: KeyboardEvent) => { if (e.key === "Escape" && free && !e.defaultPrevented) turn(false); };
    window.addEventListener("keydown", before, true);
    window.addEventListener("keydown", after);
    return () => {
      window.removeEventListener("keydown", before, true);
      window.removeEventListener("keydown", after);
    };
  }, [on]);
  return beside && !on ? null : <Press on={on} />;
}
