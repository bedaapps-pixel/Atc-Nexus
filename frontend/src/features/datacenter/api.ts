import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Status } from "@/features/planning/api";
import type { Page } from "@/features/admin/api";
import { api, ApiError } from "@/lib/api";
import { useViewedRevision } from "@/lib/revision";

export type BatchStatus = "processing" | "preview" | "failed" | "error" | "stale" | "expired" | "discarded" | "published" | "archived";
export type Stage = "queued" | "validating" | "calculating" | "saving" | "done";
export type Role = "mo" | "stock" | "hm01" | "transfer" | "classification";
export type Severity = "critical" | "warning";

export interface PersonRef {
  id: number;
  username: string;
  full_name: string;
}

export interface BatchFile {
  id: number;
  role: Role;
  filename: string;
  sha256: string;
  size: number;
  row_count: number | null;
}

export interface Summary {
  snapshot_date?: string;
  orders_total?: number;
  orders_active?: number;
  readiness?: Record<string, number>;
  pools?: number;
  pools_unknown_stock?: number;
  pools_unresolved?: number;
  pools_supply_flags?: number;
  demand_lines?: number;
  line_issues?: number;
  receipt_issues?: number;
  unplanned_receipts?: number;
  uncovered_materials?: number;
  actions_6m?: Record<string, number>;
  action_materials_6m?: number;
  rows?: Record<string, number>;
  warnings?: number;
  classification?: "submitted" | "reused" | "none";
}

export type Changes =
  | { first_publication: true }
  | {
      first_publication: false;
      active_snapshot_date: string;
      metrics: Record<string, { active: number | null; proposed: number | null }>;
      readiness: Record<string, { active: number; proposed: number }>;
      orders_status_changed: number;
      orders_added: number;
      orders_removed: number;
    };

export interface IssueCount {
  stage: "validation" | "engine";
  severity: Severity;
  code: string;
  count: number;
}

export interface Batch {
  id: number;
  snapshot_date: string;
  status: BatchStatus;
  status_label: string;
  stage: Stage;
  stage_label: string;
  created_at: string;
  uploaded_by: PersonRef | null;
  rule_version: string;
  base_revision: number | null;
  preview_expires_at: string | null;
  revision: number | null;
  published_at: string | null;
  published_by: PersonRef | null;
  summary: Summary;
  changes: Changes | Record<string, never>;
  durations: Record<string, number>;
  error: string;
  data_purged: boolean;
  files: BatchFile[];
  issue_counts: Record<string, Partial<Record<Severity, number>>>;
  classification_source: number | null;
}

export interface BatchDetail extends Batch {
  issue_summary: IssueCount[];
  can_publish: boolean;
  active_revision: number;
}

export interface Issue {
  id: number;
  stage: "validation" | "engine";
  severity: Severity;
  role: string;
  row: number | null;
  column: string;
  code: string;
  message: string;
  material_code: string;
  material_uom: string;
  order_ref: string;
}

export interface ActiveSnapshot {
  revision: number;
  changed_at: string | null;
  /** Readiness follows Global exclusions; `wanted` runs ahead while the server re-assesses. */
  exclusions?: { applied: number | null; wanted: number };
  /** Approved MO and PCON overlap; `wanted` runs ahead while the server recalculates, then the revision moves. */
  overlaps?: { applied: number | null; wanted: number | null };
  batch: null | {
    id: number;
    publication: number;
    snapshot_date: string;
    published_at: string;
    published_by: string | null;
    rule_version: string;
    files: { role: Role; filename: string; row_count: number | null }[];
    summary: Summary;
  };
}

export interface HistoryBatch extends Batch {
  is_active: boolean;
  restorable: boolean;
}

export interface Activation {
  revision: number;
  kind: "publish" | "restore" | "overlap";
  at: string;
  actor: PersonRef | null;
  batch: number;
  publication: number;
  snapshot_date: string;
}

export interface IssueFilters {
  stage?: string;
  severity?: string;
  role?: string;
  code?: string;
  search?: string;
  page: number;
}

export const ROLE_LABEL: Record<Role, string> = {
  mo: "Manufacturing orders",
  stock: "Stock on hand",
  hm01: "HM01 hold",
  transfer: "Incoming transfers",
  classification: "Classification reference",
};

export const READINESS: { key: Status; label: string; tone: "success" | "info" | "warning" | "danger" | "unknown" | "neutral" }[] = [
  { key: "ready_now", label: "Ready now", tone: "success" },
  { key: "covered_by_incoming", label: "Covered by incoming", tone: "info" },
  { key: "late_material", label: "Late material", tone: "warning" },
  { key: "uncovered_shortage", label: "Uncovered shortage", tone: "danger" },
  { key: "data_issue", label: "Data issue", tone: "unknown" },
  { key: "no_material_lines", label: "No material lines", tone: "neutral" },
];

export const ACTION_LABEL: Record<string, string> = {
  purchase: "Purchase",
  expedite: "Expedite",
  late: "Late delivery",
  qc_review: "QC review",
  verify: "Verify",
  data_issue: "Data issue",
};

export const MAX_FILE_BYTES = 32 * 1024 * 1024;
const LIVE: BatchStatus[] = ["processing"];

export { useViewedRevision };

