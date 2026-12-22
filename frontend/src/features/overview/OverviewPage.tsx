import { Link } from "react-router";
import { Spinner } from "@/components/ui/states";
import { useActiveSnapshot } from "@/features/datacenter/api";
import { favoriteUrl, useFavorites } from "@/features/favorites/api";
import { rangeOf, type RangeValue, useFilters } from "@/features/planning/api";
import { usePanel } from "@/features/planning/panel";
import { ActionBadge, LinkButton, MiniTable, PlanError, QtyText, RangePicker, StatusBadge } from "@/features/planning/parts";
import { ExportButton } from "@/features/reports/ExportButton";
import { PageBody, PageHeader } from "@/layout/Page";
import { formatDate, formatDateTime, PLANT_TIME_ZONE } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type KpiAction, listUrl, type Overview, useOverview } from "./api";
import { QUICK_FILTERS } from "./quickFilters";
import { ReadinessBand } from "./ReadinessBand";
import { ReadinessChart } from "./ReadinessChart";

const n = (v: number) => v.toLocaleString("en-US");
const plural = (count: number, one: string) => `${n(count)} ${one}${count === 1 ? "" : "s"}`;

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
    <>
      Snapshot of <span className="font-medium text-text">{formatDate(b.snapshot_date)}</span>, {snapshotAge(b.snapshot_date)}. Revision {active.revision}{b.published_at ? `, published ${formatDateTime(b.published_at)}` : ""}{b.published_by ? ` by ${b.published_by}` : ""}.
    </>
  );
}

