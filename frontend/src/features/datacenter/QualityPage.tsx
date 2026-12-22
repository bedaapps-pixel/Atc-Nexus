import { ShieldCheck } from "lucide-react";
import { useSearchParams } from "react-router";
import { Card, EmptyState, Spinner } from "@/components/ui/states";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Figures } from "@/components/ui/figures";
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
      <p className="text-[13px] text-muted">
        Checks for the active snapshot of <span className="font-medium text-text">{formatDate(active.data.batch.snapshot_date)}</span>. Fix the source data in Odoo,
        then upload again; issues are never edited here.
      </p>
      <Figures
        items={[
          { label: "Critical", value: total("critical"), tone: "text-danger" },
          { label: "Warnings", value: total("warning"), tone: "text-warning" },
          { label: "Line data issues", value: active.data.batch.summary.line_issues ?? 0 },
          { label: "Receipt issues", value: active.data.batch.summary.receipt_issues ?? 0 },
        ]}
      />
      {byCode.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Issues by check">
          {byCode.map((c) => (
            <li key={c.code}>
              <button
                type="button"
                onClick={() => onChange("code", filters.code === c.code ? "" : c.code)}
                aria-pressed={filters.code === c.code}
                className={cn(
                  "rounded-md border bg-surface px-2 py-1 text-xs hover:bg-surface-2",
                  filters.code === c.code ? "border-action font-medium" : c.critical ? "border-danger/40" : "border-border",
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
