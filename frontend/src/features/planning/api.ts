import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";
import type { Page } from "@/features/admin/api";
import { useActiveSnapshot } from "@/features/datacenter/api";
import { api, ApiError, type Query } from "@/lib/api";
import { useViewedRevision } from "@/lib/revision";

/** Decimal quantity as sent by the server. `null` means unknown, never zero. */
export type Qty = string | null;
export type Status = "ready_now" | "covered_by_incoming" | "late_material" | "uncovered_shortage" | "data_issue" | "no_material_lines";
export type Action = "purchase" | "expedite" | "late" | "qc_review" | "verify" | "data_issue";
export type Granularity = "month" | "half" | "week";

export interface PeriodHeader {
  start: string;
  end: string;
  label: string;
  month: string;
}

export interface PeriodCell {
  start: string;
  opening: Qty;
  demand: string;
  backlog: string;
  incoming: string;
  incoming_dated: string;
  incoming_conditional: string;
  closing: Qty;
  shortage: Qty;
  deferred_out: string;
}

/** Short, or above zero only because of overdue supply that has no confirmed date. */
export type BalanceState = "short" | "not_confirmed";

export interface PlanPeriod extends PeriodCell {
  state: BalanceState | null;
}

export interface MaterialBase {
  code: string;
  uom: string;
  name: string;
  category: string;
  on_hand: Qty;
  hold: string;
  opening: Qty;
  allocated_stock: Qty;
  stock_left: Qty;
  status: "ok" | "unknown_stock" | "unresolved_priority";
  reasons: string[];
  supply_flags: string[];
  excluded: boolean;
  demand_total: string;
  uncovered: string;
  order_count: number;
}

export interface MaterialRow extends MaterialBase {
  incoming: string;
  incoming_conditional: string;
  earliest_start: string | null;
  periods: PeriodCell[];
}

/** A material with what is short, when, and what to do about it in the selected period. */
export interface PlanRow extends MaterialRow {
  /** Month in the period with the first shortage. Without it, a `most_short` means short since before the period. */
  first_short: string | null;
  /** Lowest month-end balance below zero, and its month. */
  most_short: Qty;
  most_short_month: string | null;
  actions: Action[];
  /** Demand of the period that no stock or receipt covers. */
  uncovered_in_range: string;
  periods: PlanPeriod[];
}

/** The conditions that are counted above the Material Plan. */
export const COUNTED = [
  { key: "short", label: "Short" },
  { key: "not_confirmed", label: "Not confirmed" },
  { key: "due_week", label: "Due this week" },
  { key: "held", label: "QC hold" },
  { key: "unknown", label: "Unknown" },
] as const;
export type Counted = (typeof COUNTED)[number]["key"];

export interface ReceiptRef {
  id: string;
  po: string | null;
  transfer: string;
  supplier: string | null;
  country: string | null;
  scheduled: string | null;
  status: string | null;
  row: number;
}

export const receiptName = (r: Pick<ReceiptRef, "po" | "transfer"> | null) => [r?.po, r?.transfer].filter(Boolean).join(" / ") || "a receipt";

export interface Lot extends ReceiptRef {
  overdue: boolean;
  usable: string | null;
  open_qty: string;
  allocated: string;
  remaining: string;
  affected_orders: { ref: string; qty: string }[];
}

export interface MaterialDetail extends MaterialBase {
  incoming: string;
  incoming_conditional: string;
  incoming_control: Qty;
  uncovered_in_range: string;
  stock_only: boolean;
  zero_lines: number;
  period_headers: PeriodHeader[];
  periods: PlanPeriod[];
  receipts: Lot[];
  other_receipts: (ReceiptRef & { open_qty: Qty })[];
  stock_rows: { kind: "stock" | "hold"; row: number; on_hand: string }[];
}

export interface Source {
  kind: "stock" | "overdue" | "dated";
  qty: string;
  usable: string | null;
  receipt: ReceiptRef | null;
}

export interface DemandRow {
  id: string;
  row: number;
  fifo_rank: number;
  order_ref: string;
  product: string;
  sec_item: string | null;
  code: string;
  uom: string;
  start: string;
  backlog: boolean;
  required: string;
  stock: Qty;
  overdue: Qty;
  dated: Qty;
  uncovered: Qty;
  gap_at_start: Qty;
  status: Status;
  reasons: string[];
  ready_date: string | null;
  sources: Source[];
}

export interface PeriodExplanation extends PlanPeriod {
  /** All overdue supply of the material, and the balance without it. */
  overdue_total: string;
  closing_confirmed: Qty;
  code: string;
  uom: string;
  name: string;
  label: string;
  end: string;
  first_period: boolean;
  on_hand: Qty;
  hold: string;
  demand_count: number;
  demand_lines: { order_ref: string; row: number; start: string; required: string; stock: Qty; overdue: Qty; dated: Qty; uncovered: Qty; backlog: boolean }[];
  receipt_lines: { po: string | null; transfer: string; row: number; supplier: string | null; scheduled: string; usable: string | null; overdue: boolean; qty: string; allocated: string }[];
  stock_rows: { kind: "stock" | "hold"; row: number; on_hand: string }[];
  files: Record<string, string>;
  rule_version: string;
}