function Block({ title, note, children, className }: { title: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0", className)}>
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {note && <p className="text-xs leading-5 text-muted">{note}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}

const row = "-mx-2 flex items-baseline gap-3 rounded-md px-2 py-1.5 text-[13px] hover:bg-surface-2";

/** What to buy, chase and check. The counts of both lists open the records behind them. */
function Attention({ data, range }: { data: Overview; range: RangeValue }) {
  const actions: { label: string; action: KpiAction }[] = [
    { label: "Purchase required", action: "purchase" },
    { label: "Late delivery", action: "late" },
    { label: "Expedite delivery", action: "expedite" },
    { label: "QC hold review", action: "qc_review" },
  ];
  return (
    <Block title="Needs attention" note="A material can need several actions, so these figures overlap.">
      <ul aria-label="Materials needing action">
        {actions.map((a) => (
          <li key={a.action}>
            <Link to={listUrl("/shortages", range, { action: a.action })} className={row}>
              <span className="flex-1 font-medium">{a.label}</span>{" "}
              <span className="num text-lg font-semibold leading-5">{n(data.material_counts[a.action])}</span>{" "}
              <span className="w-16 text-xs text-muted">{data.material_counts[a.action] === 1 ? "material" : "materials"}</span>
            </Link>
          </li>
        ))}
      </ul>
      <section aria-label="Quick filters" className="mt-2 border-t border-border pt-2">
        {QUICK_FILTERS.filter((f) => !f.repeats).map((f) => (
          <Link key={f.label} to={f.to(range)} title={f.hint} className={row}>
            <span className="flex-1">{f.label}</span>{" "}
            <span className="num font-semibold">{n(f.count(data))}</span>{" "}
            <span className="w-16 text-xs text-muted">{f.count(data) === 1 ? f.unit : `${f.unit}s`}</span>
          </Link>
        ))}
      </section>
    </Block>
  );
}

function MyFavorites() {
  const favorites = useFavorites().data ?? [];
  if (favorites.length === 0) return null;
  return (
    <Block title="My favorites" note="Only you see these. Select the star of a material, order or report to add or remove it.">
      <ul className="grid max-h-60 gap-1 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
        {favorites.map((f) => (
          <li key={f.id} className="flex min-w-0 items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-surface-2">
            {f.available ? <Link to={favoriteUrl(f)} className="link shrink-0">{f.label}</Link> : <span className="shrink-0">{f.label}</span>}
            <span className="min-w-0 flex-1 truncate text-xs text-muted" title={f.note}>{f.available ? f.note : "Not in the active data"}</span>
            {f.status && <StatusBadge status={f.status} />}
          </li>
        ))}
      </ul>
    </Block>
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
        description={<Freshness />}
        actions={
          <>
            <RangePicker range={range} filters={filters} granularity={false} />
            <ExportButton report="shortages" title="Materials needing action" period={at} />
          </>
        }
      />
      {query.isPending ? <Spinner label="Calculating this period" /> : query.isError || !data ? <PlanError error={query.error} onRetry={() => query.refetch()} /> : (
        <PageBody className={cn("space-y-7", query.isPlaceholderData && "opacity-60")}>
          <ReadinessBand data={data} range={at} />
          <div className="grid gap-x-10 gap-y-7 border-t border-border pt-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <Attention data={data} range={at} />
            <Block title="Orders by Start month" note="Past or missing Start dates count in the snapshot month. Select a segment to see its orders.">
              <ReadinessChart months={data.months} />
            </Block>
          </div>
          <MyFavorites />
          <Block title="Critical materials" note="Ranked by the number of affected orders, then by the earliest requirement.">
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
                { header: "Affected orders", right: true, cell: (c) => <Link className="link" to={listUrl("/mo-readiness", at, { material: c.code })}>{n(c.affected_count)}</Link> },
                { header: "Earliest requirement", cell: (c) => <span className="num whitespace-nowrap">{formatDate(c.earliest_need)}</span> },
                { header: "Details", cell: (c) => <Link className="link whitespace-nowrap" to={listUrl("/shortages", at, { search: c.code })} aria-label={`Shortage details for ${c.code}`}>View</Link> },
              ]}
            />
            {data.materials_total > data.critical.length && <Link className="link mt-3 inline-block text-[13px]" to={listUrl("/shortages", at, {})}>See all {n(data.materials_total)} materials</Link>}
          </Block>
          <div className="grid gap-x-10 gap-y-7 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Block title="Suppliers with overdue deliveries" note={at.first > 0 ? "Overdue deliveries are counted in the snapshot month, which is not in this period." : "By number of overdue receipts. Quantities are not added because units differ."}>
              <Suppliers data={data} range={at} />
            </Block>
            <Block title="Local and import deliveries" note="Receipts to chase, by supplier country.">
              <MiniTable
                caption="Receipts to chase by origin"
                rows={data.exposure}
                rowKey={(x) => x.origin}
                columns={[
                  { header: "Origin", cell: (x) => <Link className="link" to={listUrl("/procurement", at, { origin: x.origin })}>{x.origin}</Link> },
                  { header: "Late", right: true, cell: (x) => <Link className="link" to={listUrl("/procurement", at, { origin: x.origin, action: "late" })} aria-label={`${x.origin}, late: ${x.late}`}>{n(x.late)}</Link> },
                  { header: "Expedite", right: true, cell: (x) => <Link className="link" to={listUrl("/procurement", at, { origin: x.origin, action: "expedite" })} aria-label={`${x.origin}, expedite: ${x.expedite}`}>{n(x.expedite)}</Link> },
                ]}
              />
            </Block>
          </div>
        </PageBody>
      )}
    </>
  );
}

function Suppliers({ data, range }: { data: Overview; range: RangeValue }) {
  if (data.suppliers.length === 0) return <p className="text-sm text-muted">No overdue deliveries in this period.</p>;
  const max = data.suppliers[0]!.receipts;
  return (
    <>
      <ol className="-mx-2">
        {data.suppliers.map((s) => (
          <li key={s.supplier}>
            <Link to={listUrl("/procurement", range, { action: "late", group: s.supplier })} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 rounded-md px-2 py-1.5 text-[13px] hover:bg-surface-2">
              <span className="truncate" title={s.supplier}>{s.supplier}</span>{" "}
              <span className="num font-medium">{plural(s.receipts, "receipt")}</span>{" "}
              <span aria-hidden className="mt-1.5 h-1.5 self-start rounded-full bg-surface-2"><span className="block h-full rounded-full bg-warning" style={{ width: `${(s.receipts / max) * 100}%` }} /></span>
              <span className="num text-xs text-muted">up to {plural(s.max_days, "day")} late, {plural(s.orders, "order")}</span>
            </Link>
          </li>
        ))}
      </ol>
      {data.supplier_count > data.suppliers.length && <Link className="link mt-2 inline-block text-[13px]" to={listUrl("/procurement", range, { action: "late" })}>See all {n(data.supplier_count)} suppliers</Link>}
    </>
  );
}
