import { Link } from "react-router";
import { Card, Loading } from "@/components/ui/states";
import { ACTION_LABEL, formatCount, READINESS } from "@/features/datacenter/api";
import { favoriteUrl, useFavorites } from "@/features/favorites/api";
import { MOST_ORDERS, rangeOf, type RangeValue, useFilters } from "@/features/planning/api";
import { Explain } from "@/features/planning/Explain";
import { ACTION_MEANING, CAUSE_MEANING, type Meaning, ORDER_MEANING, STATUS_MEANING, SUPPLIER_ORDERS } from "@/features/planning/meanings";
import { usePanel } from "@/features/planning/panel";
import { ActionBadge, LinkButton, MiniTable, PlanError, QtyButton, QtyText, RangePicker, StatusBadge, StatusIcon } from "@/features/planning/parts";
import { ExportButton } from "@/features/reports/ExportButton";
import { About, PageBody } from "@/layout/Page";
import { formatDate, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listUrl, type Overview, useOverview } from "./api";
import { STATUS_COLOR } from "./colors";
import { QC_REVIEW, QUICK_FILTERS } from "./quickFilters";
import { ReadinessChart } from "./ReadinessChart";

/** Never rounds a few orders to 0% or almost all of them to 100%. */
function shareText(share: number): string {
  if (share > 0 && share < 1) return "<1%";
  if (share > 99 && share < 100) return ">99%";
  return `${Math.round(share)}%`;
}

