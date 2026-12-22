import type { ColumnDef } from "@tanstack/react-table";
import { ChevronLeft, ChevronRight, Eye } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { Card, EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { PageHeader } from "@/layout/AppShell";
import { formatDateTime } from "@/lib/format";
import { type AuditEvent, useAudit } from "./api";

export const ACTION_LABEL: Record<string, string> = {
  "auth.sign_in": "Sign in",
  "auth.sign_out": "Sign out",
  "auth.password_change": "Password change",
  "user.create": "Account created",
  "user.update": "Account changed",
  "user.deactivate": "Account deactivated",
  "user.reactivate": "Account reactivated",
  "user.reset_password": "Password reset",
  "data.upload": "Data uploaded",
  "data.publish": "Data published",
  "data.restore": "Snapshot restored",
  "data.discard": "Preview discarded",
  "exclusion.add": "Materials excluded",
  "exclusion.remove": "Material included again",
  "task.create": "Task created",
  "task.assign": "Task handed over",
  "task.complete": "Task completed",
  "report.export": "Report exported",
  "system.backup": "Backup made",
};

const RESULT_TONE = { success: "success", failure: "danger", denied: "warning" } as const;

export function ActivityPage() {
  const [params, setParams] = useSearchParams();
  const filters = {
    action: params.get("action") ?? "",
    actor: params.get("actor") ?? "",
    result: params.get("result") ?? "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    page: Number(params.get("page") ?? "1") || 1,
  };
  const audit = useAudit(filters);
  const [detail, setDetail] = useState<AuditEvent | null>(null);

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  };

  const columns = useMemo<ColumnDef<AuditEvent, unknown>[]>(
    () => [
      { accessorKey: "at", header: "Time", cell: ({ getValue }) => <span className="num whitespace-nowrap">{formatDateTime(getValue() as string)}</span> },
      {
        accessorKey: "actor_name",
        header: "User",
        cell: ({ row }) => row.original.actor_full_name || row.original.actor_name || <span className="text-muted">—</span>,
      },
      { accessorKey: "action", header: "Action", cell: ({ getValue }) => ACTION_LABEL[getValue() as string] ?? (getValue() as string) },
      {
        accessorKey: "result",
        header: "Result",
        cell: ({ getValue }) => {
          const v = getValue() as AuditEvent["result"];
          return <Badge tone={RESULT_TONE[v]} className="capitalize">{v}</Badge>;
        },
      },
      { accessorKey: "target_label", header: "Target", cell: ({ getValue }) => (getValue() as string) || <span className="text-muted">—</span> },
      { accessorKey: "ip_address", header: "Address", cell: ({ getValue }) => <span className="num text-muted">{(getValue() as string) || "—"}</span> },
      {
        id: "detail",
        header: () => <span className="sr-only">Detail</span>,
        enableSorting: false,
        cell: ({ row }) =>
          Object.keys(row.original.detail ?? {}).length ? (
            <Button variant="ghost" size="sm" onClick={() => setDetail(row.original)} aria-label="Show detail">
              <Eye /> Detail
            </Button>
          ) : null,
      },
    ],
    [],
  );

  const total = audit.data?.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / 50));

  return (
    <>
      <PageHeader title="Activity Log" description="Sign-ins and changes to accounts, permissions, data and settings. Kept across data restores." />
      <Card>
        <div className="grid gap-3 border-b border-border p-3 sm:grid-cols-2 lg:grid-cols-5">
          <Select aria-label="Action" value={filters.action} onChange={(e) => set("action", e.target.value)}>
            <option value="">All actions</option>
            <option value="auth.">Sign-in and passwords</option>
            <option value="user.">Accounts</option>
            <option value="data.">Data</option>
            <option value="exclusion.">Global exclusions</option>
            <option value="task.">Tasks</option>
            {Object.entries(ACTION_LABEL).map(([k, v]) => (
              <option key={k} value={k}>— {v}</option>
            ))}
          </Select>
          <Input aria-label="Username" placeholder="Username" defaultValue={filters.actor} onBlur={(e) => set("actor", e.target.value.trim())} onKeyDown={(e) => e.key === "Enter" && set("actor", e.currentTarget.value.trim())} />
          <Select aria-label="Result" value={filters.result} onChange={(e) => set("result", e.target.value)}>
            <option value="">All results</option>
            <option value="success">Success</option>
            <option value="failure">Failure</option>
            <option value="denied">Denied</option>
          </Select>
          <Input type="date" aria-label="From date" value={filters.from} onChange={(e) => set("from", e.target.value)} />
          <Input type="date" aria-label="To date" value={filters.to} onChange={(e) => set("to", e.target.value)} />
        </div>
        {audit.isPending ? (
          <Spinner />
        ) : audit.isError ? (
          <ErrorState message={(audit.error as Error).message} onRetry={() => audit.refetch()} />
        ) : (
          <>
            <DataTable caption="Activity" data={audit.data.results} columns={columns} empty={<EmptyState title="No matching activity" />} />
            <div className="flex items-center justify-between border-t border-border px-3 py-2 text-xs text-muted">
              <span className="num">{total.toLocaleString("en-US")} events</span>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" disabled={filters.page <= 1} onClick={() => set("page", String(filters.page - 1))} aria-label="Previous page">
                  <ChevronLeft />
                </Button>
                <span className="num">Page {filters.page} of {pages}</span>
                <Button variant="ghost" size="sm" disabled={filters.page >= pages} onClick={() => set("page", String(filters.page + 1))} aria-label="Next page">
                  <ChevronRight />
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
      <Dialog open={!!detail} onOpenChange={(v) => !v && setDetail(null)}>
        {detail && (
          <DialogContent title={ACTION_LABEL[detail.action] ?? detail.action} description={formatDateTime(detail.at)}>
            <pre className="max-h-96 overflow-auto rounded-md bg-surface-2 p-3 text-xs">{JSON.stringify(detail.detail, null, 2)}</pre>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
