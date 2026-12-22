import { useSyncExternalStore } from "react";

/** Follows a media query, for layouts that need another structure rather than another style. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", changed);
      return () => media.removeEventListener("change", changed);
    },
    () => window.matchMedia(query).matches,
  );
}

/** From this width the menu stands beside the page. */
export const useDesktop = () => !useMediaQuery("(max-width: 1023.98px)");
