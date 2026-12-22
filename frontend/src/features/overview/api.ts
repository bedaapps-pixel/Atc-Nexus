import type { MaterialFigure } from "@/features/planning/panel";
import { type Action, type Cause, type Qty, type RangeValue, type Status, usePlan } from "@/features/planning/api";

export type StatusCounts = Partial<Record<Status, number>>;
export type KpiAction = "purchase" | "expedite" | "late" | "qc_review";

export interface Overview {
  status_counts: StatusCounts;
  orders_total: number;
  causes: Cause[];
  /** Distinct material and unit pairs. One material can need several actions, so these overlap. */
  material_counts: Record<KpiAction, number>;
  materials_total: number;
  months: { month: string; label: string; offset: number; counts: StatusCounts }[];
  critical: { code: string; uom: string; name: string; action: Action; actions: Action[]; quantity: Qty; figure: MaterialFigure | null; affected_count: number; earliest_need: string | null }[];
  suppliers: { supplier: string; receipts: number; max_days: number; orders: number }[];
  supplier_count: number;
  exposure: { origin: string; late: number; expedite: number }[];
  awaiting: number;
  one_blocker: number;
  overdue_receipts: number;
  /** These two describe the material itself and do not depend on the period. */
  due_week: number;
  held: number;
}

export function useOverview({ first, last }: RangeValue) {
  return usePlan<Overview>("overview", { first, last });
}

/** Address of the screen that lists the records behind a number, for the same period. */
export function listUrl(path: string, range: { first: number; last: number }, query: Record<string, string>): string {
  return `${path}?${new URLSearchParams({ first: String(range.first), last: String(range.last), ...query })}`;
}
