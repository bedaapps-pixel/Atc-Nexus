import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataGrid, type GridColumn, Pager } from "@/components/ui/data-grid";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { Toolbar } from "@/components/ui/toolbar";
import type { Page } from "@/features/admin/api";
import { useFilters } from "@/features/planning/api";
import { CopyButton, LinkButton, Segments } from "@/features/planning/parts";
import { PageHeader, Workspace } from "@/layout/Page";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { DetailRow } from "./DetailRow";

interface ErrorRow {
  id: number;
  source: "server" | "worker" | "browser";
  source_label: string;
  kind: string;
  message: string;
  location: string;
  count: number;
  first_seen: string;
  last_seen: string;
  status: "open" | "resolved";
  resolved_by: string | null;
  resolved_at: string | null;
}

interface ErrorDetail extends ErrorRow {
  trace: string;
  version: string;
  context: Partial<Record<"method" | "path" | "user" | "job" | "log" | "browser", string>>;
}

const SIZE = 50;
const CONTEXT = { user: "User", method: "Request", path: "Address", job: "Job", log: "Log", browser: "Browser" } as const;

export function ErrorsPage() {
  const filters = useFilters();
  const status = filters.get("status") === "resolved" ? "resolved" : "open";
  const [shown, setShown] = useState<number | null>(null);
  const list = useQuery({
    queryKey: ["errors", "list", status, filters.page],
    queryFn: ({ signal }) => api<Page<ErrorRow> & { open: number }>("/errors/", { query: { status, page: filters.page, page_size: SIZE }, signal }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  // The last error of the last page was resolved: that page is gone.
  const { set, page } = filters;
  const gone = page > 1 && list.error instanceof ApiError && list.error.status === 404;
  useEffect(() => {
    if (gone) set({ page: null });
  }, [gone, set]);

  const columns = useMemo<GridColumn<ErrorRow>[]>(() => [
    { id: "kind", header: "Error", width: 200, pinned: true, copy: (r) => r.kind, cell: (r) => <LinkButton title={r.kind} onClick={() => setShown(r.id)}>{r.kind}</LinkButton> },
    { id: "message", header: "Message", width: 420, copy: (r) => r.message, cell: (r) => <span title={r.message}>{r.message || "—"}</span> },
    { id: "source", header: "Where", width: 140, cell: (r) => r.source_label },
    { id: "location", header: "Place", width: 260, copy: (r) => r.location, cell: (r) => <span title={r.location}>{r.location || "—"}</span> },
    { id: "count", header: "Times", width: 80, align: "right", cell: (r) => r.count.toLocaleString("en-US") },
    { id: "last", header: "Last seen", width: 150, cell: (r) => <span className="num">{formatDateTime(r.last_seen)}</span> },
    { id: "first", header: "First seen", width: 150, cell: (r) => <span className="num">{formatDateTime(r.first_seen)}</span> },
  ], []);

  return (
    <>
      <PageHeader title="Errors" description="Unexpected failures of the server, the background work and the browsers. Kept on this server only." />
      <Workspace>
        <Toolbar>
          <Segments
            label="Which errors"
            value={status}
            onChange={(v) => filters.set({ status: v === "open" ? null : v })}
            options={[{ value: "open", label: `Open errors${list.data ? ` (${list.data.open})` : ""}` }, { value: "resolved", label: "Resolved errors" }]}
          />
        </Toolbar>
        {list.isPending || gone ? <Spinner /> : list.isError ? <ErrorState message={list.error.message} onRetry={() => list.refetch()} /> : (
          <DataGrid
            caption="Errors"
            storageKey="errors"
            columns={columns}
            rows={list.data.results}
            rowKey={(r) => String(r.id)}
            rowLabel={(r) => r.kind}
            busy={list.isPlaceholderData}
            note="A resolved error opens again when it comes back."
            footer={<Pager page={filters.page} count={list.data.count} pageSize={SIZE} noun="errors" onPage={(p) => filters.set({ page: String(p) })} />}
            empty={<EmptyState title={status === "open" ? "No open errors" : "No resolved errors"} />}
          />
        )}
      </Workspace>
      <Dialog open={shown !== null} onOpenChange={(open) => !open && setShown(null)}>
        {shown !== null && <Details id={shown} onDone={() => setShown(null)} />}
      </Dialog>
    </>
  );
}

function Details({ id, onDone }: { id: number; onDone: () => void }) {
  const client = useQueryClient();
  const detail = useQuery({ queryKey: ["errors", id], queryFn: ({ signal }) => api<ErrorDetail>(`/errors/${id}`, { signal }) });
  const change = useMutation({
    mutationFn: (status: ErrorRow["status"]) => api<ErrorDetail>(`/errors/${id}`, { method: "PATCH", body: { status } }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["errors"] });
      void client.invalidateQueries({ queryKey: ["system"] });
      onDone();
    },
  });
  const e = detail.data;
  return (
    <DialogContent title={e?.kind ?? "Error"} description={e ? `${e.source_label}${e.location ? `, ${e.location}` : ""}` : undefined} className="max-w-3xl">
      {detail.isPending ? <Spinner /> : !e ? <ErrorState message={(detail.error as Error).message} onRetry={() => detail.refetch()} /> : (
        <>
          <p className="mb-4 whitespace-pre-wrap break-words text-sm">{e.message}</p>
          <dl className="space-y-1.5 text-sm">
            <DetailRow label="Status">
              <Badge tone={e.status === "open" ? "danger" : "success"}>{e.status === "open" ? "Open" : "Resolved"}</Badge>
              {e.resolved_by && <span className="text-muted"> {e.resolved_by}, {formatDateTime(e.resolved_at)}</span>}
            </DetailRow>
            <DetailRow label="Times">{e.count.toLocaleString("en-US")}, from {formatDateTime(e.first_seen)} to {formatDateTime(e.last_seen)}</DetailRow>
            {(Object.keys(CONTEXT) as (keyof typeof CONTEXT)[]).filter((k) => e.context[k]).map((k) => <DetailRow key={k} label={CONTEXT[k]}>{e.context[k]}</DetailRow>)}
            <DetailRow label="Version">{e.version}</DetailRow>
          </dl>
          {e.trace && (
            <>
              <div className="mt-4 flex items-center justify-between">
                <h3 className="text-sm font-medium">Technical trace</h3>
                <CopyButton value={`${e.kind}: ${e.message}\n${e.source_label}, version ${e.version}, ${e.last_seen}\n\n${e.trace}`} label="Copy trace" />
              </div>
              <pre tabIndex={0} aria-label="Technical trace" className="mt-1 max-h-72 overflow-auto rounded-md border border-border bg-surface-2 p-3 text-xs">{e.trace}</pre>
            </>
          )}
          {change.isError && <p role="alert" className="mt-3 text-sm text-danger">{change.error.message}</p>}
          <DialogFooter>
            <Button variant="secondary" onClick={onDone}>Close</Button>
            <Button loading={change.isPending} onClick={() => change.mutate(e.status === "open" ? "resolved" : "open")}>{e.status === "open" ? "Mark as resolved" : "Open again"}</Button>
          </DialogFooter>
        </>
      )}
    </DialogContent>
  );
}
