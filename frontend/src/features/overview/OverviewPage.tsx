import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { Card, Spinner } from "@/components/ui/states";
import { READINESS, useActiveSnapshot } from "@/features/datacenter/api";
import { favoriteUrl, useFavorites } from "@/features/favorites/api";
import { rangeOf, type RangeValue, type Status, useFilters } from "@/features/planning/api";
import { usePanel } from "@/features/planning/panel";
import { ActionBadge, LinkButton, MiniTable, PlanError, QtyText, RangePicker, StatusBadge } from "@/features/planning/parts";
import { ExportButton } from "@/features/reports/ExportButton";
import { PageHeader } from "@/layout/AppShell";
import { formatDate, formatDateTime, PLANT_TIME_ZONE } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listUrl, type Overview, useOverview } from "./api";
import { STATUS_COLOR } from "./colors";
import { QUICK_FILTERS } from "./quickFilters";
import { ReadinessChart } from "./ReadinessChart";

const n = (v: number) => v.toLocaleString("en-US");
const plural = (count: number, one: string) => `${n(count)} ${one}${count === 1 ? "" : "s"}`;
const link = "text-primary underline-offset-4 hover:underline";

/** Never rounds a few orders to 0% or almost all of them to 100%. */
function shareText(share: number): string {
  if (share > 0 && share < 1) return "<1%";
  if (share > 99 && share < 100) return ">99%";
  return `${Math.round(share)}%`;
}

function snapshotAge(date: string): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: PLANT_TIME_ZONE }).format(new Date());
  const days = Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
  return days <= 0 ? "taken today" : `${plural(days, "day")} old`;
}

function Freshness() {
  const active = useActiveSnapshot().data;
  if (!active?.batch) return null;
  const b = active.batch;
  return (
    <p className="mb-4 text-sm text-muted">
      Snapshot <span className="font-medium text-text">{formatDate(b.snapshot_date)}</span>, {snapshotAge(b.snapshot_date)}. Revision {active.revision}{b.published_at ? `, published ${formatDateTime(b.published_at)}` : ""}{b.published_by ? ` by ${b.published_by}` : ""}.
    </p>
  );
}

function Panel({ title, note, children, className }: { title: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn("min-w-0 p-4", className)}>
      <h2 className="font-semibold">{title}</h2>
      {note && <p className="mt-0.5 text-xs text-muted">{note}</p>}
      <div className="mt-3">{children}</div>
    </Card>
  );
}