function Panel({ title, note, meaning, children, className }: { title: string; note?: string; meaning?: Meaning; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn("flex min-w-0 flex-col px-4 py-3", className)}>
      <div className="hd-fig mb-2 flex flex-wrap items-center justify-between gap-x-4 px-0">
        <span className="flex items-center gap-1"><h2 className="text-sm font-semibold">{title}</h2>{meaning && <Explain label={title} {...meaning} />}</span>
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

/** A later period has only the overdue receipts its orders count on, so its 0 does not mean that nothing is overdue. */
const nextStep = (step: string, count: number, overdue: boolean | undefined, range: RangeValue) =>
  count ? step : overdue && range.first > 0 ? "None that orders in this period count on" : "Nothing to do now";

const STEPS: { label: string; step: string; unit: string; count: (o: Overview) => number; path: string; query: Record<string, string>; meaning: Meaning; overdue?: boolean }[] = [
  { label: "Late delivery", step: "Get a new date for what is overdue", unit: "material", count: (o) => o.material_counts.late, path: "/shortages", query: { action: "late" }, meaning: ACTION_MEANING.late, overdue: true },
  { label: "Purchase required", step: "Buy what neither stock nor deliveries cover", unit: "material", count: (o) => o.material_counts.purchase, path: "/shortages", query: { action: "purchase" }, meaning: ACTION_MEANING.purchase },
  { label: "Expedite delivery", step: "Ask for an earlier delivery", unit: "material", count: (o) => o.material_counts.expedite, path: "/shortages", query: { action: "expedite" }, meaning: ACTION_MEANING.expedite },
  { label: "One blocking material", step: "Clear the only material each order waits for", unit: "order", count: (o) => o.one_blocker, path: "/mo-readiness", query: { one_blocker: "1" }, meaning: ORDER_MEANING.one_blocker },
];

/** The day's work in order. The first step with something to do is marked. */
function Steps({ data, range }: Props) {
  const steps = STEPS.map((s) => ({ ...s, value: s.count(data) }));
  const first = steps.find((s) => s.value > 0);
  return (
    <ol aria-label="What to do first" className="hd-steps h-full max-sm:grid-cols-2">
      {steps.map((s, i) => (
        <li key={s.label} aria-current={s === first ? "step" : undefined} className="hd-fig relative block p-0">
          <Link to={listUrl(s.path, range, s.query)} className="flex size-full flex-col rounded-[inherit] px-4 py-3 hover:bg-text/3">
            <span className="flex items-center justify-between gap-2 text-[13px] font-medium">
              <span><span className="num text-muted" aria-hidden>{i + 1}. </span>{s.label}</span>{" "}
              {s === first && <span className="whitespace-nowrap text-xs text-warning max-sm:hidden">Start here</span>}
            </span>{" "}
            <span className={cn("num text-[26px] font-semibold leading-8 tracking-[-0.03em]", !s.value && "text-muted")}>
              {formatCount(s.value)}{" "}
              <span className="text-xs font-normal tracking-normal text-muted">{s.value === 1 ? s.unit : `${s.unit}s`}</span>
            </span>{" "}
            <span className="pr-6 text-xs text-muted">{nextStep(s.step, s.value, s.overdue, range)}</span>
          </Link>
          <Explain label={s.label} {...s.meaning} className="absolute bottom-2 right-2" />
        </li>
      ))}
    </ol>
  );
}

/** How many orders can start, and what holds the others. */
function Readiness({ data, range }: Props) {
  const rows = READINESS.map((s) => ({ ...s, count: data.status_counts[s.key] ?? 0, to: listUrl("/mo-readiness", range, { status: s.key }) }));
  const share = (count: number) => shareText(data.orders_total ? (count / data.orders_total) * 100 : 0);
  return (
    <Card className="px-4 py-3">
      <ul aria-label="Orders by readiness" className="flex flex-wrap items-baseline gap-x-1 gap-y-1 text-[13px] print:gap-x-6">
        {rows.map((s) => (
          <li key={s.key} className={cn("hd-fig flex items-center gap-0.5 px-0", s.key === "ready_now" && "flex-1 whitespace-nowrap text-sm max-[93rem]:basis-full")}>
            <Link to={s.to} className="inline-flex items-center gap-1.5 rounded hover:underline pointer-coarse:min-h-8">
              <StatusIcon status={s.key} />
              {s.key === "ready_now"
                ? <span><b className="num font-semibold">{formatCount(s.count)}</b> of {plural(data.orders_total, "order")} ready now</span>
                : <span>{s.label} <b className="num font-semibold">{formatCount(s.count)}</b></span>}{" "}
              <span className="num text-xs text-muted">{share(s.count)}</span>
            </Link>
            <Explain label={s.label} {...STATUS_MEANING[s.key]} />
          </li>
        ))}
      </ul>
      <div aria-hidden className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded">
        {rows.map((s) => s.count > 0 && <span key={s.key} className="min-w-1" style={{ flex: `${s.count} 0 0px`, background: STATUS_COLOR[s.key] }} />)}
      </div>
    </Card>
  );
}

interface TodoProps {
  label: string;
  step: string;
  color: string;
  meaning: Meaning;
  note?: string;
  count: number;
  to: string;
}

function Todo({ label, step, color, meaning, note, count, to }: TodoProps) {
  return (
    <li className="hd-fig relative flex flex-1 px-0">
      <Link to={to} className="flex min-h-13 min-w-0 flex-1 items-center gap-3 py-1.5 pl-4 pr-9 -outline-offset-2 hover:bg-surface-2">
        <span aria-hidden className="h-8 w-1 shrink-0 rounded-full" style={{ background: count ? color : "var(--border)" }} />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium leading-[18px]">{label}</span>{" "}
          <span className="block text-xs leading-4 text-muted">{step}</span>
        </span>{" "}
        <span className={cn("num text-[17px] font-semibold", !count && "text-muted")}>{formatCount(count)}</span>
      </Link>
      <Explain label={label} {...meaning} note={note} className="absolute inset-y-0 right-1.5 my-auto" />
    </li>
  );
}

/** What else is open, each with the next step and the list behind its number. */
function FollowUp({ data, range }: Props) {
  return (
    <Panel title="Also to follow up" className="pb-0">
      <ul aria-label="Also to follow up" className="-mx-4 flex flex-1 flex-col divide-y divide-border border-t border-border">
        {[...QUICK_FILTERS, QC_REVIEW].map((f) => {
          if (!f.todo) return null;
          const count = f.count(data);
          return <Todo key={f.label} label={f.label} step={nextStep(f.todo.step, count, f.overdue, range)} color={f.todo.color} meaning={f.todo.meaning} count={count} to={f.to(range)} />;
        })}
      </ul>
      {data.causes.length > 0 && (
        <>
          <h3 className="-mx-4 border-t border-border bg-surface-2 px-4 py-1.5 text-[13px] font-medium">Data issue orders, by cause</h3>
          <ul aria-label="Data issue orders, by cause" className="-mx-4 flex flex-1 flex-col divide-y divide-border border-t border-border">
            {data.causes.map((c) => (
              <Todo key={c.key} label={c.label} step={c.next_step} color="var(--fill-issue)" count={c.count} to={listUrl("/mo-readiness", range, { status: "data_issue", cause: c.key })}
                meaning={CAUSE_MEANING[c.key] ?? { counts: c.next_step }}
                note={c.also_blocked ? `${formatCount(c.also_blocked)} of these orders also wait for material that is short or late.` : undefined} />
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

const SUPPLIERS = 8;

function Suppliers({ data, range }: Props) {
  const top = data.suppliers.slice(0, SUPPLIERS);
  const none = range.first > 0 ? "No order in this period counts on an overdue delivery." : "No overdue deliveries in this period.";
  const chase = (origin: string, action: "late" | "expedite", count: number) => <Link className="link" to={listUrl("/procurement", range, { origin, action })} aria-label={`${origin}, ${action}: ${count}`}>{formatCount(count)}</Link>;
  return (
    <Panel title="Overdue suppliers" note="By waiting orders" meaning={SUPPLIER_ORDERS} className="@container h-full">
      {top.length === 0 ? <p className="text-[13px] text-muted">{none}</p> : (
        <ol className="-mx-2 grid flex-1 auto-rows-fr @2xl:grid-cols-2 @5xl:grid-cols-4">
          {top.map((s) => (
            <li key={s.supplier} className="flex">
              <Link to={listUrl("/procurement", range, { action: "late", group: s.supplier, sort: MOST_ORDERS })} className="grid w-full content-center grid-cols-[minmax(0,1fr)_auto] gap-x-3 rounded px-2 py-1 text-[13px] hover:bg-surface-2">
                <span className="truncate" title={s.supplier}>{s.supplier}</span>{" "}
                <span className="num font-semibold" title={`${plural(s.orders, "order")} waiting`}>{formatCount(s.orders)}</span>{" "}
                <span className="num col-span-2 text-xs text-muted">{plural(s.receipts, "late receipt")}, up to {plural(s.max_days, "day")}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      {data.supplier_count > top.length && <Link className="link mt-1.5 w-fit text-[13px]" to={listUrl("/procurement", range, { action: "late", sort: MOST_ORDERS })}>See all {formatCount(data.supplier_count)} suppliers</Link>}
      <ul aria-label="Receipts to chase by origin" className="-mx-4 mt-3 flex flex-wrap gap-x-6 gap-y-1 border-t border-border px-4 pt-2 text-[13px]">
        {data.exposure.map((x) => (
          <li key={x.origin} className="num">
            <Link className="link" to={listUrl("/procurement", range, { origin: x.origin })}>{x.origin}</Link>{" "}
            {chase(x.origin, "late", x.late)} late, {chase(x.origin, "expedite", x.expedite)} to expedite
          </li>
        ))}
      </ul>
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
        <div {...busy} className={cn("min-w-0 flex-1 max-xl:order-last", busy.className)}>{data && <Steps data={data} range={range} />}</div>
        <div className="flex flex-wrap items-center justify-center gap-2 xl:w-36 xl:flex-col xl:flex-nowrap xl:items-stretch xl:*:w-full max-xl:justify-start">
          <RangePicker range={chosen} filters={filters} granularity={false} />
          <div className="flex items-center gap-1 *:first:flex-1">
            <ExportButton report="shortages" title="Materials needing action" period={range} />
            {data && <About text={`${plural(data.materials_total, "material")} need${data.materials_total === 1 ? "s" : ""} action in this period. One material can need several actions, so the counts overlap.`} />}
          </div>
        </div>
      </div>
      {query.isPending ? <Loading label="Calculating this period" /> : !data ? <PlanError error={query.error} onRetry={() => query.refetch()} /> : (
        <div {...busy} className={cn("flex flex-1 flex-col gap-3", busy.className)}>
          <Readiness data={data} range={range} />
          <div className="grid gap-3 lg:grid-cols-2 xl:flex-1 xl:grid-cols-[minmax(0,1fr)_19rem] min-[93rem]:grid-cols-[minmax(0,1fr)_20rem_19rem] min-[112.5rem]:grid-cols-[minmax(0,1fr)_22rem_22rem]">
            <div className="flex min-w-0 flex-col gap-3 lg:max-xl:col-span-2">
              <CriticalMaterials data={data} range={range} />
              <Panel title="Monthly material readiness" note="Orders by Start month. Past or missing dates count in the snapshot month." className="flex-1">
                <ReadinessChart months={data.months} />
              </Panel>
            </div>
            <FollowUp data={data} range={range} />
            <div className="xl:max-[93rem]:col-span-2"><Suppliers data={data} range={range} /></div>
          </div>
          <MyFavorites />
        </div>
      )}
    </PageBody>
  );
}
