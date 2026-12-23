import { MOST_ORDERS } from "@/features/planning/api";
import { ACTION_MEANING, CONDITION_MEANING, type Meaning, ORDER_MEANING, OVERDUE_RECEIPTS } from "@/features/planning/meanings";
import { listUrl, type Overview } from "./api";

export interface QuickFilter {
  label: string;
  hint: string;
  /** What to do about it. The follow-up list on the Overview shows the filters that have one. */
  todo?: { step: string; color: string; meaning: Meaning };
  to: (range: { first: number; last: number }) => string;
  count: (o: Overview) => number;
  /** Overdue supply is counted in the snapshot month only, so a later period shows none. */
  snapshotMonth?: boolean;
}

const q = (label: string, hint: string, path: string, query: Record<string, string>, count: (o: Overview) => number, todo?: QuickFilter["todo"]): QuickFilter => ({
  label, hint, todo, to: (range) => listUrl(path, range, query), count,
});

/** On the Overview only: not one of the approved shortcuts. */
export const QC_REVIEW = q("QC hold review", "Materials that are short while stock is on QC hold", "/shortages", { action: "qc_review" }, (o) => o.material_counts.qc_review, { step: "Held stock could relieve these shortages", color: "var(--neutral)", meaning: ACTION_MEANING.qc_review });

/** The approved shortcuts (MASTER 33.5). Each one is an ordinary filter of an existing screen. */
export const QUICK_FILTERS: QuickFilter[] = [
  q("Ready now", "Orders with every material in stock", "/mo-readiness", { status: "ready_now" }, (o) => o.status_counts.ready_now ?? 0),
  q("Awaiting delivery confirmation", "Orders that count on overdue supply", "/mo-readiness", { awaiting: "1" }, (o) => o.awaiting, { step: "Confirm the overdue supply these orders count on", color: "var(--fill-late)", meaning: ORDER_MEANING.awaiting }),
  q("Critical shortages", "Materials to buy, most affected orders first", "/shortages", { action: "purchase" }, (o) => o.material_counts.purchase),
  q("One blocking material", "Orders that wait for exactly one material", "/mo-readiness", { one_blocker: "1" }, (o) => o.one_blocker),
  { ...q("Overdue receipts", "Receipts whose scheduled date has passed", "/procurement", { action: "late", sort: MOST_ORDERS }, (o) => o.overdue_receipts, { step: "Ask suppliers for a confirmed date", color: "var(--fill-late)", meaning: OVERDUE_RECEIPTS }), snapshotMonth: true },
  q("Delivery due this week", "Materials scheduled within 7 days from the snapshot date", "/material-plan", { flag: "due_week" }, (o) => o.due_week, { step: "Check that these materials arrive", color: "var(--fill-covered)", meaning: CONDITION_MEANING.due_week }),
  q("QC held materials", "Materials with stock on QC hold", "/material-plan", { flag: "held" }, (o) => o.held, { step: "Get the stock released or replaced", color: "var(--neutral)", meaning: CONDITION_MEANING.held }),
  q("Data issues", "Orders with something unknown or not confirmed", "/mo-readiness", { status: "data_issue" }, (o) => o.status_counts.data_issue ?? 0),
];
