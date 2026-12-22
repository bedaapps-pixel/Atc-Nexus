import { listUrl, type Overview } from "./api";

export interface QuickFilter {
  label: string;
  hint: string;
  /** What the count counts, in the singular. */
  unit: string;
  /** The Overview already shows this number elsewhere; the filter is still offered by Ctrl+K. */
  repeats?: boolean;
  to: (range: { first: number; last: number }) => string;
  count: (o: Overview) => number;
}

const q = (label: string, hint: string, path: string, query: Record<string, string>, count: (o: Overview) => number, unit = "order", repeats = false): QuickFilter => ({ label, hint, unit, repeats, to: (range) => listUrl(path, range, query), count });

/** The approved shortcuts (MASTER 33.5). Each one is an ordinary filter of an existing screen. */
export const QUICK_FILTERS: QuickFilter[] = [
  q("Ready now", "Orders with every material in stock", "/mo-readiness", { status: "ready_now" }, (o) => o.status_counts.ready_now ?? 0, "order", true),
  q("Awaiting delivery confirmation", "Orders that count on overdue supply", "/mo-readiness", { awaiting: "1" }, (o) => o.awaiting),
  q("Critical shortages", "Materials to buy, most affected orders first", "/shortages", { action: "purchase" }, (o) => o.material_counts.purchase, "material", true),
  q("One blocking material", "Orders that wait for exactly one material", "/mo-readiness", { one_blocker: "1" }, (o) => o.one_blocker),
  q("Overdue receipts", "Receipts whose scheduled date has passed", "/procurement", { action: "late" }, (o) => o.overdue_receipts, "receipt"),
  q("Delivery due this week", "Materials scheduled within 7 days from the snapshot date", "/material-plan", { flag: "due_week" }, (o) => o.due_week, "material"),
  q("QC held materials", "Materials with stock on QC hold", "/material-plan", { flag: "held" }, (o) => o.held, "material"),
  q("Data issues", "Orders that cannot be evaluated until data is corrected", "/mo-readiness", { status: "data_issue" }, (o) => o.status_counts.data_issue ?? 0, "order", true),
];
