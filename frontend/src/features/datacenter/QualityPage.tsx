import { useSearchParams } from "react-router";
import { Card, Spinner } from "@/components/ui/states";
import { formatDate } from "@/lib/format";
import { Figures } from "@/components/ui/figures";
import { countIssues, useActiveSnapshot, useQualityIssues, useQualitySummary, useViewedRevision } from "./api";
import { IssueChips, IssuesTable, useIssueParams } from "./IssuesTable";
import { NoData } from "./NoData";

export function QualityPage() {
  const viewing = useViewedRevision((s) => s.viewing);
  const active = useActiveSnapshot();
  const [params, setParams] = useSearchParams();
  const { filters, onChange } = useIssueParams(params, setParams);
  const summary = useQualitySummary(viewing);
  const issues = useQualityIssues(viewing, filters);

  if (active.isPending || viewing === null) return <Card><Spinner /></Card>;
  if (viewing === 0 || !active.data?.batch) return <NoData title="No published data" />;
  const counts = summary.data?.summary ?? [];
  const severity = (key: string) => ({ on: filters.severity === key, onToggle: () => onChange("severity", filters.severity === key ? "" : key) });

  return (
    <div className="space-y-4">
      <p className="text-[13px] text-muted">
        Checks for the active snapshot of <span className="font-medium text-text">{formatDate(active.data.batch.snapshot_date)}</span>. Fix the source data in Odoo,
        then upload again; issues are never edited here.
      </p>
      <Figures
        items={[
          { label: "Critical", value: countIssues(counts, "critical"), tone: "text-danger", ...severity("critical") },
          { label: "Warnings", value: countIssues(counts, "warning"), tone: "text-warning", ...severity("warning") },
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
