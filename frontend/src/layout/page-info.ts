import { useLayoutEffect } from "react";
import { create } from "zustand";

interface PageInfo {
  title?: string;
  about?: string;
}

const usePageInfo = create<{ info: PageInfo | null }>(() => ({ info: null }));

/** What the open page calls itself. The top bar shows it. */
export const useCurrentPage = () => usePageInfo((s) => s.info);

export function useAnnouncePage(title: string | undefined, about?: string) {
  useLayoutEffect(() => {
    if (!title && !about) return;
    const info = { title, about };
    usePageInfo.setState({ info });
    // The next page may already have announced itself.
    return () => usePageInfo.setState((s) => (s.info === info ? { info: null } : s));
  }, [title, about]);
}
