import { MOST_ORDERS } from "@/features/planning/api";
import { listUrl, type Overview } from "./api";

export interface QuickFilter {
  label: string;
  hint: string;
  /** What to do about it. The follow-up list on the Overview shows the filters that have one. */
  todo?: { step: string; color: string };
  to: (range: { first: number; last: number }) => string;
  count: (o: Overview) => number;
  /** Overdue supply is counted in the snapshot month only, so a later period shows none. */
  snapshotMonth?: boolean;
}

const q = (label: string, hint: string, path: string, query: Record<string, string>, count: (o: Overview) => number, step?: string, color = ""): QuickFilter => ({
  label, hint, todo: step ? { step, color } : undefined, to: (range) => listUrl(path, range, query), count,
});

/** On the Overview only: not one of the approved shortcuts. */
export const QC_REVIEW = q("QC hold review", "Materials that are short while stock is on QC hold", "/shortages", { action: "qc_review" }, (o) => o.material_counts.qc_review, "Held stock could relieve these shortages", "var(--neutral)");

/** The approved shortcuts (MASTER 33.5). Each one is an ordinary filter of an existing screen. */
export const QUICK_FILTERS: QuickFilter[] = [
  q("Ready now", "Orders with every material in stock", "/mo-readiness", { status: "ready_now" }, (o) => o.status_counts.ready_now ?? 0),
  q("Awaiting delivery confirmation", "Orders that count on overdue supply", "/mo-readiness", { awaiting: "1" }, (o) => o.awaiting, "Confirm the overdue supply these orders count on", "var(--fill-late)"),
  q("Critical shortages", "Materials to buy, most affected orders first", "/shortages", { action: "purchase" }, (o) => o.material_counts.purchase),
  q("One blocking material", "Orders that wait for exactly one material", "/mo-readiness", { one_blocker: "1" }, (o) => o.one_blocker),
  { ...q("Overdue receipts", "Receipts whose scheduled date has passed", "/procurement", { action: "late", sort: MOST_ORDERS }, (o) => o.overdue_receipts, "Ask suppliers for a confirmed date", "var(--fill-late)"), snapshotMonth: true },
  q("Delivery due this week", "Materials scheduled within 7 days from the snapshot date", "/material-plan", { flag: "due_week" }, (o) => o.due_week, "Check that these materials arrive", "var(--fill-covered)"),
  q("QC held materials", "Materials with stock on QC hold", "/material-plan", { flag: "held" }, (o) => o.held, "Get the stock released or replaced", "var(--neutral)"),
  q("Data issues", "Orders with something unknown or not confirmed", "/mo-readiness", { status: "data_issue" }, (o) => o.status_counts.data_issue ?? 0),
];
