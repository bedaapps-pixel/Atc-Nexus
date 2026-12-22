import { ShieldCheck } from "lucide-react";
import { useSearchParams } from "react-router";
import { Card, EmptyState, Spinner } from "@/components/ui/states";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useActiveSnapshot, useQualityIssues, useQualitySummary, useViewedRevision } from "./api";
import { IssuesTable, issueCodeLabel, useIssueParams } from "./IssuesTable";

export function QualityPage() {
  const viewing = useViewedRevision((s) => s.viewing);
  const active = useActiveSnapshot();
  const [params, setParams] = useSearchParams();
  const { filters, onChange } = useIssueParams(params, setParams);
  const summary = useQualitySummary(viewing);
  const issues = useQualityIssues(viewing, filters);

  if (active.isPending || viewing === null) return <Card><Spinner /></Card>;
  if (viewing === 0 || !active.data?.batch) {
    return (
      <Card>
        <EmptyState icon={<ShieldCheck />} title="No published data">Data quality checks appear here once a snapshot is published.</EmptyState>
      </Card>
    );
  }
  const counts = summary.data?.summary ?? [];
  const total = (sev: string) => counts.filter((c) => c.severity === sev).reduce((n, c) => n + c.count, 0);
  const byCode = Object.values(
    counts.reduce<Record<string, { code: string; count: number; critical: boolean }>>((acc, c) => {
      const row = (acc[c.code] ??= { code: c.code, count: 0, critical: false });
      row.count += c.count;
      row.critical ||= c.severity === "critical";
      return acc;
    }, {}),
  ).sort((a, b) => b.count - a.count);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Checks for the active snapshot of <span className="font-medium text-text">{formatDate(active.data.batch.snapshot_date)}</span>. Fix the source data in Odoo,
        then upload again; issues are never edited here.
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card className="p-3">
          <p className="text-xs text-muted">Critical</p>
          <p className={cn("num mt-1 text-lg font-semibold", total("critical") && "text-danger")}>{total("critical").toLocaleString("en-US")}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted">Warnings</p>
          <p className={cn("num mt-1 text-lg font-semibold", total("warning") && "text-warning")}>{total("warning").toLocaleString("en-US")}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted">Line data issues</p>
          <p className="num mt-1 text-lg font-semibold">{(active.data.batch.summary.line_issues ?? 0).toLocaleString("en-US")}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted">Receipt issues</p>
          <p className="num mt-1 text-lg font-semibold">{(active.data.batch.summary.receipt_issues ?? 0).toLocaleString("en-US")}</p>
        </Card>
      </div>
      {byCode.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Issues by check">
          {byCode.map((c) => (
            <li key={c.code}>
              <button
                type="button"
                onClick={() => onChange("code", filters.code === c.code ? "" : c.code)}
                aria-pressed={filters.code === c.code}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs hover:bg-surface-2",
                  filters.code === c.code ? "border-primary text-primary" : c.critical ? "border-danger/40" : "border-border",
                )}
              >
                {issueCodeLabel(c.code)} <span className="num text-muted">{c.count.toLocaleString("en-US")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Card>
        <IssuesTable query={issues} filters={filters} onChange={onChange} codes={counts} caption="Data quality issues" />
      </Card>
    </div>
  );
}
