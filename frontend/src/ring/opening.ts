/** The ways into the action ring: the wheel of the mouse, Ctrl and “.”, a long press; and the menu key into the same as a list. */
import { useEffect, useEffectEvent } from "react";
import type { Point } from "./ActionRing";

/** A finger that stays so long, and moves no further than that, asks for the ring: else it scrolls. */
const [LONG, DRIFT] = [450, 10];
/** While something of the page stands over it, the ring stays closed. */
export const OVER = "[role=dialog], [role=alertdialog], [role=menu], .nx-ring-over";
export const TYPES = "input, select, textarea, [contenteditable]";
/** Here the wheel stays the browser's: a new tab, or what a system pastes with it. */
const WHEELS = `a[href], :is(${TYPES})`;
const ROW = "#hd-main :is(tr, li, [data-opens]), aside.hd-panel";

export interface Opens {
  at: Point;
  /** What was under the pointer, or has the focus. */
  el: Element | null;
  held: boolean;
  keys: boolean;
}

/** `isRow`: whether a finger is held on one thing of a list. On words the browser marks them, and on a link it asks. */
export function useOpening(isRow: (el: Element | null) => boolean, onRing: (how: Opens) => void, onList: (how: Pick<Opens, "at" | "el">) => void): void {
  const held = useEffectEvent(isRow);
  const ring = useEffectEvent(onRing);
  const list = useEffectEvent(onList);
  useEffect(() => {
    /** Where the pointer is, and whether the hand or the keys were used last. */
    const last = { x: innerWidth / 2, y: innerHeight / 2, keys: false };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let finger: Point | null = null;
    let took = false;
    /** The press of the wheel that is on opened the ring. */
    let wheel = false;
    const busy = () => !!document.querySelector(OVER);
    const on = (e: Event) => (e.target instanceof Element ? e.target : null);

    const down = (e: PointerEvent) => {
      const el = on(e);
      Object.assign(last, { x: e.clientX, y: e.clientY, keys: false });
      if (e.pointerType === "touch") {
        clearTimeout(timer);
        took = false;
        finger = null;
        if (!e.isPrimary || busy() || !el?.closest("#hd-main") || el.closest(TYPES) || !held(el)) return;
        const at = (finger = { x: e.clientX, y: e.clientY });
        timer = setTimeout(() => {
          if (busy()) return;
          took = true;
          if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(12); // else the browser refuses, and says so
          ring({ at, el, held: true, keys: false });
        }, LONG);
        return;
      }
      wheel = e.button === 1 && !busy() && !el?.closest(WHEELS);
      if (wheel) ring({ at: { x: e.clientX, y: e.clientY }, el, held: true, keys: false });
    };
    /** Without this the browser begins to scroll by itself. */
    const mouse = (e: MouseEvent) => { if (e.button === 1 && wheel) e.preventDefault(); };
    const move = (e: PointerEvent) => {
      Object.assign(last, { x: e.clientX, y: e.clientY, keys: false });
      if (finger && Math.hypot(e.clientX - finger.x, e.clientY - finger.y) > DRIFT) clearTimeout(timer);
    };
    const stop = () => clearTimeout(timer);
    /** The finger that opened the ring must not press the row under it as well. */
    const end = (e: TouchEvent) => {
      stop();
      if (took) e.preventDefault();
      took = false;
    };
    /** The browser's own menu, which a long press asks for too, and the menu key a moment after ours has opened. */
    const menu = (e: MouseEvent) => {
      if (!took && (e.button === 2 || !document.querySelector(".nx-ring-list"))) return;
      e.preventDefault();
      e.stopPropagation(); // or it would shut what has just opened
    };
    const key = (e: KeyboardEvent) => {
      const at = document.activeElement;
      if (e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && e.code === "Period") {
        if (busy()) return;
        e.preventDefault();
        const row = last.keys ? at?.closest(ROW) : null;
        if (at && row) {
          const b = at.getBoundingClientRect();
          ring({ at: { x: b.left + Math.min(b.width, 80), y: b.top + b.height / 2 }, el: at, held: false, keys: true });
        } else ring({ at: { x: last.x, y: last.y }, el: document.elementFromPoint(last.x, last.y), held: false, keys: true });
      } else if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
        if (busy() || !at?.closest(ROW) || at.matches(TYPES)) return;
        e.preventDefault();
        const b = at.getBoundingClientRect();
        list({ at: { x: b.left + 12, y: b.bottom }, el: at });
      } else if (!["Control", "Shift", "Alt", "Meta"].includes(e.key)) last.keys = true;
    };
    const how = { capture: true };
    addEventListener("pointerdown", down, how);
    addEventListener("mousedown", mouse, how);
    addEventListener("pointermove", move, how);
    addEventListener("pointercancel", stop, how);
    addEventListener("pointerup", stop, how);
    addEventListener("touchend", end, { capture: true, passive: false });
    addEventListener("contextmenu", menu, how);
    addEventListener("keydown", key, how);
    return () => {
      stop();
      removeEventListener("pointerdown", down, how);
      removeEventListener("mousedown", mouse, how);
      removeEventListener("pointermove", move, how);
      removeEventListener("pointercancel", stop, how);
      removeEventListener("pointerup", stop, how);
      removeEventListener("touchend", end, how);
      removeEventListener("contextmenu", menu, how);
      removeEventListener("keydown", key, how);
    };
  }, []);
}
