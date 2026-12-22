import { CircleCheck, CircleX, Clock, type LucideIcon, ShieldQuestion, ShoppingCart, Zap } from "lucide-react";
import { Link } from "react-router";
import { Card, Spinner } from "@/components/ui/states";
import { ACTION_LABEL, formatCount, READINESS } from "@/features/datacenter/api";
import { favoriteUrl, useFavorites } from "@/features/favorites/api";
import { MOST_ORDERS, rangeOf, type RangeValue, type Status, useFilters } from "@/features/planning/api";
import { usePanel } from "@/features/planning/panel";
import { ActionBadge, LinkButton, MiniTable, PlanError, QtyButton, QtyText, RangePicker, StatusBadge, StatusIcon } from "@/features/planning/parts";
import { ExportButton } from "@/features/reports/ExportButton";
import { About, PageBody } from "@/layout/Page";
import { formatDate, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listUrl, type Overview, useOverview } from "./api";
import { STATUS_COLOR } from "./colors";
import { QUICK_FILTERS } from "./quickFilters";
import { ReadinessChart } from "./ReadinessChart";

/** Never rounds a few orders to 0% or almost all of them to 100%. */
function shareText(share: number): string {
  if (share > 0 && share < 1) return "<1%";
  if (share > 99 && share < 100) return ">99%";
  return `${Math.round(share)}%`;
}

function Panel({ title, note, children, className }: { title: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn("flex min-w-0 flex-col px-4 py-3", className)}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-sm font-semibold">{title}</h2>
        {note && <p className="text-xs text-muted">{note}</p>}
      </div>
      {children}
    </Card>
  );
}

interface Props {
  data: Overview;
  range: RangeValue;
}