function Kpis({ data, range }: { data: Overview; range: RangeValue }) {
  const order = (status: Status) => ({ value: data.status_counts[status] ?? 0, unit: "order", to: listUrl("/mo-readiness", range, { status }) });
  const material = (action: keyof Overview["material_counts"]) => ({ value: data.material_counts[action], unit: "material", to: listUrl("/shortages", range, { action }) });
  const cards = [
    { label: "Ready now", color: "var(--success)", ...order("ready_now") },
    { label: "Uncovered shortage", color: "var(--danger)", ...order("uncovered_shortage") },
    { label: "Purchase required", color: "var(--danger)", ...material("purchase") },
    { label: "Expedite delivery", color: "var(--primary)", ...material("expedite") },
    { label: "Late delivery", color: "var(--warning)", ...material("late") },
    { label: "QC hold review", color: "var(--neutral)", ...material("qc_review") },
  ];
  return (
    <>
      <ul aria-label="Key figures" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {cards.map((c) => (
          <li key={c.label}>
            <Link to={c.to} className="block h-full rounded-lg border border-border bg-surface p-4 hover:border-primary">
              <span className="flex items-center gap-2 text-sm text-muted"><span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: c.color }} />{c.label}</span>
              <span className="mt-1 block text-2xl font-semibold">{n(c.value)}</span>{" "}
              <span className="text-xs text-muted">{c.value === 1 ? c.unit : `${c.unit}s`}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">Materials are counted once per unit. One material can need several actions, so these figures overlap.</p>
    </>
  );
}

const chip = "flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-sm hover:border-primary";

function QuickFilters({ data, range }: { data: Overview; range: RangeValue }) {
  return (
    <section aria-label="Quick filters" className="flex flex-wrap items-center gap-2">
      {QUICK_FILTERS.map((f) => (
        <Link key={f.label} to={f.to(range)} title={f.hint} className={chip}>{f.label} <span className="num font-semibold">{n(f.count(data))}</span></Link>
      ))}
    </section>
  );
}

function MyFavorites() {
  const favorites = useFavorites().data ?? [];
  if (favorites.length === 0) return null;
  return (
    <Panel title="My favorites" note="Only you see these. Select the star of a material, order or report to add or remove it.">
      <ul className="grid max-h-60 gap-1 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
        {favorites.map((f) => (
          <li key={f.id} className="flex min-w-0 items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-surface-2">
            {f.available ? <Link to={favoriteUrl(f)} className={cn(link, "shrink-0")}>{f.label}</Link> : <span className="shrink-0">{f.label}</span>}
            <span className="min-w-0 flex-1 truncate text-xs text-muted" title={f.note}>{f.available ? f.note : "Not in the active data"}</span>
            {f.status && <StatusBadge status={f.status} />}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Distribution({ data, range }: { data: Overview; range: RangeValue }) {
  return (
    <ul className="space-y-1">
      {READINESS.map((s) => {
        const count = data.status_counts[s.key as Status] ?? 0;
        const share = data.orders_total ? (count / data.orders_total) * 100 : 0;
        return (
          <li key={s.key}>
            <Link to={listUrl("/mo-readiness", range, { status: s.key })} className="block rounded px-2 py-1.5 hover:bg-surface-2">
              <span className="flex items-center gap-2 text-sm">
                <span aria-hidden className="size-2.5 shrink-0 rounded-sm" style={{ background: STATUS_COLOR[s.key as Status] }} />
                <span className="flex-1">{s.label}</span>{" "}
                <span className="num font-medium">{n(count)}</span>{" "}
                <span className="num w-12 text-right text-xs text-muted">{shareText(share)}</span>
              </span>
              <span aria-hidden className="mt-1 block h-1.5 rounded-full bg-surface-2"><span className="block h-full rounded-full" style={{ width: `${share}%`, background: STATUS_COLOR[s.key as Status] }} /></span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function OverviewPage() {
  const filters = useFilters();
  const range = rangeOf(filters);
  const at = { first: range.first, last: range.last, granularity: "month" as const };
  const open = usePanel((s) => s.open);
  const query = useOverview(range);
  const data = query.data;

  return (
    <>
      <PageHeader
        title="Overview"
        description="What needs attention in the selected period."
        actions={
          <div className="flex flex-wrap items-center gap-2 [&>select]:w-40">
            <RangePicker range={range} filters={filters} granularity={false} />
            <ExportButton report="shortages" title="Materials needing action" period={at} />
          </div>
        }
      />
      <Freshness />
      {query.isPending ? <Card><Spinner label="Calculating this period" /></Card> : query.isError || !data ? <Card><PlanError error={query.error} onRetry={() => query.refetch()} /></Card> : (
        <div aria-busy={query.isPlaceholderData || undefined} className={cn("space-y-4", query.isPlaceholderData && "opacity-60")}>
          <Kpis data={data} range={at} />
          <QuickFilters data={data} range={at} />
          <MyFavorites />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Panel title="Material readiness by Start month" note="Number of orders. Past or missing Start dates count in the snapshot month. Select a segment to see its orders.">
              <ReadinessChart months={data.months} />
            </Panel>
            <Panel title="Readiness status" note={`${plural(data.orders_total, "order")} in the period.`}>
              <Distribution data={data} range={at} />
            </Panel>
          </div>
          <Panel title="Critical materials" note="Ranked by the number of affected orders, then by the earliest requirement.">
            <MiniTable
              caption="Critical materials"
              rows={data.critical}
              rowKey={(c) => `${c.code} ${c.uom}`}
              empty="No material needs action in this period."
              columns={[
                { header: "Material code", cell: (c) => <LinkButton onClick={() => open({ kind: "material", code: c.code, uom: c.uom, range: at })}>{c.code}</LinkButton> },
                { header: "Description", cell: (c) => <span className="block max-w-72 truncate" title={c.name}>{c.name || "—"}</span> },
                { header: "Required action", cell: (c) => <span className="flex items-center gap-1.5 whitespace-nowrap"><ActionBadge action={c.action} />{c.actions.length > 1 && <span className="text-xs text-muted">and {c.actions.length - 1} more</span>}</span> },
                { header: "Action quantity", right: true, cell: (c) => (c.quantity === null ? "—" : <QtyText value={c.quantity} />) },
                { header: "Unit", cell: (c) => c.uom },
                { header: "Affected orders", right: true, cell: (c) => <Link className={link} to={listUrl("/mo-readiness", at, { material: c.code })}>{n(c.affected_count)}</Link> },
                { header: "Earliest requirement", cell: (c) => <span className="num whitespace-nowrap">{formatDate(c.earliest_need)}</span> },
                { header: "Details", cell: (c) => <Link className={cn(link, "whitespace-nowrap")} to={listUrl("/shortages", at, { search: c.code })} aria-label={`Shortage details for ${c.code}`}>View</Link> },
              ]}
            />
            {data.materials_total > data.critical.length && <Link className={cn(link, "mt-3 inline-flex items-center gap-1 text-sm")} to={listUrl("/shortages", at, {})}>See all {n(data.materials_total)} materials <ChevronRight className="size-4" aria-hidden /></Link>}
          </Panel>
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <Panel title="Suppliers with overdue deliveries" note={at.first > 0 ? "Overdue deliveries are counted in the snapshot month, which is not in this period." : "By number of overdue receipts. Quantities are not added because units differ."} className="lg:max-xl:col-span-2">
              <Suppliers data={data} range={at} />
            </Panel>
            <Panel title="Local and import deliveries" note="Receipts to chase, by supplier country.">
              <MiniTable
                caption="Receipts to chase by origin"
                rows={data.exposure}
                rowKey={(x) => x.origin}
                columns={[
                  { header: "Origin", cell: (x) => <Link className={link} to={listUrl("/procurement", at, { origin: x.origin })}>{x.origin}</Link> },
                  { header: "Late", right: true, cell: (x) => <Link className={link} to={listUrl("/procurement", at, { origin: x.origin, action: "late" })} aria-label={`${x.origin}, late: ${x.late}`}>{n(x.late)}</Link> },
                  { header: "Expedite", right: true, cell: (x) => <Link className={link} to={listUrl("/procurement", at, { origin: x.origin, action: "expedite" })} aria-label={`${x.origin}, expedite: ${x.expedite}`}>{n(x.expedite)}</Link> },
                ]}
              />
            </Panel>
            <Panel title="Awaiting delivery confirmation" note="Orders that count on overdue supply without a confirmed date.">
              <Link to={listUrl("/mo-readiness", at, { awaiting: "1" })} className="inline-block rounded hover:underline">
                <span className="text-2xl font-semibold">{n(data.awaiting)}</span> <span className="text-sm text-muted">{data.awaiting === 1 ? "order" : "orders"}</span>
              </Link>
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}

function Suppliers({ data, range }: { data: Overview; range: RangeValue }) {
  if (data.suppliers.length === 0) return <p className="text-sm text-muted">No overdue deliveries in this period.</p>;
  const max = data.suppliers[0]!.receipts;
  return (
    <>
      <ol className="space-y-1">
        {data.suppliers.map((s) => (
          <li key={s.supplier}>
            <Link to={listUrl("/procurement", range, { action: "late", group: s.supplier })} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 rounded px-2 py-1.5 text-sm hover:bg-surface-2">
              <span className="truncate" title={s.supplier}>{s.supplier}</span>{" "}
              <span className="num font-medium">{plural(s.receipts, "receipt")}</span>{" "}
              <span aria-hidden className="mt-1.5 h-1.5 self-start rounded-full bg-surface-2"><span className="block h-full rounded-full bg-warning" style={{ width: `${(s.receipts / max) * 100}%` }} /></span>
              <span className="num text-xs text-muted">up to {plural(s.max_days, "day")} late, {plural(s.orders, "order")}</span>
            </Link>
          </li>
        ))}
      </ol>
      {data.supplier_count > data.suppliers.length && <Link className={cn(link, "mt-2 inline-block px-2 text-sm")} to={listUrl("/procurement", range, { action: "late" })}>See all {n(data.supplier_count)} suppliers</Link>}
    </>
  );
}
