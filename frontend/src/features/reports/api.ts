import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useActiveSnapshot } from "@/features/datacenter/api";
import type { Granularity } from "@/features/planning/api";
import { api, ApiError, buildUrl } from "@/lib/api";
import { useViewedRevision } from "@/lib/revision";

export type FilterValues = Record<string, string[]>;

export interface ReportConfig {
  columns: string[];
  filters: FilterValues;
  group: string;
  sort: string;
  period: { first: number; last: number; granularity: Granularity };
}

export interface ReportColumn {
  id: string;
  label: string;
  required: boolean;
  /** Repeated for every period of the selection. */
  by_period: boolean;
}

export interface Report {
  id: string;
  title: string;
  description: string;
  section: string;
  noun: string;
  months: boolean;
  by_period: boolean;
  columns: ReportColumn[];
  filters: string[];
  groups: { id: string; label: string }[];
  defaults: ReportConfig;
}

export interface SavedReport {
  id: number;
  report: string;
  name: string;
  config: ReportConfig;
  updated_at: string;
}

export interface ReportFile {
  id: string;
  report: string;
  title: string;
  revision: number;
  status: "queued" | "running" | "done" | "failed";
  filename: string;
  record_count: number | null;
  error: string;
  created_at: string;
}

export type CellValue = string | number | null;

export interface Preview {
  count: number;
  columns: { id: string; label: string; band: string; kind: "text" | "long" | "list" | "qty" | "int" | "date"; unknown: boolean }[];
  groups: { label: string; rows: CellValue[][] }[];
}

const list = <T,>(path: string, signal: AbortSignal) => api<{ results: T[] }>(path, { signal }).then((r) => r.results);

export function useReports() {
  return useQuery({ queryKey: ["reports", "catalog"], queryFn: ({ signal }) => list<Report>("/reports/", signal), staleTime: Infinity });
}

export function useSavedReports() {
  return useQuery({ queryKey: ["reports", "saved"], queryFn: ({ signal }) => list<SavedReport>("/reports/saved", signal) });
}

export function useReportFiles() {
  return useQuery({ queryKey: ["reports", "files"], queryFn: ({ signal }) => list<ReportFile>("/reports/exports", signal) });
}

export function usePreview(report: string, config: ReportConfig) {
  const revision = useViewedRevision((s) => s.viewing);
  const applied = useActiveSnapshot().data?.exclusions?.applied ?? null;
  return useQuery({
    queryKey: ["data", revision, applied, "report-preview", report, config],
    queryFn: ({ signal }) => api<Preview>(`/reports/${report}/preview`, { method: "POST", body: config, query: { revision }, signal }),
    enabled: revision !== null && revision > 0,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

function useSavedChange<V, R>(send: (v: V) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: send, onSuccess: () => client.invalidateQueries({ queryKey: ["reports", "saved"] }) });
}

export const useSaveReport = () =>
  useSavedChange(({ id, ...body }: { id?: number; report: string; name: string; config: ReportConfig }) =>
    id ? api<SavedReport>(`/reports/saved/${id}`, { method: "PATCH", body: { name: body.name, config: body.config } }) : api<SavedReport>("/reports/saved", { method: "POST", body }));

export const useDeleteSaved = () => useSavedChange((id: number) => api(`/reports/saved/${id}`, { method: "DELETE" }));

export const fileUrl = (id: string) => buildUrl(`/reports/exports/${id}/download`);

function download(file: ReportFile) {
  const a = document.createElement("a");
  a.href = fileUrl(file.id);
  a.download = file.filename;
  document.body.append(a);
  a.click();
  a.remove();
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function finished(file: ReportFile): Promise<ReportFile> {
  for (let n = 0; file.status === "queued" || file.status === "running"; n++) {
    await wait(n < 5 ? 600 : 2000);
    try {
      file = await api<ReportFile>(`/reports/exports/${file.id}`);
    } catch (err) {
      if (!(err instanceof ApiError && err.code === "network" && n < 900)) throw err;
    }
  }
  return file;
}

/** Builds the workbook on the server and downloads it when ready, even if the user moves to another screen. */
export function useExport() {
  const client = useQueryClient();
  const revision = useViewedRevision((s) => s.viewing);
  const [busy, setBusy] = useState(false);
  const start = async (report: string, config: Partial<ReportConfig>, title?: string) => {
    setBusy(true);
    const id = toast.loading("Preparing the Excel file. You can keep working.");
    try {
      const file = await finished(await api<ReportFile>(`/reports/${report}/export`, { method: "POST", body: { ...config, title: title ?? "" }, query: { revision } }));
      if (file.status === "failed") throw new Error(file.error);
      download(file);
      const n = file.record_count ?? 0;
      toast.success(`${file.title} is ready: ${n.toLocaleString("en-US")} ${n === 1 ? "row" : "rows"}.`, { id });
    } catch (err) {
      const stale = err instanceof ApiError && err.code === "stale_revision";
      if (stale) void client.invalidateQueries({ queryKey: ["snapshot"] });
      toast.error(stale ? "Newer planning data was published. Refresh, then export again." : (err as Error).message, { id });
    } finally {
      setBusy(false);
      void client.invalidateQueries({ queryKey: ["reports", "files"] });
    }
  };
  return { start, busy, ready: revision !== null && revision > 0 };
}
