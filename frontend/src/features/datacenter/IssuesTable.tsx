import type { UseQueryResult } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Pager } from "@/components/ui/data-grid";
import { DataTable } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { cn } from "@/lib/utils";
import type { Page } from "@/features/admin/api";
import { type Issue, type IssueCount, type IssueFilters, ROLE_LABEL, type Role } from "./api";

export const SEVERITY_TONE = { critical: "danger", warning: "warning" } as const;

export function issueCodeLabel(code: string): string {
  return code.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** The checks that found something, each with its count. Choosing one filters the list below. */
export function IssueChips({ counts, code, onChange, className }: { counts: IssueCount[]; code?: string; onChange: Props["onChange"]; className?: string }) {
  const checks = new Map<string, { count: number; critical: boolean }>();
  for (const c of counts) {
    const seen = checks.get(c.code);
    checks.set(c.code, { count: (seen?.count ?? 0) + c.count, critical: !!seen?.critical || c.severity === "critical" });
  }
  if (checks.size === 0) return null;
  return (
    <ul className={cn("flex flex-wrap gap-2", className)} aria-label="Issues by check">
      {[...checks].sort(([, a], [, b]) => b.count - a.count).map(([key, c]) => (
        <li key={key}>
          <button
            type="button"
            onClick={() => onChange("code", code === key ? "" : key)}
            aria-pressed={code === key}
            className={cn("rounded-md border bg-surface px-2 py-1 text-xs hover:bg-surface-2", code === key ? "border-action font-medium" : c.critical ? "border-danger/40" : "border-border")}
          >
            {issueCodeLabel(key)} <span className="num text-muted">{c.count.toLocaleString("en-US")}</span>
          </button>
        </li>
      ))}
    </ul>
  );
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
              {r.row ? <span className="num text-muted">, row {r.row}</span> : null}
              {r.column ? <span className="text-muted">, {r.column}</span> : null}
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

  return (
    <>
      <div className="flex flex-wrap gap-2 border-b border-border px-4 py-2 md:px-6 [&>*]:w-auto [&>input]:w-60">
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
          <div className="flex min-h-10 items-center border-t border-border px-4 md:px-6">
            <Pager page={filters.page} count={total} pageSize={50} noun="issues" onPage={(p) => onChange("page", String(p))} />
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
