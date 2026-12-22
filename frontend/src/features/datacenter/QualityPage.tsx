import { ShieldCheck } from "lucide-react";
import { useSearchParams } from "react-router";
import { Card, EmptyState, Spinner } from "@/components/ui/states";
import { formatDate } from "@/lib/format";
import { Figures } from "@/components/ui/figures";
import { useActiveSnapshot, useQualityIssues, useQualitySummary, useViewedRevision } from "./api";
import { IssueChips, IssuesTable, useIssueParams } from "./IssuesTable";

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
      <IssueChips counts={counts} code={filters.code} onChange={onChange} />
      <Card>
        <IssuesTable query={issues} filters={filters} onChange={onChange} codes={counts} caption="Data quality issues" />
      </Card>
    </div>
  );
}
