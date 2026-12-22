import { useEffect, useLayoutEffect } from "react";
import { useLocation } from "react-router";
import { create } from "zustand";
import { findNav } from "./nav";

interface PageInfo {
  title: string;
  /** The page shows its name itself, because it is a record and not a menu entry. */
  shown: boolean;
}

const usePageInfo = create<{ info: PageInfo | null }>(() => ({ info: null }));

/** What the open page is called, by its own name or that of its menu entry, for headings and the browser tab. */
export function useCurrentPage(): PageInfo {
  const { pathname, search } = useLocation();
  const info = usePageInfo((s) => s.info);
  const page = info ?? { title: findNav(pathname, search)?.label ?? "Nexus", shown: false };
  useEffect(() => {
    document.title = page.title === "Nexus" ? page.title : `${page.title} | Nexus`;
    return () => void (document.title = "Nexus");
  }, [page.title]);
  return page;
}

export function useAnnouncePage(title: string | undefined, shown = false) {
  useLayoutEffect(() => {
    if (!title) return;
    const info = { title, shown };
    usePageInfo.setState({ info });
    // The next page may already have announced itself.
    return () => usePageInfo.setState((s) => (s.info === info ? { info: null } : s));
  }, [title, shown]);
}
