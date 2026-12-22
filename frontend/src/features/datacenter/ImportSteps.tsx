import { Check, Loader2, X } from "lucide-react";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type BatchDetail, formatCount } from "./api";

type State = "done" | "running" | "waiting" | "stopped" | "todo";
export interface ImportStep {
  label: string;
  state: State;
  /** What the step gave, for example the date or how many orders change. */
  note?: string;
}

const LABELS = ["Snapshot date", "Upload", "Identify types", "Validate", "Calculate", "Review", "Publish"];
const at = (index: number, state: State, notes: (string | undefined)[]): ImportStep[] =>
  LABELS.map((label, i) => ({ label, state: i < index ? "done" : i === index ? state : "todo", note: i <= index ? notes[i] : undefined }));

/** Before the upload: the date and the files are still being chosen. */
export function uploadSteps(date: string, files: number): ImportStep[] {
  return at(date ? 1 : 0, "waiting", [date ? formatDate(date) : undefined, files ? `${files} chosen` : undefined]);
}

/** Where a batch is, from what the server recorded about it. */
export function batchSteps(b: BatchDetail): ImportStep[] {
  const count = (severity: string) => b.issue_summary.filter((i) => i.severity === severity).reduce((n, i) => n + i.count, 0);
  const identified = b.files.length > 0 && b.files.every((f) => f.role);
  const changed = "orders_status_changed" in b.changes ? `${formatCount(b.changes.orders_status_changed)} orders change` : undefined;
  const notes = [
    formatDate(b.snapshot_date),
    b.files.length ? `${b.files.length} workbooks` : undefined,
    identified ? "All recognised" : undefined,
    b.issue_summary.length ? `${formatCount(count("critical"))} critical, ${formatCount(count("warning"))} warnings` : undefined,
    b.summary.orders_active === undefined ? undefined : `${formatCount(b.summary.orders_active)} orders`,
    changed,
    b.revision ? `Revision ${b.revision}` : undefined,
  ];
  switch (b.status) {
    case "processing":
      if (b.stage === "calculating" || b.stage === "saving") return at(4, "running", notes);
      return at(identified ? 3 : 2, "running", notes);
    case "preview": return at(5, "waiting", notes);
    case "published":
    case "archived": return at(LABELS.length, "done", notes);
    case "failed": return at(identified ? 3 : 2, "stopped", notes);
    case "error": return at(b.summary.orders_active === undefined ? (identified ? 4 : 2) : 5, "stopped", notes);
    default: return at(5, "stopped", notes); // Stale, expired or discarded: reviewed but not published.
  }
}

const SPOKEN: Record<State, string> = { done: "done", running: "in progress", waiting: "your turn", stopped: "stopped", todo: "not started" };

export function ImportSteps({ steps }: { steps: ImportStep[] }) {
  const current = steps.findIndex((s) => s.state !== "done" && s.state !== "todo");
  return (
    <div>
      {current >= 0 && <p className="mb-2 text-[13px] md:hidden">Step {current + 1} of {steps.length}: <span className="font-medium">{steps[current]!.label}</span></p>}
      <ol aria-label="Import steps" className="flex gap-1 md:gap-2">
        {steps.map((s, i) => (
          <li key={s.label} aria-current={i === current ? "step" : undefined} className="min-w-0 flex-1">
            <span aria-hidden className={cn("block h-1 rounded-full", s.state === "done" ? "bg-brand" : s.state === "stopped" ? "bg-danger" : s.state === "todo" ? "bg-border" : "bg-action")} />
            <span className="mt-2 flex min-h-8 items-center gap-1.5 max-md:sr-only">
              <span aria-hidden className={cn("num grid size-5 shrink-0 place-items-center rounded-full text-xs font-semibold", s.state === "done" ? "bg-brand text-brand-fg" : s.state === "stopped" ? "bg-danger/15 text-danger" : s.state === "todo" ? "bg-neutral/12 text-muted" : "bg-action text-action-fg")}>
                {s.state === "done" ? <Check className="size-3" strokeWidth={3} /> : s.state === "running" ? <Loader2 className="size-3 animate-spin" /> : s.state === "stopped" ? <X className="size-3" strokeWidth={3} /> : i + 1}
              </span>
              <span className={cn("text-[13px] leading-4", s.state === "todo" ? "text-muted" : "font-medium")}>{s.label}</span>
              <span className="sr-only">, {SPOKEN[s.state]}</span>
            </span>
            {s.note && <span className="num mt-0.5 block truncate pl-[26px] text-xs text-muted max-md:hidden" title={s.note}>{s.note}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
