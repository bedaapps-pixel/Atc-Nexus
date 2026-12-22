import { create } from "zustand";
import type { RangeValue } from "./api";

export type MaterialSection = "summary" | "projection" | "demand" | "incoming" | "allocation";

export type PanelEntry =
  | { kind: "material"; code: string; uom: string; range: RangeValue; section?: MaterialSection }
  | { kind: "order"; ref: string; range: RangeValue }
  | { kind: "receipts"; by: "po" | "supplier"; value: string; range: RangeValue }
  | { kind: "task"; id: number; title: string }
  | { kind: "period"; code: string; uom: string; start: string; range: RangeValue };

/** `visit` tells two openings of the same record apart. */
type Placed = PanelEntry & { scroll: number; visit: number };
let visits = 0;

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
  /** Place beside the page where the panel stands on a wide screen. */
  dock: HTMLElement | null;
  setDock: (dock: HTMLElement | null) => void;
}

/** Drill-down side panel shared by every planning screen. */
export const usePanel = create<PanelState>((set) => ({
  stack: [],
  wide: false,
  opener: null,
  open: (entry) => set({ stack: [{ ...entry, scroll: 0, visit: ++visits }], opener: document.activeElement }),
  push: (entry, scroll) =>
    set((s) => ({ stack: [...s.stack.map((e, i) => (i === s.stack.length - 1 ? { ...e, scroll } : e)), { ...entry, scroll: 0, visit: ++visits }] })),
  back: () => set((s) => ({ stack: s.stack.slice(0, -1) })),
  close: () => set({ stack: [] }),
  toggleWide: () => set((s) => ({ wide: !s.wide })),
  dock: null,
  setDock: (dock) => set({ dock }),
}));

/** Row key of the record whose details are open, so its table can mark it. */
export const useOpenRow = () =>
  usePanel((s) => {
    const e = s.stack[0];
    if (e?.kind === "order") return e.ref;
    if (e?.kind === "task") return String(e.id);
    return e?.kind === "material" || e?.kind === "period" ? `${e.code} ${e.uom}` : undefined;
  });
