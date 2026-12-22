import { useQueryClient } from "@tanstack/react-query";
import { Check, CircleArrowDown, CircleCheck, CircleHelp, CircleMinus, CircleX, Clock, Copy, ListFilter, type LucideIcon, SlidersHorizontal, X } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { GridColumn } from "@/components/ui/data-grid";
import { Input, Select } from "@/components/ui/input";
import { ScrollRegion } from "@/components/ui/scroll-region";
import { ErrorState } from "@/components/ui/states";
import { Toolbar } from "@/components/ui/toolbar";
import { ACTION_LABEL, READINESS, useActiveSnapshot } from "@/features/datacenter/api";
import { ApiError } from "@/lib/api";
import { formatDate, formatMonth, formatQty, UNKNOWN } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Action, BalanceState, Filters, MaterialBase, PeriodCell, PeriodHeader, PlanPeriod, Qty, RangeValue, Status } from "./api";
import type { PanelEntry, PeriodMeasure } from "./panel";

const STATUS_ICON: Record<Status, { icon: LucideIcon; color: string }> = {
  ready_now: { icon: CircleCheck, color: "text-success" },
  covered_by_incoming: { icon: CircleArrowDown, color: "text-covered" },
  late_material: { icon: Clock, color: "text-warning" },
  uncovered_shortage: { icon: CircleX, color: "text-danger" },
  data_issue: { icon: CircleHelp, color: "text-data-issue" },
  no_material_lines: { icon: CircleMinus, color: "text-neutral" },
};

export function StatusIcon({ status }: { status: Status }) {
  const { icon: Icon, color } = STATUS_ICON[status];
  return <Icon className={cn("size-3.5 shrink-0 self-center", color)} strokeWidth={2.25} aria-hidden />;
}

/** The state of an order or line: a coloured sign with its name. Things to do are filled badges instead. */
export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
      {status in STATUS_ICON && <StatusIcon status={status} />}
      {READINESS.find((r) => r.key === status)?.label ?? status}
    </span>
  );
}

const ACTION_TONE: Record<Action, "danger" | "warning" | "info" | "issue" | "neutral"> = {
  purchase: "danger",
  late: "warning",
  expedite: "info",
  qc_review: "neutral",
  verify: "issue",
  data_issue: "issue",
};

export function ActionBadge({ action }: { action: Action }) {
  return <Badge tone={ACTION_TONE[action]}>{ACTION_LABEL[action] ?? action}</Badge>;
}

type QtyTone = "auto" | "shortage" | BalanceState;

export function QtyText({ value, tone }: { value: Qty; tone?: QtyTone }) {
  const n = value === null ? null : Number(value);
  const bad = n !== null && (tone === "short" || (tone === "shortage" ? n > 0 : n < 0));
  const unsure = tone === "not_confirmed";
  return (
    <span className={cn("num", n === 0 && "text-muted", bad && "font-medium text-danger", unsure && "font-medium text-warning")} title={value ?? "Unknown"}>
      {formatQty(value)}
    </span>
  );
}

const linkClass = "link max-w-full truncate rounded-sm text-left";

