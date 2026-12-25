/**
 * What a page needs, fetched before it is opened: its program, and the list it shows as it opens. A press then finds
 * both. Nothing is fetched twice, for the page asks in the same way (`once`), and a fetch that fails says nothing: the
 * page asks again and says it itself.
 */
import { useEffect, useEffectEvent } from "react";
import { board } from "./api/board";
import { buying } from "./api/buying";
import type { Data } from "./api/data";
import { materials, shortages } from "./api/materials";
import { orders } from "./api/orders";
import { overview } from "./api/overview";
import { reports } from "./api/reports";
import { viewsKnown } from "./api/views";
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

export function ahead(href: string, plan?: Plan): Promise<unknown> {
  const { pathname, searchParams } = new URL(href, location.origin);
  fetchPage(pathname);
  const page = pathname === "/" ? "/overview" : pathname;
  const list = LISTS[page];
  if (!list || !plan?.published.some((p) => p.inUse) || OTHERS.some((name) => searchParams.has(name))) return Promise.resolve();
  // A view of the person's own may open the page with other months.
  if (!searchParams.size && viewsKnown(page.slice(1))?.some((v) => v.opens && v.state.at.months)) return Promise.resolve();
  return Promise.allSettled(list(plan.revision, plan.defaultMonths));
}

/** So long the pointer has to rest on a link: whoever only moves over the menu asks for nothing. */
const RESTS = 60;
/** After so long without anything on its way the other pages of the menu are fetched, one after the other. */
const QUIET = 2500;
/** Not said by every browser. On a slow line, and where somebody saves, only what is pointed at comes ahead. */
const fast = () => {
  const line = (navigator as { connection?: { effectiveType?: string; saveData?: boolean; downlink?: number } }).connection;
  return !!line && !line.saveData && line.effectiveType === "4g" && (line.downlink ?? 0) >= 1.5;
};

/** Around all pages: what the pointer, a finger or the keyboard is about to open, and in a quiet moment the pages of the menu. */
export function useAhead(plan: Plan | null, pages: string[]): void {
  const fetch = useEffectEvent((target: EventTarget | null) => {
    const link = target instanceof Element ? target.closest<HTMLAnchorElement>('a[href^="/"]') : null;
    if (plan && link && !link.hasAttribute("download") && !link.pathname.startsWith("/api/") && link.pathname !== location.pathname) void ahead(link.href, plan);
  });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const rests = (e: Event) => {
      clearTimeout(timer);
      timer = setTimeout(() => fetch(e.target), RESTS);
    };
    const now = (e: Event) => fetch(e.target);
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
  const others = useEffectEvent(async (gone: () => boolean) => {
    for (const page of pages) fetchPage(page);
    for (const page of pages) {
      if (gone() || !fast() || document.visibilityState !== "visible") return;
      await ahead(page, plan!);
    }
  });
  useEffect(() => {
    if (!revision) return;
    let gone = false;
    const timer = setTimeout(() => void others(() => gone), QUIET);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [revision]);
}
