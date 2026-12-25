/** What the ring and its list have in common: entries that hold others, which take their place. */
import { useState } from "react";
import type { RingItem } from "./ActionRing";

/** Another shortcut of Nexus or of the browser, such as Ctrl and K: it goes on, and what stands over the page makes room. */
export const isShortcut = (e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey">) => (e.ctrlKey || e.metaKey) && e.key.length === 1;

/** `from`: what had the focus before. It gets it back. */
export function useLevels(first: RingItem[], from: Element | null, onClose: () => void) {
  /** Which entries led to those that are seen, by their id: what stands on them can change meanwhile. */
  const [path, setPath] = useState<string[]>([]);
  const levels = path.reduce<RingItem[][]>((all, id) => [...all, all.at(-1)!.find((i) => i.id === id)?.items ?? []], [first]);
  const items = levels.at(-1)!;

  /** The focus goes back before anything runs: a panel or a question that opens then returns it there too. */
  const close = () => {
    onClose();
    if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
  };
  return {
    items,
    /** The entry they stand in. */
    inside: levels.at(-2)?.find((i) => i.id === path.at(-1)),
    level: path.join(" "),
    close,
    /** To the entry they stood in: its place. None: that was the first level, and all is closed. */
    back: (): number | null => {
      if (!path.length) {
        close();
        return null;
      }
      setPath(path.slice(0, -1));
      return levels.at(-2)!.findIndex((i) => i.id === path.at(-1));
    },
    /** Whether others came in its place. */
    pick: (item: RingItem | undefined): boolean => {
      if (!item || item.off) return false;
      if (item.items) {
        setPath([...path, item.id]);
        return true;
      }
      close();
      item.run?.();
      return false;
    },
  };
}