export function LinkButton({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={cn(linkClass, className)} {...props} />;
}

/** Opens the receipts of a purchase order or a supplier. */
export function ReceiptsLink({ by, value, range, go }: { by: "po" | "supplier"; value: string | null; range: RangeValue; go: (entry: PanelEntry) => void }) {
  if (!value) return "—";
  return <LinkButton onClick={() => go({ kind: "receipts", by, value, range })}>{value}</LinkButton>;
}

/** Supply with a date it can be used from is confirmed; overdue supply without one is conditional. */
export function SupplyBadge({ overdue }: { overdue: boolean }) {
  return overdue ? <Badge tone="warning">Conditional</Badge> : <Badge tone="info">Confirmed</Badge>;
}

export function UsableDate({ receipt: r }: { receipt: { overdue: boolean; usable: string | null } }) {
  return r.overdue ? <Badge tone="warning">Overdue</Badge> : <span className="num whitespace-nowrap">{formatDate(r.usable)}</span>;
}

/** Links to orders, the first few until the reader asks for all, with the quantity of each where it is known. */
export function OrderLinks({ orders, onOpen }: { orders: { ref: string; qty?: string }[]; onOpen: (ref: string) => void }) {
  const [all, setAll] = useState(false);
  if (orders.length === 0) return <span className="text-muted">—</span>;
  const shown = all ? orders : orders.slice(0, 5);
  return (
    <span className="flex flex-wrap gap-x-3 leading-6 pointer-coarse:leading-9">
      {shown.map(({ ref, qty }, i) => (
        <span key={`${ref} ${i}`} className="whitespace-nowrap"><LinkButton onClick={() => onOpen(ref)}>{ref}</LinkButton>{qty !== undefined && <span className="num text-muted"> {formatQty(qty)}</span>}</span>
      ))}
      {orders.length > shown.length && <button type="button" className="text-muted underline" onClick={() => setAll(true)}>{orders.length - shown.length} more</button>}
    </span>
  );
}

const BALANCE_WORD: Record<BalanceState, string> = { short: "short", not_confirmed: "not confirmed" };

/** Marks a number that opens its sum. For panels and summaries; in a large table the underline waits for hover and focus. */
const QUIET = "underline decoration-border-strong underline-offset-[3px] hover:decoration-current focus-visible:decoration-current";

interface QtyButtonProps {
  value: Qty;
  label: string;
  onClick: () => void;
  tone?: React.ComponentProps<typeof QtyText>["tone"];
  /** What to know about the quantity, on hover. Shows as a dot unless `word` is given. */
  note?: string;
  /** Said under the quantity; null where the colour alone carries on what was said before. */
  word?: string | null;
  quiet?: boolean;
  /** For a quantity that opens its sum in place. */
  expanded?: boolean;
}

/** A quantity that opens its explanation. */
export function QtyButton({ value, label, onClick, tone, note, word, quiet, expanded }: QtyButtonProps) {
  return (
    <button type="button" onClick={onClick} aria-expanded={expanded} aria-label={`${label}: ${value === null ? "unknown" : formatQty(value)}${note ? `, ${note}` : ""}`} title={note} className={cn("group/qty -mx-1 max-w-[calc(100%+0.5rem)] rounded px-1 text-right", word ? "align-top" : "align-bottom")}>
      <span className={cn("block truncate", quiet ? QUIET : "group-hover/qty:underline group-focus-visible/qty:underline")}>
        <QtyText value={value} tone={tone} />
        {note && word === undefined && <span aria-hidden className="ml-1 inline-block size-1.5 rounded-full bg-warning align-middle" />}
      </span>
      {word && <span className={cn("block whitespace-nowrap text-[11px] leading-[14px]", tone === "short" ? "text-danger" : "text-warning")}>{word}</span>}
    </button>
  );
}

/**
 * A balance that says in words whether it is short or counts on supply nobody confirmed. In a row of periods, `previous`
 * is the state before it: the word stands once, at the start of a run, and the periods after it keep the colour.
 */
export function BalanceButton({ state, previous, ...props }: Omit<QtyButtonProps, "tone" | "note" | "word"> & { state: BalanceState | null; previous?: BalanceState | null }) {
  const word = state ? BALANCE_WORD[state] : undefined;
  return <QtyButton {...props} tone={state ?? undefined} note={word} word={!word || state === previous ? null : word} />;
}

export function CopyButton({ value, label = `Copy ${value}`, small }: { value: string; label?: string; small?: boolean }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1500);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <Button variant="ghost" size="icon" className={cn(small && "size-6 shrink-0 text-muted [&_svg]:size-3.5")} aria-label={done ? "Copied" : label} onClick={() => void navigator.clipboard?.writeText(value).then(() => setDone(true))}>
      {done ? <Check /> : <Copy />}
    </Button>
  );
}

