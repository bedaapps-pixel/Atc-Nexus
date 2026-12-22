import { AlertTriangle, CheckCircle2, CircleDashed, FileSpreadsheet, Loader2, Trash2, Upload, X, XCircle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Card, EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { ApiError } from "@/lib/api";
import { formatDate, formatDateTime, PLANT_TIME_ZONE } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  ACTION_LABEL,
  type Batch,
  type BatchDetail,
  type BatchStatus,
  formatBytes,
  formatCount,
  MAX_FILE_BYTES,
  READINESS,
  ROLE_LABEL,
  useDiscard,
  useImport,
  useImportIssues,
  useImports,
  usePublish,
  useUpload,
} from "./api";
import { IssuesTable, issueCodeLabel, SEVERITY_TONE, useIssueParams } from "./IssuesTable";

export const STATUS_TONE: Record<BatchStatus, "neutral" | "primary" | "success" | "warning" | "danger" | "issue"> = {
  processing: "primary",
  preview: "primary",
  failed: "danger",
  error: "danger",
  stale: "warning",
  expired: "neutral",
  discarded: "neutral",
  published: "success",
  archived: "neutral",
};

export function plantToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: PLANT_TIME_ZONE }).format(new Date());
}

export function ImportPage() {
  const [params, setParams] = useSearchParams();
  const selected = params.get("batch") ? Number(params.get("batch")) : null;
  const imports = useImports();

  const select = (id: number | null) => {
    const next = new URLSearchParams();
    if (id !== null) next.set("batch", String(id));
    setParams(next);
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[380px_minmax(0,1fr)]">
      <div className="space-y-4">
        <UploadCard onUploaded={(b) => select(b.id)} />
        <Card>
          <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">Recent uploads</h2>
          {imports.isPending ? (
            <Spinner />
          ) : imports.isError ? (
            <ErrorState message={(imports.error as Error).message} onRetry={() => imports.refetch()} />
          ) : imports.data.length === 0 ? (
            <EmptyState title="No open uploads">Published batches are listed under Snapshot History.</EmptyState>
          ) : (
            <ul className="divide-y divide-border">
              {imports.data.map((b) => (
                <li key={b.id}>
                  <button
                    type="button"
                    onClick={() => select(b.id)}
                    aria-current={selected === b.id || undefined}
                    className={cn("flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-surface-2", selected === b.id && "bg-surface-2")}
                  >
                    <FileSpreadsheet className="size-4 shrink-0 text-muted" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">Snapshot {formatDate(b.snapshot_date)}</span>
                      <span className="block truncate text-xs text-muted">
                        {b.uploaded_by?.full_name} · {formatDateTime(b.created_at)}
                      </span>
                    </span>
                    <Badge tone={STATUS_TONE[b.status]}>{b.status_label}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <div className="min-w-0">
        {selected === null ? (
          <Card className="hidden xl:block">
            <EmptyState icon={<Upload />} title="Upload the Odoo exports">
              Select the manufacturing orders, stock, HM01 hold and incoming transfers workbooks, plus the classification reference when it changed.
              Roles are detected from the columns, not the file names. Nothing changes for other users until you publish.
            </EmptyState>
          </Card>
        ) : (
          <BatchPanel id={selected} onClose={() => select(null)} />
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ upload

function UploadCard({ onUploaded }: { onUploaded: (b: Batch) => void }) {
  const [date, setDate] = useState(plantToday);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = useUpload();
  const dateId = useId();

  const add = (list: FileList | null) => {
    if (!list) return;
    setError(null);
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    }
    setFiles(next.slice(0, 5));
    if (next.length > 5) setError("Select at most five workbooks.");
  };

  const problems = files.flatMap((f) => [
    !f.name.toLowerCase().endsWith(".xlsx") ? `${f.name} is not an .xlsx workbook.` : null,
    f.size > MAX_FILE_BYTES ? `${f.name} is larger than 32 MB.` : null,
  ]).filter(Boolean) as string[];
  const countProblem = files.length > 0 && files.length < 4 ? "Select four workbooks, or five with the classification reference." : null;
  const canSubmit = files.length >= 4 && files.length <= 5 && problems.length === 0 && !!date && !upload.isPending;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    upload.mutate(
      { snapshotDate: date, files },
      {
        onSuccess: (batch) => {
          setFiles([]);
          toast.success("Upload received — validating and calculating");
          onUploaded(batch);
        },
        onError: (err) => setError(err instanceof ApiError ? err.message : "Upload failed."),
      },
    );
  };

  return (
    <Card>
      <form onSubmit={submit} className="space-y-4 p-4" noValidate>
        <h2 className="text-sm font-semibold">New upload</h2>
        <Field label="Snapshot date" htmlFor={dateId} hint="The date the Odoo exports were taken (plant time).">
          <Input id={dateId} type="date" value={date} max={plantToday()} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            add(e.dataTransfer.files);
          }}
          className={cn(
            "flex flex-col items-center gap-2 rounded-md border-2 border-dashed px-4 py-6 text-center text-sm transition-colors",
            dragging ? "border-primary bg-primary/5" : "border-border",
          )}
        >
          <Upload className="size-6 text-muted" aria-hidden />
          <p>Drop the workbooks here</p>
          <Button type="button" variant="secondary" size="sm" onClick={() => inputRef.current?.click()}>
            Choose files
          </Button>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            aria-label="Workbooks"
            onChange={(e) => {
              add(e.target.files);
              e.target.value = "";
            }}
          />
          <p className="text-xs text-muted">Four or five .xlsx files, up to 32 MB each.</p>
        </div>
        {files.length > 0 && (
          <ul className="divide-y divide-border rounded-md border border-border" aria-label="Selected workbooks">
            {files.map((f) => (
              <li key={`${f.name}-${f.size}`} className="flex items-center gap-2 px-3 py-2 text-sm">
                <FileSpreadsheet className="size-4 shrink-0 text-excel" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <span className="num text-xs text-muted">{formatBytes(f.size)}</span>
                <button
                  type="button"
                  className="rounded p-1 text-muted hover:bg-surface-2 hover:text-text"
                  onClick={() => setFiles(files.filter((x) => x !== f))}
                  aria-label={`Remove ${f.name}`}
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {[...problems, countProblem, error].filter(Boolean).map((m) => (
          <p key={m} role="alert" className="text-xs text-danger">{m}</p>
        ))}
        <Button type="submit" className="w-full" disabled={!canSubmit} loading={upload.isPending}>
          <Upload /> Upload and calculate
        </Button>
      </form>
    </Card>
  );
}

// ------------------------------------------------------------------ batch

const STEPS = [
  { key: "validating", label: "Validate workbooks" },
  { key: "calculating", label: "Calculate plan" },
  { key: "saving", label: "Save preview" },
] as const;

function BatchPanel({ id, onClose }: { id: number; onClose: () => void }) {
  const batch = useImport(id);
  const client = useQueryClient();
  const status = batch.data?.status;
  useEffect(() => {
    // Keep the Recent uploads list in step with the batch being watched.
    if (status) void client.invalidateQueries({ queryKey: ["imports"], exact: true });
  }, [status, client]);
  if (batch.isPending) return <Card><Spinner /></Card>;
  if (batch.isError) return <Card><ErrorState message={(batch.error as Error).message} onRetry={() => batch.refetch()} /></Card>;
  const b = batch.data;
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold">Snapshot {formatDate(b.snapshot_date)}</h2>
              <Badge tone={STATUS_TONE[b.status]}>{b.status_label}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted">
              Uploaded by {b.uploaded_by?.full_name ?? "—"} · {formatDateTime(b.created_at)} · Batch {b.id}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close batch">
            <X />
          </Button>
        </div>
        <StatusMessage batch={b} />
      </Card>
      {b.status === "processing" && <Progress batch={b} />}
      {b.status === "preview" && <PreviewBody batch={b} />}
      {b.files.length > 0 && b.status !== "processing" && <FilesCard batch={b} />}
      {b.issue_summary.length > 0 && <BatchIssues batch={b} />}
    </div>
  );
}

function StatusMessage({ batch: b }: { batch: BatchDetail }) {
  const text: Partial<Record<BatchStatus, React.ReactNode>> = {
    failed: "Validation found critical problems, so nothing was calculated. Fix the workbooks in Odoo and upload them again. The active data is unchanged.",
    error: <>Processing stopped unexpectedly. The active data is unchanged.{b.error ? <span className="mt-1 block font-mono text-xs">{b.error}</span> : null}</>,
    stale: "Newer data was published after this preview was calculated, so it can no longer be published. Upload the workbooks again.",
    expired: "This preview expired after one hour. Upload the workbooks again to publish.",
    discarded: "This preview was discarded.",
    published: `Published as revision ${b.revision}.`,
  };
  const body = text[b.status];
  if (!body) return null;
  const tone = b.status === "failed" || b.status === "error" ? "border-danger/40 bg-danger/10" : "border-border bg-surface-2";
  return <div className={cn("mt-3 rounded-md border px-3 py-2 text-sm", tone)}>{body}</div>;
}

function Progress({ batch }: { batch: BatchDetail }) {
  const current = STEPS.findIndex((s) => s.key === batch.stage);
  return (
    <Card className="p-4">
      <p className="mb-3 text-sm font-medium" role="status">{batch.stage === "queued" ? "Waiting for the calculation worker…" : `${batch.stage_label}…`}</p>
      <ol className="space-y-2">
        {STEPS.map((s, i) => {
          const done = current > i;
          const active = current === i;
          return (
            <li key={s.key} className="flex items-center gap-2 text-sm">
              {done ? (
                <CheckCircle2 className="size-4 text-success" aria-hidden />
              ) : active ? (
                <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
              ) : (
                <CircleDashed className="size-4 text-muted" aria-hidden />
              )}
              <span className={cn(!done && !active && "text-muted")}>{s.label}</span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function Metric({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) {
  return (
    <div className="rounded-md border border-border p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={cn("num mt-1 text-lg font-semibold", tone)}>{value}</p>
    </div>
  );
}

function PreviewBody({ batch: b }: { batch: BatchDetail }) {
  const s = b.summary;
  const publish = usePublish();
  const discard = useDiscard();
  const [confirm, setConfirm] = useState(false);
  const critical = b.issue_summary.filter((i) => i.severity === "critical").reduce((n, i) => n + i.count, 0);

  const doPublish = () =>
    publish.mutate(
      { id: b.id, expectedRevision: b.base_revision ?? 0 },
      {
        onSuccess: () => {
          setConfirm(false);
          toast.success("Published — everyone now sees this snapshot");
        },
        onError: (err) => {
          setConfirm(false);
          toast.error(err.message);
        },
      },
    );

  return (
    <>
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Preview</h3>
            <p className="text-xs text-muted">
              Calculated in isolation with rules {b.rule_version}. Expires {formatDateTime(b.preview_expires_at)}.
            </p>
          </div>
          {b.can_publish && (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => discard.mutate(b.id, { onError: (e) => toast.error(e.message) })} loading={discard.isPending}>
                <Trash2 /> Discard
              </Button>
              <Button onClick={() => setConfirm(true)}>
                <CheckCircle2 /> Publish
              </Button>
            </div>
          )}
        </div>
        {!b.can_publish && (
          <p className="mt-3 text-xs text-muted">Only {b.uploaded_by?.full_name ?? "the uploader"} can publish or discard this preview.</p>
        )}
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Metric label="Active orders" value={formatCount(s.orders_active)} />
          <Metric label="Materials planned" value={formatCount(s.pools)} />
          <Metric label="Uncovered materials" value={formatCount(s.uncovered_materials)} tone={s.uncovered_materials ? "text-danger" : undefined} />
          <Metric label="Line data issues" value={formatCount(s.line_issues)} tone={s.line_issues ? "text-data-issue" : undefined} />
        </div>
        <h4 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">MO readiness</h4>
        <div className="flex flex-wrap gap-2">
          {READINESS.map((r) => (
            <Badge key={r.key} tone={r.tone} className="px-2.5 py-1 text-xs">
              {r.label} <span className="num font-semibold">{formatCount(s.readiness?.[r.key] ?? 0)}</span>
            </Badge>
          ))}
        </div>
        {s.actions_6m && Object.keys(s.actions_6m).length > 0 && (
          <>
            <h4 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Procurement actions, next 6 months</h4>
            <div className="flex flex-wrap gap-2">
              {Object.entries(s.actions_6m).map(([k, v]) => (
                <Badge key={k} className="px-2.5 py-1 text-xs">
                  {ACTION_LABEL[k] ?? k} <span className="num font-semibold">{formatCount(v)}</span>
                </Badge>
              ))}
            </div>
          </>
        )}
        {s.classification === "reused" && (
          <p className="mt-4 text-xs text-muted">No classification workbook was uploaded; the reference from the active snapshot was reused.</p>
        )}
        {s.classification === "none" && (
          <p className="mt-4 text-xs text-warning">No classification reference is available; product groups will show as unknown.</p>
        )}
      </Card>
      <ChangesCard batch={b} />
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent title="Publish this snapshot?" description={`Snapshot ${formatDate(b.snapshot_date)} becomes the data everyone sees.`}>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>The switch is atomic: screens never mix the old and new data.</li>
            <li>The current publication stays in Snapshot History and can be restored by a Super Admin.</li>
            {critical > 0 && (
              <li className="text-danger">
                {critical === 1 ? "One critical issue is" : `${critical.toLocaleString("en-US")} critical issues are`} listed in the validation report.
              </li>
            )}
          </ul>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button onClick={doPublish} loading={publish.isPending}>Publish</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const METRIC_LABEL: Record<string, string> = {
  orders_active: "Active orders",
  pools: "Materials planned",
  pools_unknown_stock: "Materials with unknown stock",
  pools_unresolved: "Materials with unresolved priority",
  pools_supply_flags: "Materials with supply flags",
  demand_lines: "Demand lines",
  line_issues: "Line data issues",
  uncovered_materials: "Uncovered materials",
  action_materials_6m: "Materials needing action (6 months)",
};

function ChangesCard({ batch: b }: { batch: BatchDetail }) {
  const c = b.changes;
  if (!c || !("first_publication" in c)) return null;
  if (c.first_publication) {
    return (
      <Card className="p-4 text-sm">
        <h3 className="font-semibold">Changes</h3>
        <p className="mt-1 text-muted">This will be the first publication.</p>
      </Card>
    );
  }
  return (
    <Card>
      <div className="border-b border-border px-4 py-3">
        <h3 className="text-sm font-semibold">Changes compared with the active snapshot ({formatDate(c.active_snapshot_date)})</h3>
        <p className="mt-1 text-xs text-muted">
          <span className="num">{formatCount(c.orders_status_changed)}</span> orders change readiness ·{" "}
          <span className="num">{formatCount(c.orders_added)}</span> new · <span className="num">{formatCount(c.orders_removed)}</span> no longer active
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <caption className="sr-only">Active compared with proposed</caption>
          <thead className="bg-surface-2 text-left text-xs text-muted">
            <tr>
              <th className="px-4 py-2 font-medium">Measure</th>
              <th className="px-4 py-2 text-right font-medium">Active</th>
              <th className="px-4 py-2 text-right font-medium">Proposed</th>
              <th className="px-4 py-2 text-right font-medium">Change</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {[
              ...READINESS.filter((r) => c.readiness[r.key]).map((r) => ({ key: r.key, label: `Readiness: ${r.label}`, ...c.readiness[r.key]! })),
              ...Object.entries(c.metrics).map(([k, v]) => ({ key: k, label: METRIC_LABEL[k] ?? k, ...v })),
            ].map((row) => {
              const delta = row.active === null || row.proposed === null ? null : (row.proposed ?? 0) - (row.active ?? 0);
              return (
                <tr key={row.key}>
                  <td className="px-4 py-1.5">{row.label}</td>
                  <td className="num px-4 py-1.5 text-right">{formatCount(row.active)}</td>
                  <td className="num px-4 py-1.5 text-right">{formatCount(row.proposed)}</td>
                  <td className={cn("num px-4 py-1.5 text-right", delta ? "font-medium" : "text-muted")}>
                    {delta === null ? "—" : delta > 0 ? `+${delta.toLocaleString("en-US")}` : delta.toLocaleString("en-US")}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function FilesCard({ batch: b }: { batch: BatchDetail }) {
  return (
    <Card>
      <h3 className="border-b border-border px-4 py-3 text-sm font-semibold">Detected workbooks</h3>
      <ul className="divide-y divide-border">
        {b.files.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
            <FileSpreadsheet className="size-4 shrink-0 text-excel" aria-hidden />
            <span className="w-48 font-medium">{f.role ? ROLE_LABEL[f.role] : <span className="text-danger">Not recognised</span>}</span>
            <span className="min-w-0 flex-1 truncate text-muted">{f.filename}</span>
            <span className="num text-xs text-muted">{f.row_count === null ? "—" : `${f.row_count.toLocaleString("en-US")} rows`}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function BatchIssues({ batch: b }: { batch: BatchDetail }) {
  const [params, setParams] = useSearchParams();
  const { filters, onChange } = useIssueParams(params, setParams);
  const issues = useImportIssues(b.id, filters);
  const bySeverity = (sev: string) => b.issue_summary.filter((i) => i.severity === sev).reduce((n, i) => n + i.count, 0);
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <h3 className="text-sm font-semibold">Validation report</h3>
        <span className="flex flex-wrap gap-2">
          {(["critical", "warning"] as const).map((sev) =>
            bySeverity(sev) ? (
              <Badge key={sev} tone={SEVERITY_TONE[sev]}>
                {sev === "critical" ? <XCircle aria-hidden /> : <AlertTriangle aria-hidden />}
                <span className="num">{bySeverity(sev).toLocaleString("en-US")}</span> {sev}
              </Badge>
            ) : null,
          )}
        </span>
      </div>
      <ul className="flex flex-wrap gap-2 border-b border-border px-4 py-3">
        {b.issue_summary.map((i) => (
          <li key={`${i.stage}-${i.severity}-${i.code}`}>
            <button
              type="button"
              onClick={() => onChange("code", filters.code === i.code ? "" : i.code)}
              className={cn("rounded-full border px-2.5 py-0.5 text-xs hover:bg-surface-2", filters.code === i.code ? "border-primary text-primary" : "border-border")}
            >
              {issueCodeLabel(i.code)} <span className="num text-muted">{i.count.toLocaleString("en-US")}</span>
            </button>
          </li>
        ))}
      </ul>
      <IssuesTable query={issues} filters={filters} onChange={onChange} codes={b.issue_summary} caption="Validation report" />
    </Card>
  );
}
