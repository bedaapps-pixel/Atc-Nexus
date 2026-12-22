import type { ColumnDef } from "@tanstack/react-table";
import { Eye } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Pager, TableFooter } from "@/components/ui/data-grid";
import { DataTable } from "@/components/ui/data-table";
import { Toolbar } from "@/components/ui/toolbar";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { PageHeader, Workspace } from "@/layout/Page";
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
  "user.photo_change": "Photo changed",
  "user.photo_remove": "Photo removed",
  "data.upload": "Data uploaded",
  "data.publish": "Data published",
  "data.restore": "Snapshot restored",
  "data.discard": "Preview discarded",
  "exclusion.add": "Materials excluded",
  "exclusion.remove": "Material included again",
  "overlap.approve": "Overlap approved",
  "overlap.remove": "Overlap approval removed",
  "task.create": "Task created",
  "task.assign": "Task handed over",
  "task.complete": "Task completed",
  "report.export": "Report exported",
  "error.resolve": "Error resolved",
  "error.reopen": "Error opened again",
  "system.backup": "Backup made",
};

const RESULT_TONE = { success: "success", failure: "danger", denied: "warning" } as const;

function DateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-[13px] text-muted">
      <span className="max-sm:w-10">{label}</span>
      <Input type="date" aria-label={`${label} date`} className="text-text sm:w-auto" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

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
        meta: { align: "right" },
        header: () => <span className="sr-only">Detail</span>,
        enableSorting: false,
        cell: ({ row }) =>
          Object.keys(row.original.detail ?? {}).length ? (
            <Button variant="ghost" size="sm" className="-my-1" onClick={() => setDetail(row.original)} aria-label="Show detail">
              <Eye /> Detail
            </Button>
          ) : null,
      },
    ],
    [],
  );

  const total = audit.data?.count ?? 0;

  return (
    <>
      <PageHeader description="Sign-ins and changes to accounts, permissions, data and settings. Kept across data restores." />
      <Workspace className="lg:basis-auto">
        <Toolbar className="[&>*]:w-full sm:[&>*]:w-auto">
          <Select aria-label="Action" value={filters.action} onChange={(e) => set("action", e.target.value)}>
            <option value="">All actions</option>
            <option value="auth.">Sign-in and passwords</option>
            <option value="user.">Accounts</option>
            <option value="data.">Data</option>
            <option value="exclusion.">Global exclusions</option>
            <option value="overlap.">MO and PCON overlap</option>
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
          <DateField label="From" value={filters.from} onChange={(from) => set("from", from)} />
          <DateField label="To" value={filters.to} onChange={(to) => set("to", to)} />
        </Toolbar>
        {audit.isPending ? (
          <Spinner />
        ) : audit.isError ? (
          <ErrorState message={(audit.error as Error).message} onRetry={() => audit.refetch()} />
        ) : (
          <>
            <DataTable caption="Activity" data={audit.data.results} columns={columns} empty={<EmptyState title="No matching activity" />} />
            <TableFooter className="sticky bottom-0 bg-surface">
              <Pager page={filters.page} count={total} pageSize={50} noun="events" onPage={(p) => set("page", String(p))} />
            </TableFooter>
          </>
        )}
      </Workspace>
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
