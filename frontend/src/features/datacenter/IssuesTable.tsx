import type { UseQueryResult } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import type { Page } from "@/features/admin/api";
import { type Issue, type IssueCount, type IssueFilters, ROLE_LABEL, type Role } from "./api";

export const SEVERITY_TONE = { critical: "danger", warning: "warning" } as const;

export function issueCodeLabel(code: string): string {
  return code.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

interface Props {
  query: UseQueryResult<Page<Issue>>;
  filters: IssueFilters;
  onChange: (key: keyof IssueFilters, value: string) => void;
  codes: IssueCount[];
  caption: string;
}

/** Server-paged issue list with filters kept in the URL by the caller. */
export function IssuesTable({ query, filters, onChange, codes, caption }: Props) {
  const columns = useMemo<ColumnDef<Issue, unknown>[]>(
    () => [
      {
        accessorKey: "severity",
        header: "Severity",
        cell: ({ getValue }) => {
          const v = getValue() as Issue["severity"];
          return <Badge tone={SEVERITY_TONE[v]} className="capitalize">{v}</Badge>;
        },
      },
      { accessorKey: "code", header: "Check", cell: ({ getValue }) => <span className="whitespace-nowrap">{issueCodeLabel(getValue() as string)}</span> },
      { accessorKey: "message", header: "Message", cell: ({ getValue }) => <span className="block min-w-64">{getValue() as string}</span> },
      {
        id: "source",
        header: "Source",
        cell: ({ row }) => {
          const r = row.original;
          if (!r.role) return <span className="text-muted">—</span>;
          return (
            <span className="whitespace-nowrap">
              {ROLE_LABEL[r.role as Role] ?? r.role}
              {r.row ? <span className="num text-muted"> · row {r.row}</span> : null}
              {r.column ? <span className="text-muted"> · {r.column}</span> : null}
            </span>
          );
        },
      },
      {
        id: "material",
        header: "Material",
        cell: ({ row }) =>
          row.original.material_code ? (
            <span className="num whitespace-nowrap">
              {row.original.material_code}
              {row.original.material_uom ? <span className="text-muted"> ({row.original.material_uom})</span> : null}
            </span>
          ) : (
            <span className="text-muted">—</span>
          ),
      },
      { accessorKey: "order_ref", header: "Order", cell: ({ getValue }) => <span className="num whitespace-nowrap">{(getValue() as string) || "—"}</span> },
    ],
    [],
  );
  const uniqueCodes = [...new Set(codes.map((c) => c.code))].sort();
  const total = query.data?.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / 50));

  return (
    <>
      <div className="flex flex-wrap gap-3 border-b border-border p-3 [&>*]:min-w-44 [&>*]:flex-1">
        <Select aria-label="Severity" value={filters.severity ?? ""} onChange={(e) => onChange("severity", e.target.value)}>
          <option value="">All severities</option>
          <option value="critical">Critical</option>
          <option value="warning">Warning</option>
        </Select>
        <Select aria-label="Stage" value={filters.stage ?? ""} onChange={(e) => onChange("stage", e.target.value)}>
          <option value="">Validation and calculation</option>
          <option value="validation">Validation</option>
          <option value="engine">Calculation</option>
        </Select>
        <Select aria-label="Workbook" value={filters.role ?? ""} onChange={(e) => onChange("role", e.target.value)}>
          <option value="">All workbooks</option>
          {Object.entries(ROLE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </Select>
        <Select aria-label="Check" value={filters.code ?? ""} onChange={(e) => onChange("code", e.target.value)}>
          <option value="">All checks</option>
          {uniqueCodes.map((c) => (
            <option key={c} value={c}>{issueCodeLabel(c)}</option>
          ))}
        </Select>
        <Input
          aria-label="Search issues"
          placeholder="Material, order or text"
          defaultValue={filters.search ?? ""}
          onBlur={(e) => onChange("search", e.target.value.trim())}
          onKeyDown={(e) => e.key === "Enter" && onChange("search", e.currentTarget.value.trim())}
        />
      </div>
      {query.isPending ? (
        <Spinner />
      ) : query.isError ? (
        <ErrorState message={(query.error as Error).message} onRetry={() => query.refetch()} />
      ) : (
        <>
          <DataTable caption={caption} data={query.data.results} columns={columns} empty={<EmptyState title="No matching issues" />} />
          <div className="flex items-center justify-between border-t border-border px-3 py-2 text-xs text-muted">
            <span className="num">{total.toLocaleString("en-US")} issues</span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" disabled={filters.page <= 1} onClick={() => onChange("page", String(filters.page - 1))} aria-label="Previous page">
                <ChevronLeft />
              </Button>
              <span className="num">Page {filters.page} of {pages}</span>
              <Button variant="ghost" size="sm" disabled={filters.page >= pages} onClick={() => onChange("page", String(filters.page + 1))} aria-label="Next page">
                <ChevronRight />
              </Button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

export function useIssueParams(params: URLSearchParams, setParams: (p: URLSearchParams, o?: { replace?: boolean }) => void) {
  const filters: IssueFilters = {
    severity: params.get("severity") ?? "",
    stage: params.get("stage") ?? "",
    role: params.get("role") ?? "",
    code: params.get("code") ?? "",
    search: params.get("search") ?? "",
    page: Number(params.get("page") ?? "1") || 1,
  };
  const onChange = (key: keyof IssueFilters, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  };
  return { filters, onChange };
}
