import { useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Pager } from "@/components/ui/data-grid";
import { Spinner } from "@/components/ui/states";
import { formatDate, formatQty } from "@/lib/format";
import { type DemandRow, type Lot, type MaterialDetail, type Paged, type PlanPeriod, type Qty, type RangeValue, receiptName, type Source, usePlan } from "./api";
import { materialSum } from "./materialSums";
import type { MaterialFigure, MaterialSection, PanelEntry, PeriodMeasure } from "./panel";
import { BalanceButton, LinkButton, MiniTable, OrderLinks, PlanError, QtyButton, QtyText, ReceiptsLink, Section, SECTION_ROOM, Stats, StatusBadge, SupplyBadge, UsableDate } from "./parts";
import { ProjectionChart } from "./ProjectionChart";
import { Sum } from "./Sum";

export function sourceText(s: Source): string {
  if (s.kind === "stock") return `${formatQty(s.qty)} from opening stock`;
  const where = receiptName(s.receipt);
  return s.kind === "overdue" ? `${formatQty(s.qty)} from ${where}, overdue and unconfirmed` : `${formatQty(s.qty)} from ${where}, usable ${formatDate(s.usable)}`;
}

export function Notes({ items, title, step }: { items: string[]; title: string; step?: string | null }) {
  if (items.length === 0 && !step) return null;
  return (
    <div className="mt-3 rounded-lg border border-data-issue/30 bg-data-issue/10 px-3 py-2 text-sm">
      <p className="font-medium">{title}</p>
      {items.length > 0 && <ul className="mt-1 list-disc pl-5">{items.map((i) => <li key={i}>{i}</li>)}</ul>}
      {step && <p className="mt-1">Next step: {step}.</p>}
    </div>
  );
}

const SECTIONS: { id: MaterialSection; label: string }[] = [
  { id: "summary", label: "Summary" },
  { id: "projection", label: "Projection" },
  { id: "demand", label: "Demand" },
  { id: "incoming", label: "Incoming" },
  { id: "allocation", label: "Allocation" },
];
const DEMAND_PAGE = 50;

/** One supply of the material, and the orders that take it. */
interface Supply {
  key: string;
  name: React.ReactNode;
  kind: React.ReactNode;
  quantity: Qty;
  allocated: Qty;
  left: Qty;
  orders: { ref: string; qty: string }[] | null;
}

interface MaterialProps {
  code: string;
  uom: string;
  range: RangeValue;
  /** Opens with the sum of this total. */
  figure?: MaterialFigure;
  /** Changes each time the panel is asked for a total, also the same one again. */
  visit?: number;
  go: (entry: PanelEntry) => void;
}

