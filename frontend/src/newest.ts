/** A page that is left open is of the version it was opened with, and Nexus goes on: it is loaded again by itself, when nobody is at it and nothing would be lost. */
import { useEffect, useRef } from "react";
import { onPage } from "./run/writing";

/** The program that this page runs, as the first page of its version names it. */
const mine = () => document.querySelector("script[type=module][src]")?.getAttribute("src") ?? "";
/** Nobody has touched it for so long. */
const LEFT = 5 * 60_000;
/** Once for each version: a server that names one and gives another would be asked without end. */
const TRIED = "nexus.newest";

const typed = () => [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("textarea, input:not([type=checkbox], [type=radio], [type=range], [type=search], [type=file])")].some((e) => e.value.trim() !== "");
/**
 * What the window alone holds, and a page that is loaded again has not: words, ticks, a form, a list that is open, steps
 * that are carried out, and what is on its way. What cannot be seen in one of these says so itself by `data-unsaved`; a
 * password that is shown once has `data-private`. Only a press brings the full screen of a television back.
 */
const HOLDS = "[data-unsaved], [data-private], [role=dialog]:not(:has(.nx-news)), [role=alertdialog], [role=menu], .nx-macro, .nx-tour-head"; // what is new is told again after it
/** Something is being filled in or carried out here. */
export const held = () => typed() || onPage() || !!document.fullscreenElement || !!document.querySelector(HOLDS);
const holds = () => held() || !!document.querySelector("[aria-busy=true]");

/**
 * `held`: files were chosen and not sent, which nothing on the page shows. `asked` is called before the server is asked,
 * since whoever comes back to the window touches it at once, and `hears` with the program that it names.
 */
export function useNewest(held: boolean, load = () => location.reload()): { asked: () => void; hears: (newest: string | undefined) => void } {
  const touched = useRef(0);
  const left = useRef(false);
  const holding = useRef(held);
  useEffect(() => { holding.current = held; });
  useEffect(() => {
    const now = () => { touched.current = Date.now(); };
    now();
    const HANDS = ["pointerdown", "keydown", "wheel", "touchmove"];
    for (const hand of HANDS) window.addEventListener(hand, now, { capture: true, passive: true });
    return () => { for (const hand of HANDS) window.removeEventListener(hand, now, { capture: true }); };
  }, []);
  return {
    asked: () => { left.current = Date.now() - touched.current >= LEFT; },
    hears: (newest) => {
      if (!newest || !mine() || newest === mine() || !left.current || holding.current || holds()) return;
      try {
        if (sessionStorage.getItem(TRIED) === newest) return;
        sessionStorage.setItem(TRIED, newest);
      } catch {
        return; // it could not be known whether this was tried
      }
      load();
    },
  };
}
