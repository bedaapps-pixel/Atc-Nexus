import { Download, FileSpreadsheet, RotateCcw, Save, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { FavoriteButton } from "@/features/favorites/FavoriteButton";
import { useFacets, useFilters } from "@/features/planning/api";
import { PlanError } from "@/features/planning/parts";
import { PageHeader, Workspace } from "@/layout/Page";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { fileUrl, type Report, type ReportConfig, type SavedReport, useDeleteSaved, useExport, usePreview, useReportFiles, useReports, useSavedReports, useSaveReport } from "./api";
import { ColumnPicker } from "./ColumnPicker";
import { PreviewTable } from "./PreviewTable";
import { ReportFilters } from "./ReportFilters";

/** A saved report may name a column or filter that a later version no longer has. */
function usable(report: Report, config: ReportConfig): ReportConfig {
  const known = new Set(report.columns.map((c) => c.id));
  const columns = config.columns.filter((c) => known.has(c));
  return {
    ...config,
    columns: columns.length ? columns : report.defaults.columns,
    filters: Object.fromEntries(Object.entries(config.filters).filter(([k]) => report.filters.includes(k))),
    group: report.groups.some((g) => g.id === config.group) ? config.group : "",
  };
}

export function ReportsPage() {
  const url = useFilters();
  const reports = useReports();
  const saved = useSavedReports();
  if (reports.isPending || saved.isPending) return <Spinner />;
  if (reports.isError || saved.isError) return <ErrorState message={((reports.error ?? saved.error) as Error).message} onRetry={() => { void reports.refetch(); void saved.refetch(); }} />;

  const savedOnly = url.get("view") === "saved";
  const current = saved.data.find((s) => String(s.id) === url.get("saved")) ?? (savedOnly ? saved.data[0] : undefined);
  if (savedOnly && !current) {
    return (
      <EmptyState icon={<Star />} title="No saved reports yet">
        Open <Link to="/reports" className="link">Reports</Link>, choose the columns, filters and period, and select Save. It is listed here, and only you see it.
      </EmptyState>
    );
  }
  const report = reports.data.find((r) => r.id === (current?.report ?? url.get("report"))) ?? reports.data[0]!;
  const sections = [...new Set(reports.data.map((r) => r.section))];
  const item = (key: string | number, label: string, title: string, on: boolean, go: () => void) => (
    <li key={key}>
      <button type="button" aria-current={on || undefined} title={title} onClick={go} className={cn("w-full truncate rounded px-2 py-1 text-left text-[13px] leading-5 -outline-offset-2 hover:bg-surface-2 pointer-coarse:py-2", on && "bg-neutral/12 font-medium")}>{label}</button>
    </li>
  );

  return (
    <Builder
      key={`${report.id} ${current?.id ?? ""} ${current?.updated_at ?? ""}`}
      report={report}
      saved={current}
      onSaved={(id) => url.set({ saved: id ? String(id) : null, report: report.id })}
      menu={
        <nav aria-label="Reports" className="space-y-4">
          <div>
            <h2 className="px-2 text-xs font-medium text-muted">My saved reports</h2>
            {saved.data.length === 0 && <p className="mt-1 px-2 text-[13px] text-muted">Adjust a report and select Save to keep it here.</p>}
            <ul className="mt-1">{saved.data.map((s) => item(s.id, s.name, reports.data.find((r) => r.id === s.report)?.title ?? s.name, s.id === current?.id, () => url.set({ saved: String(s.id), report: null })))}</ul>
          </div>
          {!savedOnly && sections.map((section) => (
            <div key={section}>
              <h2 className="px-2 text-xs font-medium text-muted">{section}</h2>
              <ul className="mt-1">{reports.data.filter((r) => r.section === section).map((r) => item(r.id, r.title, r.description, !current && r.id === report.id, () => url.set({ report: r.id, saved: null })))}</ul>
            </div>
          ))}
          <RecentFiles />
        </nav>
      }
    />
  );
}

function RecentFiles() {
  const files = useReportFiles().data?.filter((f) => f.status === "done").slice(0, 5) ?? [];
  if (files.length === 0) return null;
  return (
    <div>
      <h2 className="px-2 text-xs font-medium text-muted">Files from the last 24 hours</h2>
      <ul className="mt-1">
        {files.map((f) => (
          <li key={f.id}>
            <a href={fileUrl(f.id)} download={f.filename} title={f.filename} className="flex items-center gap-2 rounded px-2 py-1 text-[13px] hover:bg-surface-2">
              <Download className="size-4 shrink-0 text-muted" aria-hidden />
              <span className="min-w-0"><span className="block truncate">{f.title}</span><span className="num block text-xs text-muted">{formatDateTime(f.created_at)}</span></span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Builder({ report, saved, menu, onSaved }: { report: Report; saved?: SavedReport; menu: React.ReactNode; onSaved: (id: number | null) => void }) {
  const [start] = useState(() => usable(report, saved?.config ?? report.defaults));
  const [config, setConfig] = useState(start);
  const [dialog, setDialog] = useState<"save" | "delete" | null>(null);
  const facets = useFacets();
  const preview = usePreview(report.id, config);
  const excel = useExport();
  const remove = useDeleteSaved();
  const change = (next: Partial<ReportConfig>) => setConfig((c) => ({ ...c, ...next }));
  const title = saved?.name ?? report.title;

  return (
    <>
      <PageHeader
        description="Choose a report, adjust it, and download every matching record."
        actions={
          <Button variant="excel" loading={excel.busy} disabled={!excel.ready} onClick={() => void excel.start(report.id, config, title)}>
            {!excel.busy && <FileSpreadsheet />} Excel
          </Button>
        }
      />
      <Workspace className="lg:flex-row">
        <div className="shrink-0 border-b border-border px-2 py-3 max-lg:max-h-56 max-lg:overflow-y-auto md:px-4 lg:w-60 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:pr-2">{menu}</div>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-wrap items-start justify-between gap-3 px-4 pt-3 md:px-6">
            <div className="min-w-0">
              <h2 className="flex h-6 items-center gap-1 text-[15px] font-semibold">{title}<FavoriteButton key={title} item={saved ? { kind: "saved_report", key: String(saved.id) } : { kind: "report", key: report.id }} label={title} /></h2>
              <p className="text-[13px] text-muted">{saved ? `Saved from ${report.title}. ` : ""}{report.description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select aria-label="Group rows by" className="w-auto" value={config.group} onChange={(e) => change({ group: e.target.value })}>
                <option value="">No grouping</option>
                {report.groups.map((g) => <option key={g.id} value={g.id}>Group by {g.label.toLowerCase()}</option>)}
              </Select>
              <ColumnPicker columns={report.columns} chosen={config.columns} onChange={(columns) => change({ columns })} />
              {config !== start && <Button variant="ghost" onClick={() => setConfig(start)}><RotateCcw /> Reset</Button>}
              <Button variant="secondary" onClick={() => setDialog("save")}><Save /> Save</Button>
              {saved && <Button variant="ghost" size="icon" aria-label={`Delete ${saved.name}`} onClick={() => setDialog("delete")}><Trash2 /></Button>}
            </div>
          </div>
          <ReportFilters report={report} config={config} facets={facets.data} onChange={change} />
          {preview.isPending ? <Spinner label="Preparing the preview" /> : preview.isError ? <PlanError error={preview.error} onRetry={() => preview.refetch()} /> : <PreviewTable preview={preview.data} noun={report.noun} busy={preview.isPlaceholderData} />}
        </div>
      </Workspace>
      {dialog === "save" && <SaveDialog report={report} saved={saved} config={config} onClose={() => setDialog(null)} onSaved={onSaved} />}
      {dialog === "delete" && saved && (
        <Dialog open onOpenChange={() => setDialog(null)}>
          <DialogContent title={`Delete "${saved.name}"?`} description="Only your saved settings are deleted. The report itself stays available.">
            <DialogFooter>
              <Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button>
              <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate(saved.id, { onSuccess: () => { toast.success(`"${saved.name}" was deleted.`); onSaved(null); }, onError: (e) => toast.error(e.message) })}>Delete</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function SaveDialog({ report, saved, config, onClose, onSaved }: { report: Report; saved?: SavedReport; config: ReportConfig; onClose: () => void; onSaved: (id: number) => void }) {
  const [name, setName] = useState(saved?.name ?? "");
  const save = useSaveReport();
  const same = saved !== undefined && name.trim() === saved.name;
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent title="Save report" description="Keeps your columns, filters, grouping and period. Only you can see it.">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate({ id: same ? saved.id : undefined, report: report.id, name: name.trim(), config }, {
              onSuccess: (s) => { toast.success(`"${s.name}" is saved.`); onClose(); onSaved(s.id); },
            });
          }}
        >
          <Field label="Name" htmlFor="report-name" error={save.error?.message} hint={saved ? (same ? "Updates this saved report." : "Saves a separate report.") : undefined}>
            <Input id="report-name" maxLength={80} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={save.isPending} disabled={!name.trim()}>{same ? "Save changes" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
