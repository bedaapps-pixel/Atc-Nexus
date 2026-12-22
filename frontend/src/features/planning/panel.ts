import { create } from "zustand";
import type { RangeValue } from "./api";

export type PanelEntry =
  | { kind: "material"; code: string; uom: string; range: RangeValue }
  | { kind: "order"; ref: string; range: RangeValue }
  | { kind: "receipts"; by: "po" | "supplier"; value: string; range: RangeValue }
  | { kind: "task"; id: number; title: string }
  | { kind: "period"; code: string; uom: string; start: string; range: RangeValue };

type Placed = PanelEntry & { scroll: number };

interface PanelState {
  stack: Placed[];
  wide: boolean;
  /** Control that opened the panel; focus returns to it on close. */
  opener: Element | null;
  open: (entry: PanelEntry) => void;
  /** Drill further from inside the panel, remembering where the reader was. */
  push: (entry: PanelEntry, scroll: number) => void;
  back: () => void;
  close: () => void;
  toggleWide: () => void;
}

/** Drill-down side panel shared by every planning screen. */
export const usePanel = create<PanelState>((set) => ({
  stack: [],
  wide: false,
  opener: null,
  open: (entry) => set({ stack: [{ ...entry, scroll: 0 }], opener: document.activeElement }),
  push: (entry, scroll) =>
    set((s) => ({ stack: [...s.stack.map((e, i) => (i === s.stack.length - 1 ? { ...e, scroll } : e)), { ...entry, scroll: 0 }] })),
  back: () => set((s) => ({ stack: s.stack.slice(0, -1) })),
  close: () => set({ stack: [] }),
  toggleWide: () => set((s) => ({ wide: !s.wide })),
}));