/** The only material an order still waits for. */
export interface LastMissing {
  code: string;
  uom: string;
  name: string;
  status: Status;
  kind: "shortage" | "timing" | "uncertain";
  required: string;
  missing: Qty;
  expected: string | null;
  reasons: string[];
}

export interface ReceiptLine {
  id: string;
  row: number;
  po: string | null;
  transfer: string;
  supplier: string | null;
  country: string | null;
  code: string | null;
  uom: string | null;
  name: string;
  scheduled: string | null;
  status: string | null;
  open_qty: Qty;
  planned: boolean;
  usable: string | null;
  overdue: boolean;
  allocated: Qty;
  opens: boolean;
}

/** Why orders are "Data issue", with what clears it. Each order has one cause, so the counts add up to the status. */
export interface Cause {
  key: string;
  label: string;
  next_step: string;
  /** The follow-up lines to work on, when the next step is taken there. */
  action: Action | null;
  count: number;
  /** Of these, the orders that also wait for material that is short or late. */
  also_blocked: number;
}

export interface OrderRow {
  ref: string;
  product: string;
  product_group: string | null;
  sec_item: string | null;
  sec_source: string;
  so_line: string | null;
  order_qty: Qty;
  product_uom: string | null;
  start: string | null;
  state: string;
  status: Status;
  reasons: string[];
  blockers: { code: string; uom: string; name: string; status: Status }[];
  blocker_count: number;
  /** Only with the one-blocker filter. */
  last_missing?: LastMissing;
  issue_count: number;
  ready_date: string | null;
  days_late: number | null;
  awaiting_confirmation: boolean;
  overlap_review: boolean;
  excluded_codes: string[];
  children: string[];
  parent: string | null;
  /** Only for the status "Data issue". */
  cause: string | null;
  cause_label: string | null;
  next_step: string | null;
}

export interface OrderLine extends DemandRow {
  name: string;
  category: string;
  on_hand: Qty;
  hold: string;
  opening: Qty;
  excluded: boolean;
}

export interface OrderDetail extends OrderRow {
  warnings: string[];
  end: string | null;
  bom: string | null;
  source: string | null;
  row: number | null;
  lines: OrderLine[];
  issues: { order_ref: string; row: number | null; message: string; code: string }[];
  other_components: { row: number; code: string | null; name: string; category: string; uom: string | null; qty: Qty; note: string }[];
  linked: { ref: string; product: string; status: Status; start: string | null }[];
  overlap_with: string[];
  overlap_reductions?: { code: string; uom: string; quantity: string; keep_ref: string; reduce_ref: string; evidence: string }[];
}

export interface ShortageRow extends MaterialRow {
  actions: Action[];
  purchase: string;
  expedite: string;
  overdue: string;
  overdue_credit: string;
  qc_relief: string;
  shortage: Qty;
  earliest_need: string | null;
  suppliers: string[];
  origins: string[];
  pos: string[];
  affected_count: number;
  affected_orders: string[];
}

export interface FollowUp {
  id: string;
  action: Action;
  code: string;
  uom: string;
  name: string;
  category: string;
  quantity: string;
  open_qty: Qty;
  supplier: string;
  origin: string;
  po: string | null;
  transfer: string | null;
  scheduled: string | null;
  usable: string | null;
  target_date: string | null;
  target_passed: boolean;
  days: number | null;
  earliest_need: string | null;
  affected_count: number;
  affected_orders: string[];
  what: string;
  next_step: string;
  /** Same follow-up in every publication; links it to its open task. */
  source_key: string;
  task: { id: number; assignee: string } | null;
}

export interface FollowUpGroup {
  key: string;
  label: string;
  note: string;
  lines: number;
  /** Different orders that count on these lines. */
  orders: number;
}

export interface Facets {
  categories: string[];
  uoms: string[];
  groups: string[];
  sec_items: string[];
  states: string[];
  suppliers: string[];
  causes: { value: string; label: string }[];
}

export interface Exclusion {
  id: number;
  code: string;
  name: string;
  category: string;
  method: Method;
  method_label: string;
  method_value: string;
  reason: string;
  created_by: string;
  created_at: string;
  removed_by: string | null;
  removed_at: string | null;
  removed_reason: string;
}

export type Method = "code" | "prefix" | "category";

export interface ExclusionList {
  revision: number;
  applied_revision: number | null;
  active: Exclusion[];
  history: Exclusion[];
  to_review: { method: Method; value: string; count: number }[];
}

export interface Candidate {
  code: string;
  name: string;
  category: string;
  uoms: string[];
  order_count: number;
  excluded: boolean;
}

export const PAGE_SIZE = 100;