/** Everything known about one material and unit: stock, projection, demand in FIFO order, receipts, and which supply goes to which order. */
export function MaterialView({ code, uom, range, figure: asked, visit, go }: MaterialProps) {
  const [figure, setFigure] = useState(asked);
  const [seen, setSeen] = useState(visit);
  if (seen !== visit) {
    setSeen(visit);
    setFigure(asked);
  }
  const [page, setPage] = useState(1);
  const root = useRef<HTMLDivElement>(null);
  const key = { code, uom };
  const detail = usePlan<MaterialDetail>("material", { ...key, ...range });
  const demand = usePlan<Paged<DemandRow>>("material/demand", { ...key, page, page_size: DEMAND_PAGE });
  const show = (id: string) => root.current?.querySelector(`[data-section=${id}]`)?.scrollIntoView?.({ block: "start" });
  if (detail.isPending) return <Spinner />;
  if (detail.isError) return <PlanError error={detail.error} onRetry={() => detail.refetch()} />;
  const m = detail.data;
  const known = m.status === "ok";
  const explain = (start: string, measure?: PeriodMeasure) => go({ kind: "period", code, uom, start, range, measure });
  const total = (key: MaterialFigure, label: string, value: Qty, tone?: "shortage") => ({
    label,
    value: <QtyButton quiet value={value} tone={tone} label={label} expanded={figure === key} onClick={() => setFigure(figure === key ? undefined : key)} />,
  });
  const sum = figure && materialSum(m, figure);
  const measured = (header: string, measure: PeriodMeasure & keyof PlanPeriod, tone?: "shortage") => ({
    header, right: true, cell: (p: PlanPeriod) => <QtyButton quiet value={p[measure]} tone={tone} label={`${header} ${p.start}`} onClick={() => explain(p.start, measure)} />,
  });
  const openOrder = (ref: string) => go({ kind: "order", ref, range });
  // The orders served from stock are known here only when the whole demand list is on one page.
  const fromStock = demand.data && demand.data.count <= DEMAND_PAGE
    ? demand.data.results.filter((d) => Number(d.stock) > 0).map((d) => ({ ref: d.order_ref, qty: d.stock! }))
    : null;
  const supplies: Supply[] = [
    { key: "stock", name: "Available stock", kind: <Badge>In stock</Badge>, quantity: m.opening, allocated: m.allocated_stock, left: m.stock_left, orders: fromStock },
    ...m.receipts.map((r) => ({ key: r.id, name: <><ReceiptsLink by="po" value={r.po} range={range} go={go} /><p className="text-xs text-muted">{r.transfer}</p></>, kind: <SupplyBadge overdue={r.overdue} />, quantity: r.open_qty, allocated: r.allocated, left: r.remaining, orders: r.affected_orders })),
  ];

  return (
    <div ref={root} className="@container">
      <nav aria-label="Sections" className="sticky top-[var(--sticky-top)] z-[2] -mx-5 -mt-4 mb-4 flex gap-1 overflow-x-auto border-b border-border bg-surface px-3">
        {SECTIONS.map((s) => <button key={s.id} type="button" onClick={() => show(s.id)} className="h-9 shrink-0 rounded px-2 text-[13px] text-muted -outline-offset-2 hover:bg-surface-2 hover:text-text pointer-coarse:h-10">{s.label}</button>)}
      </nav>
      <section data-section="summary" className={SECTION_ROOM}>
        <p className="text-sm">{m.name || "No description"}</p>
        <div className="mb-3 mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <span>{m.category || "No category"}</span>
          {m.stock_only && <Badge>Stock only</Badge>}
          {m.excluded && <Badge>Globally excluded</Badge>}
        </div>
        <Stats
          items={[
            { label: "On hand", value: formatQty(m.on_hand) },
            { label: "QC hold", value: formatQty(m.hold) },
            total("opening", "Available opening", m.opening),
            total("allocated", "Allocated stock", m.allocated_stock),
            total("demand", "Total demand", m.demand_total),
            total("incoming", "Incoming", m.incoming),
            total("conditional", "Overdue, not confirmed", m.incoming_conditional),
            total("uncovered", "Uncovered", known ? m.uncovered : null, "shortage"),
          ]}
        />
        {sum && (
          <div className="mt-2 rounded-lg bg-surface-2 px-3 py-1">
            <Sum caption={`${sum.steps.at(-1)!.label} calculation`} steps={sum.steps} uom={uom} />
            {sum.rows && <LinkButton className="mb-1.5 text-[13px]" onClick={() => show(sum.rows!)}>See the rows behind it</LinkButton>}
          </div>
        )}
        {m.stock_rows.length > 0 && (
          <p className="num mt-2 text-xs text-muted">Available opening is on hand less QC hold. From the workbooks: {m.stock_rows.map((r) => `${r.kind === "stock" ? "stock" : "HM01 hold"} row ${r.row}, ${formatQty(r.on_hand)}`).join("; ")}.</p>
        )}
        <Notes title="Availability is unknown" items={known ? [] : m.reasons} />
        <Notes title="Verify supply" items={m.supply_flags} />
        {m.supply_flags.length > 0 && <p className="num mt-1 text-xs text-muted">Transfers {formatQty(m.incoming)}, inventory Incoming control {formatQty(m.incoming_control)}</p>}
        {known && m.reasons.length > 0 && <Notes title="Notes" items={m.reasons} />}
      </section>

      <Section id="projection" title="Projection" note="Balances carry forward and include earlier commitments. Select a balance to see how it was made.">
        <div className="grid items-start gap-3 *:min-w-0 @5xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <ProjectionChart headers={m.period_headers} periods={m.periods} uom={uom} />
          <MiniTable<PlanPeriod>
            caption="Projection by period"
            rows={m.periods}
            rowKey={(p) => p.start}
            columns={[
              { header: "Period", cell: (p) => <LinkButton onClick={() => explain(p.start)}>{m.period_headers.find((h) => h.start === p.start)?.label}</LinkButton> },
              measured("Opening", "opening"),
              measured("Demand", "demand"),
              measured("Confirmed", "incoming_dated"),
              measured("Not confirmed", "incoming_conditional"),
              measured("Shortage", "shortage", "shortage"),
              { header: "Balance", right: true, cell: (p) => <BalanceButton quiet value={p.closing} state={p.state} previous={m.periods[m.periods.indexOf(p) - 1]?.state} label={`Balance ${p.start}`} onClick={() => explain(p.start)} /> },
            ]}
          />
        </div>
      </Section>

      <Section id="demand" title="Demand" note="In allocation order: earlier Start dates and lower order numbers are served first.">
        {demand.isPending ? <Spinner /> : demand.isError ? <PlanError error={demand.error} onRetry={() => demand.refetch()} /> : (
          <>
            <MiniTable<DemandRow>
              caption="Demand"
              rows={demand.data.results}
              rowKey={(d) => d.id}
              empty="No planned demand for this material."
              columns={[
                { header: "Order", cell: (d) => <LinkButton className="whitespace-nowrap" onClick={() => openOrder(d.order_ref)}>{d.order_ref}</LinkButton> },
                { header: "Start", cell: (d) => <span className="num whitespace-nowrap">{formatDate(d.start)}</span> },
                { header: "Required", right: true, cell: (d) => <QtyText value={d.required} /> },
                { header: "Stock", right: true, cell: (d) => <QtyText value={d.stock} /> },
                { header: "Confirmed", right: true, cell: (d) => <QtyText value={d.dated} /> },
                { header: "Conditional", right: true, cell: (d) => <QtyText value={d.overdue} /> },
                { header: "Gap at start", right: true, cell: (d) => <QtyText value={d.gap_at_start} tone="shortage" /> },
                { header: "Uncovered", right: true, cell: (d) => <QtyText value={d.uncovered} tone="shortage" /> },
                { header: "Status", cell: (d) => <StatusBadge status={d.status} /> },
                { header: "Supplied by", cell: (d) => <ul className="min-w-56 text-xs text-muted">{d.sources.map((s, i) => <li key={i}>{sourceText(s)}</li>)}</ul> },
                { header: "SEC Item", cell: (d) => d.sec_item ?? "—" },
                { header: "Product", cell: (d) => <span className="block w-72 truncate" title={d.product}>{d.product}</span> },
                { header: "Queue", right: true, cell: (d) => d.fifo_rank },
              ]}
            />
            {demand.data.count > DEMAND_PAGE && <Pager page={page} count={demand.data.count} pageSize={DEMAND_PAGE} noun="lines" onPage={setPage} />}
          </>
        )}
      </Section>

      <Section id="incoming" title="Incoming receipts" note="Overdue receipts count as conditional supply until a delivery date is confirmed.">
        <MiniTable<Lot>
          caption="Incoming receipts"
          rows={m.receipts}
          rowKey={(r) => r.id}
          empty="No open receipts for this material."
          columns={[
            { header: "Purchase order", cell: (r) => <ReceiptsLink by="po" value={r.po} range={range} go={go} /> },
            { header: "Supply", cell: (r) => <SupplyBadge overdue={r.overdue} /> },
            { header: "Open", right: true, cell: (r) => <QtyText value={r.open_qty} /> },
            { header: "Scheduled", cell: (r) => <span className="num whitespace-nowrap">{formatDate(r.scheduled)}</span> },
            { header: "Usable", cell: (r) => <UsableDate receipt={r} /> },
            { header: "Supplier", cell: (r) => <ReceiptsLink by="supplier" value={r.supplier} range={range} go={go} /> },
            { header: "Transfer", cell: (r) => r.transfer },
          ]}
        />
      </Section>
      {m.other_receipts.length > 0 && (
        <Section title="Receipts not used in planning" note="Listed because they name this material but cannot be planned as they are.">
          <MiniTable
            caption="Receipts not used in planning"
            rows={m.other_receipts}
            rowKey={(r) => r.id}
            columns={[
              { header: "Purchase order", cell: (r) => r.po ?? "—" },
              { header: "Transfer", cell: (r) => r.transfer },
              { header: "Status", cell: (r) => r.status ?? "—" },
              { header: "Scheduled", cell: (r) => formatDate(r.scheduled) },
              { header: "Open", right: true, cell: (r) => <QtyText value={r.open_qty} /> },
            ]}
          />
        </Section>
      )}

      <Section id="allocation" title="Allocation" note="Which orders take each supply, with the quantity they take.">
        <MiniTable<Supply>
          caption="Allocation"
          rows={supplies}
          rowKey={(s) => s.key}
          columns={[
            { header: "Supply", cell: (s) => <span className="whitespace-nowrap">{s.name}</span> },
            { header: "Kind", cell: (s) => s.kind },
            { header: "Quantity", right: true, cell: (s) => <QtyText value={s.quantity} /> },
            { header: "Allocated", right: true, cell: (s) => <QtyText value={s.allocated} /> },
            { header: "Left", right: true, cell: (s) => <QtyText value={s.left} /> },
          ]}
          detail={(s) => (s.orders === null
            ? Number(s.allocated) > 0 && "The orders that take stock are listed under Demand."
            : s.orders.length > 0 && <OrderLinks orders={s.orders} onOpen={openOrder} />)}
        />
      </Section>
    </div>
  );
}