export function exclusionsPending(active: ActiveSnapshot | undefined): boolean {
  const e = active?.exclusions;
  return !!e && e.applied !== null && e.applied !== e.wanted;
}

export function overlapsPending(active: ActiveSnapshot | undefined): boolean {
  return !!active?.overlaps && active.overlaps.applied !== active.overlaps.wanted;
}

export const ACTIVE_QUERY = {
  queryKey: ["snapshot", "active"],
  queryFn: ({ signal }: { signal: AbortSignal }) => api<ActiveSnapshot>("/snapshots/active", { signal }),
  staleTime: 30_000, // Many parts read it; each one that appears must not ask again.
};

export function useActiveSnapshot(enabled = true) {
  return useQuery({
    ...ACTIVE_QUERY,
    refetchInterval: (q) => (exclusionsPending(q.state.data) || overlapsPending(q.state.data) ? 3_000 : 60_000),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: "always",
    enabled,
  });
}

/** Move this tab to the active revision and drop everything read for the old one. */
export function useAdoptRevision() {
  const client = useQueryClient();
  const setViewing = useViewedRevision((s) => s.setViewing);
  return (revision: number) => {
    setViewing(revision);
    client.invalidateQueries({ queryKey: ["data"] });
    client.invalidateQueries({ queryKey: ["snapshot"] });
  };
}

export function useImports() {
  return useQuery({
    queryKey: ["imports"],
    queryFn: ({ signal }) => api<{ results: Batch[] }>("/imports/", { signal }).then((r) => r.results),
    refetchInterval: (q) => (q.state.data?.some((b) => LIVE.includes(b.status)) ? 2000 : false),
  });
}

export function useImport(id: number | null) {
  return useQuery({
    queryKey: ["imports", id],
    queryFn: ({ signal }) => api<BatchDetail>(`/imports/${id}`, { signal }),
    enabled: id !== null,
    refetchInterval: (q) => (q.state.data && LIVE.includes(q.state.data.status) ? 1500 : false),
  });
}

export function useImportIssues(id: number | null, filters: IssueFilters) {
  return useQuery({
    queryKey: ["imports", id, "issues", filters],
    queryFn: ({ signal }) => api<Page<Issue>>(`/imports/${id}/issues`, { query: { ...filters, page_size: 50 }, signal }),
    enabled: id !== null,
    placeholderData: keepPreviousData,
  });
}

export function useUpload() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ snapshotDate, files }: { snapshotDate: string; files: File[] }) => {
      const form = new FormData();
      form.append("snapshot_date", snapshotDate);
      for (const f of files) form.append("files", f, f.name);
      return api<Batch>("/imports/", { method: "POST", body: form });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["imports"] }),
  });
}

function useActivation(path: (id: number) => string) {
  const client = useQueryClient();
  const adopt = useAdoptRevision();
  return useMutation({
    mutationFn: ({ id, expectedRevision }: { id: number; expectedRevision: number }) =>
      api<Batch>(path(id), { method: "POST", body: { expected_revision: expectedRevision } }),
    onSuccess: async () => {
      const active = await client.fetchQuery({
        queryKey: ["snapshot", "active"],
        queryFn: () => api<ActiveSnapshot>("/snapshots/active"),
        staleTime: 0,
      });
      adopt(active.revision);
    },
    onSettled: () => {
      client.invalidateQueries({ queryKey: ["imports"] });
      client.invalidateQueries({ queryKey: ["history"] });
      client.invalidateQueries({ queryKey: ["snapshot"] });
    },
  });
}

export function usePublish() {
  return useActivation((id) => `/imports/${id}/publish`);
}

export function useRestore() {
  return useActivation((id) => `/snapshots/${id}/restore`);
}

export function useDiscard() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api<Batch>(`/imports/${id}/discard`, { method: "POST" }),
    onSettled: () => client.invalidateQueries({ queryKey: ["imports"] }),
  });
}

export function useHistory() {
  return useQuery({
    queryKey: ["history"],
    queryFn: ({ signal }) => api<{ revision: number; results: HistoryBatch[]; activations: Activation[] }>("/snapshots/", { signal }),
  });
}

export function useQualitySummary(revision: number | null) {
  return useQuery({
    queryKey: ["data", revision, "quality", "summary"],
    queryFn: ({ signal }) => api<{ revision: number; batch: number; summary: IssueCount[] }>("/quality/summary", { query: { revision }, signal }),
    enabled: revision !== null && revision > 0,
    retry: (count, err) => !(err instanceof ApiError && err.status === 409) && count < 2,
  });
}

export function useQualityIssues(revision: number | null, filters: IssueFilters) {
  return useQuery({
    queryKey: ["data", revision, "quality", "issues", filters],
    queryFn: ({ signal }) => api<Page<Issue>>("/quality/", { query: { ...filters, revision, page_size: 50 }, signal }),
    enabled: revision !== null && revision > 0,
    placeholderData: keepPreviousData,
    retry: (count, err) => !(err instanceof ApiError && err.status === 409) && count < 2,
  });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** How many issues of one severity a summary holds. */
export const countIssues = (rows: IssueCount[], severity: Severity) => rows.filter((i) => i.severity === severity).reduce((n, i) => n + i.count, 0);

export function formatCount(n: number | null | undefined): string {
  return n === null || n === undefined ? "—" : n.toLocaleString("en-US");
}