function Kpis({ data, range }: Props) {
  const order = (status: Status) => ({ value: data.status_counts[status] ?? 0, unit: "order", to: listUrl("/mo-readiness", range, { status }) });
  const material = (action: keyof Overview["material_counts"]) => ({ value: data.material_counts[action], unit: "material", to: listUrl("/shortages", range, { action }) });
  const items: { label: string; icon: LucideIcon; color: string; value: number; unit: string; to: string }[] = [
    { label: "Ready now", icon: CircleCheck, color: "text-success", ...order("ready_now") },
    { label: "Uncovered shortage", icon: CircleX, color: "text-danger", ...order("uncovered_shortage") },
    { label: "Purchase required", icon: ShoppingCart, color: "text-danger", ...material("purchase") },
    { label: "Expedite delivery", icon: Zap, color: "text-covered", ...material("expedite") },
    { label: "Late delivery", icon: Clock, color: "text-warning", ...material("late") },
    { label: "QC hold review", icon: ShieldQuestion, color: "text-neutral", ...material("qc_review") },
  ];
  return (
    <ul aria-label="Key figures" className="grid h-full grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-3 xl:grid-cols-6">
      {items.map(({ icon: Icon, ...k }) => (
        <li key={k.label}>
          <Link to={k.to} className="block h-full bg-surface px-4 py-2.5 -outline-offset-2 hover:bg-surface-2">
            <span className="flex items-center gap-1.5 text-[13px] text-muted"><Icon className={cn("size-3.5 shrink-0", k.color)} strokeWidth={2.25} aria-hidden />{k.label}</span>
            <span className="num text-[26px] font-semibold leading-8 tracking-[-0.03em]">{formatCount(k.value)}</span>{" "}
            <span className="text-xs text-muted">{k.value === 1 ? k.unit : `${k.unit}s`}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

interface TodoProps {
  label: string;
  hint?: string;
  step: string;
  color: string;
  count: number;
  to: string;
  className?: string;
}

function Todo({ label, hint, step, color, count, to, className }: TodoProps) {
  return (
    <li className="flex flex-1">
      <Link to={to} title={hint} className={cn("flex min-h-16 flex-1 items-center gap-3 px-4 py-2 -outline-offset-2 hover:bg-surface-2", className)}>
        <span aria-hidden className="h-9 w-1 shrink-0 rounded-full" style={{ background: count ? color : "var(--border)" }} />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium leading-[18px]">{label}</span>{" "}
          <span className="block text-xs leading-4 text-muted">{step}</span>
        </span>{" "}
        <span className={cn("num text-[17px] font-semibold", !count && "text-muted")}>{formatCount(count)}</span>
      </Link>
    </li>
  );
}

/** The open issues someone can act on today, each with the next step and the list behind its number. */
function ActionCenter({ data, range }: Props) {
  return (
    <Panel title="Action center" className="pb-0 xl:flex-1">
      <ul aria-label="Action center" className="-mx-4 flex flex-1 flex-col divide-y divide-border border-t border-border">
        {QUICK_FILTERS.map((f) => {
          if (!f.todo) return null;
          const count = f.count(data);
          const outside = f.snapshotMonth && range.first > 0;
          const step = outside ? "Counted in the snapshot month, outside this period" : count ? f.todo.step : "Nothing to do now";
          return <Todo key={f.label} label={f.label} hint={f.hint} step={step} color={f.todo.color} count={count} to={f.to(range)} />;
        })}
      </ul>
      {data.causes.length > 0 && (
        <>
          <h3 className="-mx-4 flex items-baseline justify-between gap-3 border-t border-border bg-surface-2 px-4 py-1.5 text-[13px] font-medium">Data issue orders, by cause <span className="num">{formatCount(data.status_counts.data_issue ?? 0)}</span></h3>
          <ul aria-label="Data issue orders, by cause" className="-mx-4 flex flex-col divide-y divide-border border-t border-border">
            {data.causes.map((c) => (
              <Todo key={c.key} className="min-h-12 py-1.5" label={c.label} step={c.next_step} color="var(--fill-issue)" count={c.count} to={listUrl("/mo-readiness", range, { status: "data_issue", cause: c.key })}
                hint={c.also_blocked ? `${formatCount(c.also_blocked)} of these orders also wait for material that is short or late` : undefined} />
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

const CRITICAL = 7;

function CriticalMaterials({ data, range }: Props) {
  const open = usePanel((s) => s.open);
  const top = data.critical.slice(0, CRITICAL);
  return (
    <Panel title="Critical materials" note="Most affected orders first, then the earliest requirement">
      <div className="-mx-2.5">
        <MiniTable
          bare
          caption="Critical materials"
          rows={top}
          rowKey={(c) => `${c.code} ${c.uom}`}
          empty="No material needs action in this period."
          columns={[
            { header: "Material", cell: (c) => <><LinkButton onClick={() => open({ kind: "material", code: c.code, uom: c.uom, range })}>{c.code}</LinkButton>{c.name && c.name !== c.code && <p className="max-w-44 truncate text-xs leading-4 text-muted 2xl:max-w-96" title={c.name}>{c.name}</p>}</> },
            {
              header: "Required action",
              cell: (c) => (
                <Link to={listUrl("/shortages", range, { search: c.code })} aria-label={`Shortage details for ${c.code}`} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded hover:underline">
                  <ActionBadge action={c.action} />{c.actions.length > 1 && <span className="text-xs text-muted" title={c.actions.slice(1).map((a) => ACTION_LABEL[a]).join(", ")}>+{c.actions.length - 1}</span>}
                </Link>
              ),
            },
            { header: "Quantity", right: true, cell: (c) => {
              if (c.quantity === null) return "—";
              const figure = c.figure ?? undefined;
              return (
                <>
                  {figure ? <QtyButton quiet value={c.quantity} label={`${ACTION_LABEL[c.action]} ${c.code}`} onClick={() => open({ kind: "material", code: c.code, uom: c.uom, range, figure })} /> : <QtyText value={c.quantity} />}{" "}
                  <span className="inline-block max-w-14 truncate align-bottom text-xs leading-5 text-muted 2xl:max-w-none" title={c.uom}>{c.uom}</span>
                </>
              );
            } },
            { header: "Orders", right: true, cell: (c) => formatCount(c.affected_count) },
            { header: "First needed", cell: (c) => <span className="num whitespace-nowrap">{formatDate(c.earliest_need)}</span> },
          ]}
        />
      </div>
      {data.materials_total > top.length && <Link className="link mt-2 w-fit text-[13px]" to={listUrl("/shortages", range, {})}>See all {formatCount(data.materials_total)} materials</Link>}
    </Panel>
  );
}

function Distribution({ data, range }: Props) {
  const rows = READINESS.map((s) => ({ ...s, count: data.status_counts[s.key] ?? 0 }));
  return (
    <Panel title="Readiness distribution" note={plural(data.orders_total, "order")}>
      <div aria-hidden className="mb-2 flex h-4 gap-0.5 overflow-hidden rounded">
        {rows.map((s) => s.count > 0 && <span key={s.key} className="min-w-1" style={{ flex: `${s.count} 0 0px`, background: STATUS_COLOR[s.key] }} />)}
      </div>
      <ul className="-mx-2">
        {rows.map((s) => (
          <li key={s.key}>
            <Link to={listUrl("/mo-readiness", range, { status: s.key })} className="flex items-center gap-2 rounded px-2 py-1 text-[13px] hover:bg-surface-2 pointer-coarse:py-2">
              <StatusIcon status={s.key} />
              <span className="flex-1">{s.label}</span>{" "}
              <span className="num font-semibold">{formatCount(s.count)}</span>{" "}
              <span className="num w-10 text-right text-xs text-muted">{shareText(data.orders_total ? (s.count / data.orders_total) * 100 : 0)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const SUPPLIERS = 8;

function Suppliers({ data, range }: Props) {
  const top = data.suppliers.slice(0, SUPPLIERS);
  const none = range.first > 0 ? "Overdue deliveries are counted in the snapshot month, which is not in this period." : "No overdue deliveries in this period.";
  return (
    <Panel title="Overdue suppliers" note="By waiting orders" className="xl:flex-1">
      {top.length === 0 ? <p className="text-[13px] text-muted">{none}</p> : (
        <ol className="-mx-2 flex flex-1 flex-col">
          {top.map((s) => (
            <li key={s.supplier} className="flex max-h-16 flex-1">
              <Link to={listUrl("/procurement", range, { action: "late", group: s.supplier, sort: MOST_ORDERS })} className="grid w-full content-center grid-cols-[minmax(0,1fr)_auto] gap-x-3 rounded px-2 py-0.5 text-[13px] hover:bg-surface-2">
                <span className="truncate" title={s.supplier}>{s.supplier}</span>{" "}
                <span className="num font-semibold" title={`${plural(s.orders, "order")} waiting`}>{formatCount(s.orders)}</span>{" "}
                <span className="num col-span-2 text-xs text-muted">{plural(s.receipts, "late receipt")}, up to {plural(s.max_days, "day")}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      {data.supplier_count > top.length && <Link className="link mt-1.5 w-fit text-[13px]" to={listUrl("/procurement", range, { action: "late", sort: MOST_ORDERS })}>See all {formatCount(data.supplier_count)} suppliers</Link>}
    </Panel>
  );
}

function Exposure({ data, range }: Props) {
  const cell = (origin: string, action: "late" | "expedite", count: number) => <Link className="link" to={listUrl("/procurement", range, { origin, action })} aria-label={`${origin}, ${action}: ${count}`}>{formatCount(count)}</Link>;
  return (
    <Panel title="Local and import exposure" note="Receipts to chase">
      <div className="-mx-2.5">
        <MiniTable
          bare
          caption="Receipts to chase by origin"
          rows={data.exposure}
          rowKey={(x) => x.origin}
          columns={[
            { header: "Origin", cell: (x) => <Link className="link" to={listUrl("/procurement", range, { origin: x.origin })}>{x.origin}</Link> },
            { header: "Late", right: true, cell: (x) => cell(x.origin, "late", x.late) },
            { header: "Expedite", right: true, cell: (x) => cell(x.origin, "expedite", x.expedite) },
          ]}
        />
      </div>
    </Panel>
  );
}

function MyFavorites() {
  const favorites = useFavorites().data ?? [];
  if (favorites.length === 0) return null;
  return (
    <Panel title="My favorites" note="Only you see these">
      <ul className="-mx-2 grid max-h-60 gap-x-4 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
        {favorites.map((f) => (
          <li key={f.id} className="flex min-w-0 items-center gap-2 rounded px-2 py-1 text-[13px] hover:bg-surface-2">
            {f.available ? <Link to={favoriteUrl(f)} className="link shrink-0">{f.label}</Link> : <span className="shrink-0">{f.label}</span>}
            <span className="min-w-0 flex-1 truncate text-xs text-muted" title={f.note}>{f.available ? f.note : "Not in the active data"}</span>
            {f.status && <StatusBadge status={f.status} />}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function OverviewPage() {
  const filters = useFilters();
  const chosen = rangeOf(filters);
  const range: RangeValue = { first: chosen.first, last: chosen.last, granularity: "month" };
  const query = useOverview(range);
  // After a failed refetch the old figures would stand above the error as if they were current.
  const data = query.isError ? undefined : query.data;
  const busy = query.isPlaceholderData ? { "aria-busy": true, className: "opacity-60" } : { className: undefined };

  return (
    <PageBody className="flex flex-1 flex-col gap-3">
      <div className="flex shrink-0 gap-3 max-xl:flex-col">
        <div {...busy} className={cn("min-w-0 flex-1 max-xl:order-last", busy.className)}>{data && <Kpis data={data} range={range} />}</div>
        <div className="flex flex-wrap items-center justify-center gap-2 xl:w-36 xl:flex-col xl:flex-nowrap xl:items-stretch xl:*:w-full max-xl:justify-start">
          <RangePicker range={chosen} filters={filters} granularity={false} />
          <div className="flex items-center gap-1 *:first:flex-1">
            <ExportButton report="shortages" title="Materials needing action" period={range} />
            {data && <About text={`${plural(data.materials_total, "material")} need${data.materials_total === 1 ? "s" : ""} action in this period. One material can need several actions, so the counts overlap.`} />}
          </div>
        </div>
      </div>
      {query.isPending ? <Spinner label="Calculating this period" /> : !data ? <PlanError error={query.error} onRetry={() => query.refetch()} /> : (
        <div {...busy} className={cn("flex flex-1 flex-col gap-3", busy.className)}>
          <div className="grid gap-3 lg:grid-cols-2 xl:flex-1 xl:grid-cols-[17rem_minmax(0,1fr)] min-[93rem]:grid-cols-[17rem_minmax(0,1fr)_18rem] min-[112.5rem]:grid-cols-[21rem_minmax(0,1fr)_22rem]">
            <div className="flex min-w-0 flex-col gap-3">
              <ActionCenter data={data} range={range} />
              <Exposure data={data} range={range} />
            </div>
            <div className="flex min-w-0 flex-col gap-3 lg:max-xl:order-first lg:max-xl:col-span-2">
              <CriticalMaterials data={data} range={range} />
              <Panel title="Monthly material readiness" note="Orders by Start month. Past or missing dates count in the snapshot month." className="xl:flex-1">
                <ReadinessChart months={data.months} />
              </Panel>
            </div>
            <div className="flex min-w-0 flex-col gap-3 xl:max-[93rem]:col-span-2 xl:max-[93rem]:grid xl:max-[93rem]:grid-cols-2">
              <Distribution data={data} range={range} />
              <Suppliers data={data} range={range} />
            </div>
          </div>
          <MyFavorites />
        </div>
      )}
    </PageBody>
  );
}