export const MATERIAL_FLAGS = [
  { value: "short", label: "Short" },
  { value: "not_confirmed", label: "Not confirmed" },
  { value: "negative", label: "Negative balance" },
  { value: "uncovered", label: "Uncovered in the period" },
  { value: "overdue", label: "Overdue supply" },
  { value: "due_week", label: "Delivery due this week" },
  { value: "held", label: "QC hold" },
  { value: "unknown", label: "Unknown stock" },
  { value: "verify", label: "Verify supply" },
  { value: "excluded", label: "Globally excluded" },
];

export const ORIGINS = ["Local", "Import", "Unknown"];

/** Options for a value that can be missing on an order. */
export const withNone = (values: string[] | undefined) => [{ value: "__none__", label: "Unassigned" }, ...(values ?? []).map((v) => ({ value: v, label: v }))];

/** Read published planning data for the revision this tab shows; exclusion changes re-read it. Paths without a section are under `/plan`. */
export function usePlan<T>(path: string, query: Query, enabled = true) {
  const revision = useViewedRevision((s) => s.viewing);
  const applied = useActiveSnapshot().data?.exclusions?.applied ?? null;
  return useQuery({
    queryKey: ["data", revision, applied, path, query],
    queryFn: ({ signal }) => api<T>(path.startsWith("procurement/") ? `/${path}` : `/plan/${path}`, { query: { ...query, revision }, signal }),
    enabled: enabled && revision !== null && revision > 0,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
  });
}

/** A material is a code in one unit. */
export const materialKey = (m: { code: string; uom: string }) => `${m.code} ${m.uom}`;

export type Paged<T, X = unknown> = Page<T> & X;

export function useFacets() {
  return usePlan<Facets>("facets", {});
}

/** Filters live in the URL, so Back, reload and shared links restore them. */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const set = useCallback(
    (changes: Record<string, string | string[] | null>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(changes)) {
            next.delete(key);
            if (Array.isArray(value)) value.forEach((v) => next.append(key, v));
            else if (value) next.set(key, value);
          }
          if (!("page" in changes)) next.delete("page");
          return next;
        },
        // Applied before the next paint, so a checkbox does not flicker.
        { replace: true, flushSync: true },
      );
    },
    [setParams],
  );
  return useMemo(
    () => ({
      get: (key: string) => params.get(key) ?? "",
      all: (key: string) => params.getAll(key),
      page: Math.max(1, Number(params.get("page")) || 1),
      /** The given filters that are in use, as a report takes them. */
      pick: (keys: string[]) => Object.fromEntries(keys.map((k) => [k, params.getAll(k).filter(Boolean)] as const).filter(([, v]) => v.length > 0)),
      set,
      /** What a FilterBar shows about the page's filters, of which `more` can be folded away. */
      bar: (keys: string[], more: string[]) => ({
        used: more.filter((k) => params.get(k)).length,
        active: keys.some((k) => params.get(k)),
        onClear: () => set(Object.fromEntries(keys.map((k) => [k, null]))),
      }),
    }),
    [params, set],
  );
}
export type Filters = ReturnType<typeof useFilters>;

/** Follow-up lines and their suppliers, the ones most orders count on first. */
export const MOST_ORDERS = "-affected_count";
export const byMostOrders = (sort: string) => sort.split(",")[0] === MOST_ORDERS;

export interface RangeValue {
  first: number;
  last: number;
  granularity: Granularity;
}

/** The range that details open with when no screen has chosen one. */
export const DEFAULT_RANGE: RangeValue = { first: 0, last: 5, granularity: "month" };

const month = (raw: string, fallback: number) => {
  const n = raw === "" ? fallback : Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 11 ? n : fallback;
};

export function rangeOf(filters: Filters): RangeValue {
  const first = month(filters.get("first"), 0);
  const last = Math.max(first, month(filters.get("last"), 5));
  const g = filters.get("granularity");
  return { first, last, granularity: g === "half" || g === "week" ? g : "month" };
}

export function useExclusions() {
  const applied = useActiveSnapshot().data?.exclusions?.applied ?? null;
  return useQuery({
    queryKey: ["exclusions", applied],
    queryFn: ({ signal }) => api<ExclusionList>("/exclusions/", { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useCandidates(search: { method: Method; value: string } | null) {
  return useQuery({
    queryKey: ["exclusions", "candidates", search],
    queryFn: ({ signal }) => api<{ results: Candidate[] }>("/exclusions/candidates", { query: { ...search }, signal }).then((r) => r.results),
    enabled: search !== null,
  });
}

function useExclusionChange<V>(send: (v: V) => Promise<unknown>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["exclusions"] }),
        client.invalidateQueries({ queryKey: ["snapshot"] }),
        client.invalidateQueries({ queryKey: ["data"] }),
      ]),
  });
}

export const useAddExclusions = () =>
  useExclusionChange((body: { codes: string[]; method: Method; value: string; reason: string }) => api("/exclusions/", { method: "POST", body }));

export const useRemoveExclusion = () =>
  useExclusionChange(({ id, reason }: { id: number; reason: string }) => api(`/exclusions/${id}/remove`, { method: "POST", body: { reason } }));