/** Read errors. A stale revision also re-reads the active snapshot so the refresh banner appears at once. */
export function PlanError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const client = useQueryClient();
  const stale = error instanceof ApiError && error.code === "stale_revision";
  useEffect(() => {
    if (stale) void client.invalidateQueries({ queryKey: ["snapshot"] });
  }, [stale, client]);
  return <ErrorState message={stale ? "Newer planning data is available. Refresh to continue." : (error as Error).message} onRetry={stale ? undefined : onRetry} />;
}

/** Room for the section links, and on a phone the bar at the top, above a section that was jumped to. */
export const SECTION_ROOM = "scroll-mt-[calc(max(var(--sticky-top,0rem),0rem)+3rem)]";

export function Section({ title, note, children, id }: { title: string; note?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section className={cn("mt-6 min-w-0", SECTION_ROOM)} data-section={id}>
      <h3 className="text-sm font-semibold">{title}</h3>
      {note && <p className="mt-0.5 text-xs text-muted">{note}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}

export function Stats({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-surface sm:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]">
      {items.map((i) => (
        <div key={i.label} className="px-3 py-2 shadow-[0_0_0_1px_var(--border)]">
          <dt className="text-xs text-muted">{i.label}</dt>
          <dd className="num mt-0.5 break-words text-sm font-medium">{i.value ?? UNKNOWN}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface Col<T> {
  header: string;
  cell: (row: T) => React.ReactNode;
  right?: boolean;
}

/**
 * Small read-only table inside panels and detail pages. Its first column stays while it scrolls sideways. `bare` leaves out
 * the frame when a block already gives one; `detail` adds a full-width line under a row.
 */
export function MiniTable<T>({ caption, rows, columns, rowKey, empty = "None", bare, detail }: { bare?: boolean; detail?: (row: T) => React.ReactNode; caption: string; rows: T[]; columns: Col<T>[]; rowKey: (row: T, index: number) => string; empty?: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ScrollRegion label={caption} className={cn(!bare && "rounded-lg border border-border")}>
      <table className="w-full text-[13px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.header} scope="col" className={cn("whitespace-nowrap border-b border-border-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-muted first:sticky first:left-0 first:z-[1]", c.right ? "text-right" : "text-left")}>{c.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const more = detail?.(row);
            return (
              <Fragment key={rowKey(row, i)}>
                <tr className={cn("group/row last:border-0", !more && "border-b border-border")}>
                  {columns.map((c) => (
                    <td key={c.header} className={cn("bg-surface px-2.5 py-1 align-baseline leading-5 first:sticky first:left-0 first:z-[1] group-hover/row:bg-surface-2", c.right && "num whitespace-nowrap text-right")}>{c.cell(row)}</td>
                  ))}
                </tr>
                {more && <tr className="border-b border-border last:border-0"><td colSpan={columns.length} className="px-2.5 pb-2 text-xs text-muted"><div className="sticky left-2.5 w-fit max-w-[calc(100cqw-1.25rem)]">{more}</div></td></tr>}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

/** Text filter that applies on Enter or shortly after typing stops, and follows the URL when it changes. */
export function SearchBox({ value, onChange, label, placeholder, wide }: { value: string; onChange: (v: string) => void; label: string; placeholder: string; wide?: boolean }) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (value !== text.trim()) setText(value);
  }
  useEffect(() => {
    if (text.trim() === value) return;
    const t = setTimeout(() => onChange(text.trim()), 350);
    return () => clearTimeout(t);
  }, [text, value, onChange]);
  return (
    <span className={cn("relative block w-full", wide ? "sm:w-72" : "sm:w-60")}>
      <ListFilter className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted" aria-hidden />
      <Input type="search" className="pl-7" aria-label={label} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onChange(text.trim())} />
    </span>
  );
}

function monthLabels(snapshot: string | undefined): string[] {
  if (!snapshot) return [];
  const [y, m] = snapshot.split("-").map(Number) as [number, number];
  return Array.from({ length: 12 }, (_, i) => formatMonth(new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 10)));
}

const PRESETS = [
  { last: 0, label: "Snapshot month" },
  { last: 2, label: "3 months" },
  { last: 5, label: "6 months" },
  { last: 11, label: "12 months" },
];

export function RangePicker({ range, filters, granularity = true }: { range: RangeValue; filters: Pick<Filters, "set">; granularity?: boolean }) {
  const months = monthLabels(useActiveSnapshot().data?.batch?.snapshot_date);
  const preset = range.first === 0 ? PRESETS.find((p) => p.last === range.last) : undefined;
  const [custom, setCustom] = useState(false);
  const isCustom = custom || !preset;
  const setRange = (first: number, last: number) => filters.set({ first: String(first), last: String(Math.max(first, last)) });
  return (
    <>
      <Select className="w-auto"
        aria-label="Planning period"
        value={isCustom ? "custom" : String(preset.last)}
        onChange={(e) => {
          setCustom(e.target.value === "custom");
          if (e.target.value !== "custom") setRange(0, Number(e.target.value));
        }}
      >
        {PRESETS.map((p) => <option key={p.last} value={p.last}>{p.label}</option>)}
        <option value="custom">Custom period</option>
      </Select>
      {isCustom && (
        <>
          <Select className="w-auto" aria-label="From month" value={range.first} onChange={(e) => setRange(Number(e.target.value), range.last)}>
            {months.map((m, i) => <option key={m} value={i}>From {m}</option>)}
          </Select>
          <Select className="w-auto" aria-label="To month" value={range.last} onChange={(e) => setRange(range.first, Number(e.target.value))}>
            {months.map((m, i) => i >= range.first && <option key={m} value={i}>To {m}</option>)}
          </Select>
        </>
      )}
      {granularity && (
        <Select className="w-auto" aria-label="View by" value={range.granularity} onChange={(e) => filters.set({ granularity: e.target.value })}>
          <option value="month">By month</option>
          <option value="half">By half month</option>
          <option value="week">By week</option>
        </Select>
      )}
    </>
  );
}

interface Measure {
  key: "opening" | "demand" | "incoming" | "incoming_conditional" | "shortage" | "closing";
  label: string;
}
const MEASURES: Measure[] = [
  { key: "opening", label: "Opening" },
  { key: "demand", label: "Demand" },
  { key: "incoming", label: "Incoming" },
  { key: "incoming_conditional", label: "Conditional" },
  { key: "shortage", label: "Shortage" },
  { key: "closing", label: "Balance" },
];

/** One column per measure and period, each with what the caller shows in its cell. */
function measureColumns<P extends PeriodCell, T extends MaterialBase & { periods: P[] }>(
  headers: PeriodHeader[],
  cell: (at: { row: T; period: P; previous?: P; measure: Measure["key"]; start: string; label: string }) => React.ReactNode,
  extra: (measure: Measure, header: PeriodHeader) => Partial<GridColumn<T>>,
): GridColumn<T>[] {
  return headers.flatMap((h, index) =>
    MEASURES.map((m): GridColumn<T> => ({
      id: `${h.start}.${m.key}`,
      header: m.label,
      group: h.label,
      family: { id: `period.${m.key}`, label: `${m.label} by period` },
      width: 108,
      align: "right",
      copy: (row) => row.periods[index]?.[m.key],
      cell: (row) => {
        const period = row.periods[index];
        return period ? cell({ row, period, previous: row.periods[index - 1], measure: m.key, start: h.start, label: `${row.code} ${h.label} ${m.label.toLowerCase()}` }) : UNKNOWN;
      },
      ...extra(m, h),
    })),
  );
}

const OVERDUE_NOTE = "includes overdue supply without a confirmed date";
const shortageTone = (measure: Measure["key"]) => (measure === "shortage" ? "shortage" : undefined);

/** Demand, incoming, shortage and balance per period. Every quantity opens its explanation. */
export function periodColumns<T extends MaterialBase & { periods: PeriodCell[] }>(headers: PeriodHeader[], explain: (row: T, start: string) => void): GridColumn<T>[] {
  return measureColumns<PeriodCell, T>(
    headers,
    ({ row, period, measure, start, label }) => {
      const conditional = measure === "incoming" && Number(period.incoming_conditional) > 0;
      return <QtyButton value={period[measure]} tone={shortageTone(measure)} label={label} note={conditional ? OVERDUE_NOTE : undefined} onClick={() => explain(row, start)} />;
    },
    (m) => ({ hiddenByDefault: m.key === "opening" }),
  );
}

/** One balance per period that states whether it is safe. The other measures wait in the Columns menu. */
export function balanceColumns<T extends MaterialBase & { periods: PlanPeriod[] }>(headers: PeriodHeader[], explain: (row: T, start: string, measure: PeriodMeasure) => void): GridColumn<T>[] {
  return measureColumns<PlanPeriod, T>(
    headers,
    ({ row, period, previous, measure, start, label }) => {
      const onClick = () => explain(row, start, measure);
      if (measure === "closing") return <BalanceButton value={period.closing} state={period.state} previous={previous?.state} label={label} onClick={onClick} />;
      const overdue = measure === "incoming" && Number(period.incoming_conditional) > 0
        ? { note: OVERDUE_NOTE, word: Number(period.incoming_dated) > 0 ? "part not confirmed" : "not confirmed" }
        : undefined;
      return <QtyButton value={period[measure]} tone={shortageTone(measure)} label={label} onClick={onClick} {...overdue} />;
    },
    (m, h) => (m.key === "closing" ? { solo: h.label } : { hiddenByDefault: true }),
  );
}

export function MaterialCell({ row, onOpen }: { row: MaterialBase; onOpen: () => void }) {
  return (
    <span className="flex items-center gap-1.5">
      <LinkButton onClick={onOpen} title={row.code}>{row.code}</LinkButton>
      {row.status !== "ok" && <Badge tone="issue" title={row.reasons.join("\n")}>Unknown</Badge>}
      {row.excluded && <Badge title="Globally excluded from readiness and actions">Excluded</Badge>}
    </span>
  );
}

/**
 * Search, period and filters above a table. Where the bar is narrow, on a phone or beside open details, `more` waits
 * behind a button so the table keeps its height; `used` says how many of those filters are on.
 */
export function FilterBar({ children, more, used, active, onClear, full }: { children: React.ReactNode; more: React.ReactNode; used: number; active: boolean; onClear: () => void; /** The row has many controls, so the filters unfold on wide screens only. */ full?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Toolbar>
      {children}
      {more && (
        <Button variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)} className={full ? "@7xl:hidden" : "@4xl:hidden"}>
          <SlidersHorizontal /> Filters{used > 0 && <span className="num rounded bg-action px-1.5 text-xs leading-[18px] text-action-fg">{used}</span>}
        </Button>
      )}
      <div className={cn("w-full flex-wrap items-center gap-2", full ? "@7xl:contents" : "@4xl:contents", open ? "flex" : "hidden")}>{more}</div>
      {active && <Button variant="ghost" onClick={onClear} aria-label="Clear filters" title="Clear filters"><X /> <span className={cn(full && "@max-7xl:hidden")}>Clear filters</span></Button>}
    </Toolbar>
  );
}

/** One choice out of a few, always visible. */
export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex w-fit rounded-md bg-neutral/12 p-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => value !== o.value && onChange(o.value)} className={cn("h-7 whitespace-nowrap rounded px-2.5 text-[13px] pointer-coarse:h-9", value === o.value ? "bg-surface font-medium text-text shadow-[0_1px_2px_rgb(14_20_17/0.18)]" : "text-muted hover:text-text")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap px-1 text-[13px] pointer-coarse:h-10">
      <input type="checkbox" className="size-3.5" checked={on} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
