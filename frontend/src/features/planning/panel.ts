import { create } from "zustand";
import { materialKey, type RangeValue } from "./api";

export type MaterialSection = "summary" | "projection" | "demand" | "incoming" | "allocation";

/** A worked-out quantity of a material that can show its sum. */
export type MaterialFigure = "opening" | "allocated" | "demand" | "incoming" | "conditional" | "uncovered" | "uncovered_in_range";
/** A worked-out quantity of one period. */
export type PeriodMeasure = "opening" | "demand" | "incoming" | "incoming_dated" | "incoming_conditional" | "shortage" | "closing";

export type PanelEntry =
  | { kind: "material"; code: string; uom: string; range: RangeValue; figure?: MaterialFigure }
  | { kind: "order"; ref: string; range: RangeValue }
  | { kind: "receipts"; by: "po" | "supplier"; value: string; range: RangeValue }
  | { kind: "task"; id: number; title: string }
  | { kind: "period"; code: string; uom: string; start: string; range: RangeValue; measure?: PeriodMeasure };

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
}));

function rowKeyOf(e: PanelEntry | undefined): string | undefined {
  if (e?.kind === "order") return e.ref;
  if (e?.kind === "task") return String(e.id);
  return e?.kind === "material" || e?.kind === "period" ? materialKey(e) : undefined;
}

/** Whether the details of the record in this table row are open. */
export const useIsOpen = (rowKey: string) => usePanel((s) => rowKeyOf(s.stack[0]) === rowKey);
