/**
 * What a page needs, fetched before it is opened: its program, and the list it shows as it opens. A press then finds
 * both. Nothing is fetched twice, for the page asks in the same way (`once`), and a fetch that fails says nothing: the
 * page asks again and says it itself.
 */
import { useEffect, useEffectEvent } from "react";
import { pageAt } from "./addresses";
import { board } from "./api/board";
import { buying } from "./api/buying";
import type { Data } from "./api/data";
import { materials, shortages } from "./api/materials";
import { orders } from "./api/orders";
import { overview } from "./api/overview";
import { reports } from "./api/reports";
import { renewViews, viewsKnown } from "./api/views";
import { PAGES } from "./kept";
import { fetchPage } from "./pages";

type Plan = Pick<Data, "revision" | "defaultMonths" | "published">;

/** What each page asks first when it opens for the months that a plan opens with. */
const LISTS: Record<string, (revision: number, months: number) => Promise<unknown>[]> = {
  "/overview": (r, m) => [overview(r, m), board(r, m)],
  "/materials": (r, m) => [materials(r, m)],
  "/plan": (r, m) => [materials(r, m)],
  "/orders": (r, m) => [orders(r, m)],
  "/shortages": (r, m) => [shortages(r, m)],
  "/procurement": (r, m) => [buying(r, m)],
  "/reports": (r, m) => [reports(r, m)],
};
/** With one of these in its address a page asks for something else. */
const OTHERS = ["months", "from", "by", "material", "kept"];

/** `all`: false for its program alone. */
export function ahead(href: string, plan?: Plan, all = true): Promise<unknown> {
  const { pathname, searchParams } = new URL(href, location.origin);
  fetchPage(pathname);
  const page = pageAt(pathname);
  const list = LISTS[page];
  if (all && page.slice(1) in PAGES) renewViews(page.slice(1));
  if (!all || !list || !plan?.published.some((p) => p.inUse) || OTHERS.some((name) => searchParams.has(name))) return Promise.resolve();
  // A view of the person's own may open the page with something else.
  if (!searchParams.size && viewsKnown(page.slice(1))?.some((v) => v.opens && OTHERS.some((name) => v.state.at[name]))) return Promise.resolve();
  return Promise.allSettled(list(plan.revision, plan.defaultMonths));
}

/** So long the pointer has to rest on a link: whoever only moves over the menu asks for nothing. */
const RESTS = 60;
/** After so long the other pages of the menu are fetched, one after the other, and each only while nobody has moved or pressed anything for as long: a list of ten thousand orders takes the line, and then the page for a moment, away from what somebody does. */
const QUIET = 2500;
/** What says that somebody is at work on the page. */
const BUSY = ["pointerdown", "keydown", "wheel", "touchmove"];
/**
 * On a fast line the lists of the menu come in a quiet moment. On a slow one, and where somebody saves, a list comes
 * when its link is pressed and not before: whoever rests on three links would wait for three lists. Not every browser
 * says what line it has: then a list comes when the pointer rests on a link of the menu, and not on each order in a table.
 */
const line = (): "fast" | "slow" | undefined => {
  const it = (navigator as { connection?: { effectiveType?: string; saveData?: boolean; downlink?: number } }).connection;
  return it && (!it.saveData && it.effectiveType === "4g" && (it.downlink ?? 0) >= 1.5 ? "fast" : "slow");
};

/** Around all pages: what the pointer, a finger or the keyboard is about to open, and in a quiet moment the pages of the menu. */
export function useAhead(plan: Plan | null, pages: string[]): void {
  const fetch = useEffectEvent((target: EventTarget | null, pressed: boolean) => {
    const link = target instanceof Element ? target.closest<HTMLAnchorElement>('a[href^="/"]') : null;
    if (plan && link && !link.hasAttribute("download") && !link.pathname.startsWith("/api/") && link.pathname !== location.pathname) void ahead(link.href, plan, pressed || (line() ? line() === "fast" : !link.search));
  });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const rests = (e: Event) => {
      clearTimeout(timer);
      timer = setTimeout(() => fetch(e.target, false), RESTS);
    };
    const now = (e: Event) => fetch(e.target, true);
    document.addEventListener("pointerover", rests, { passive: true });
    document.addEventListener("pointerdown", now, { passive: true });
    document.addEventListener("focusin", rests);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerover", rests);
      document.removeEventListener("pointerdown", now);
      document.removeEventListener("focusin", rests);
    };
  }, []);

  const revision = plan?.revision;
  const others = useEffectEvent(async (still: () => Promise<void>, gone: () => boolean) => {
    for (const page of pages) {
      await still();
      if (gone() || line() !== "fast" || document.visibilityState !== "visible") return;
      await ahead(page, plan!);
    }
  });
  useEffect(() => {
    if (!revision) return;
    let [gone, last] = [false, Date.now()];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const works = () => void (last = Date.now());
    /** When nobody has done anything for a while. */
    const still = () => new Promise<void>((then) => {
      const look = () => {
        const left = last + QUIET - Date.now();
        if (left > 0) timer = setTimeout(look, left);
        else then();
      };
      look();
    });
    for (const what of BUSY) document.addEventListener(what, works, { passive: true, capture: true });
    void others(still, () => gone);
    return () => {
      gone = true;
      clearTimeout(timer);
      for (const what of BUSY) document.removeEventListener(what, works, { capture: true });
    };
  }, [revision]);
}
