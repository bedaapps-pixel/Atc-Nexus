import { useState } from "react";
import { Link } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Pager } from "@/components/ui/data-grid";
import { Spinner } from "@/components/ui/states";
import { formatDate, formatQty } from "@/lib/format";
import { type DemandRow, type Lot, type MaterialDetail, type Paged, type PeriodCell, type RangeValue, type Source, usePlan } from "./api";
import type { PanelEntry } from "./panel";
import { LinkButton, MiniTable, PlanError, QtyButton, QtyText, Section, Stats, StatusBadge } from "./parts";
import { ProjectionChart } from "./ProjectionChart";

export function sourceText(s: Source): string {
  if (s.kind === "stock") return `${formatQty(s.qty)} from opening stock`;
  const where = [s.receipt?.po, s.receipt?.transfer].filter(Boolean).join(" / ") || "a receipt";
  return s.kind === "overdue" ? `${formatQty(s.qty)} from ${where}, overdue and unconfirmed` : `${formatQty(s.qty)} from ${where}, usable ${formatDate(s.usable)}`;
}

export function Notes({ items, title }: { items: string[]; title: string }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-3 rounded-lg border border-data-issue/30 bg-data-issue/10 px-3 py-2 text-sm">
      <p className="font-medium">{title}</p>
      <ul className="mt-1 list-disc pl-5">{items.map((i) => <li key={i}>{i}</li>)}</ul>
    </div>
  );
}

/** Everything known about one material and unit: projection, demand in FIFO order, receipts and their allocation. */
export function MaterialView({ code, uom, range, go }: { code: string; uom: string; range: RangeValue; go: (entry: PanelEntry) => void }) {
  const [page, setPage] = useState(1);
  const key = { code, uom };
  const detail = usePlan<MaterialDetail>("material", { ...key, ...range });
  const demand = usePlan<Paged<DemandRow>>("material/demand", { ...key, page, page_size: 50 });
  if (detail.isPending) return <Spinner />;
  if (detail.isError) return <PlanError error={detail.error} onRetry={() => detail.refetch()} />;
  const m = detail.data;
  const explain = (start: string) => go({ kind: "period", code, uom, start, range });

  return (
    <div>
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
          { label: "Available opening", value: formatQty(m.opening) },
          { label: "Total demand", value: formatQty(m.demand_total) },
          { label: "Incoming", value: formatQty(m.incoming) },
          { label: "Of which overdue", value: formatQty(m.incoming_conditional) },
          { label: "Uncovered", value: m.status === "ok" ? <QtyText value={m.uncovered} tone="shortage" /> : formatQty(null) },
        ]}
      />
      <Notes title="Availability is unknown" items={m.status === "ok" ? [] : m.reasons} />
      <Notes title="Verify supply" items={m.supply_flags} />
      {m.supply_flags.length > 0 && <p className="num mt-1 text-xs text-muted">Transfers {formatQty(m.incoming)}, inventory Incoming control {formatQty(m.incoming_control)}</p>}
      {m.status === "ok" && m.reasons.length > 0 && <Notes title="Notes" items={m.reasons} />}

      <Section title="Projection" note="Balances carry forward and include earlier commitments.">
        <ProjectionChart headers={m.period_headers} periods={m.periods} uom={uom} />
        <div className="mt-3">
          <MiniTable<PeriodCell>
            caption="Projection by period"
            rows={m.periods}
            rowKey={(p) => p.start}
            columns={[
              { header: "Period", cell: (p) => <LinkButton onClick={() => explain(p.start)}>{m.period_headers.find((h) => h.start === p.start)?.label}</LinkButton> },
              { header: "Opening", right: true, cell: (p) => <QtyText value={p.opening} /> },
              { header: "Demand", right: true, cell: (p) => <QtyText value={p.demand} /> },
              { header: "Confirmed in", right: true, cell: (p) => <QtyText value={p.incoming_dated} /> },
              { header: "Conditional in", right: true, cell: (p) => <QtyText value={p.incoming_conditional} /> },
              { header: "Shortage", right: true, cell: (p) => <QtyText value={p.shortage} tone="shortage" /> },
              { header: "Balance", right: true, cell: (p) => <QtyButton value={p.closing} label={`Balance ${p.start}`} onClick={() => explain(p.start)} /> },
            ]}
          />
        </div>
      </Section>

      <Section title="Demand and allocation" note="In allocation order: earlier Start dates and lower order numbers are served first.">
        {demand.isPending ? <Spinner /> : demand.isError ? <PlanError error={demand.error} onRetry={() => demand.refetch()} /> : (
          <>
            <MiniTable<DemandRow>
              caption="Demand and allocation"
              rows={demand.data.results}
              rowKey={(d) => d.id}
              empty="No planned demand for this material."
              columns={[
                { header: "#", right: true, cell: (d) => d.fifo_rank },
                { header: "Order", cell: (d) => <LinkButton onClick={() => go({ kind: "order", ref: d.order_ref, range })}>{d.order_ref}</LinkButton> },
                { header: "SEC Item", cell: (d) => d.sec_item ?? "—" },
                { header: "Product", cell: (d) => <span className="block min-w-40">{d.product}</span> },
                { header: "Start", cell: (d) => <span className="num whitespace-nowrap">{formatDate(d.start)}</span> },
                { header: "Required", right: true, cell: (d) => <QtyText value={d.required} /> },
                { header: "Stock", right: true, cell: (d) => <QtyText value={d.stock} /> },
                { header: "Incoming", right: true, cell: (d) => <QtyText value={d.dated === null || d.overdue === null ? null : String(Number(d.dated) + Number(d.overdue))} /> },
                { header: "Gap at start", right: true, cell: (d) => <QtyText value={d.gap_at_start} tone="shortage" /> },
                { header: "Uncovered", right: true, cell: (d) => <QtyText value={d.uncovered} tone="shortage" /> },
                { header: "Status", cell: (d) => <StatusBadge status={d.status} /> },
                { header: "Supplied by", cell: (d) => <ul className="min-w-56 text-xs text-muted">{d.sources.map((s, i) => <li key={i}>{sourceText(s)}</li>)}</ul> },
              ]}
            />
            {demand.data.count > 50 && <Pager page={page} count={demand.data.count} pageSize={50} noun="lines" onPage={setPage} />}
          </>
        )}
      </Section>

      <Section title="Incoming receipts" note="Overdue receipts count as conditional supply until a delivery date is confirmed.">
        <MiniTable<Lot>
          caption="Incoming receipts"
          rows={m.receipts}
          rowKey={(r) => r.id}
          empty="No open receipts for this material."
          columns={[
            { header: "Purchase order", cell: (r) => (r.po ? <Link className="text-primary hover:underline" to={`/explorer?search=${encodeURIComponent(r.po)}`}>{r.po}</Link> : "—") },
            { header: "Supplier", cell: (r) => r.supplier ?? "—" },
            { header: "Transfer", cell: (r) => r.transfer },
            { header: "Scheduled", cell: (r) => <span className="num whitespace-nowrap">{formatDate(r.scheduled)}</span> },
            { header: "Usable", cell: (r) => (r.overdue ? <Badge tone="warning">Overdue</Badge> : <span className="num whitespace-nowrap">{formatDate(r.usable)}</span>) },
            { header: "Open", right: true, cell: (r) => <QtyText value={r.open_qty} /> },
            { header: "Allocated", right: true, cell: (r) => <QtyText value={r.allocated} /> },
            { header: "Remaining", right: true, cell: (r) => <QtyText value={r.remaining} /> },
            { header: "Affected orders", cell: (r) => <OrderLinks refs={r.affected_orders.map((o) => o.ref)} onOpen={(ref) => go({ kind: "order", ref, range })} /> },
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
    </div>
  );
}

export function OrderLinks({ refs, onOpen }: { refs: string[]; onOpen: (ref: string) => void }) {
  const [all, setAll] = useState(false);
  if (refs.length === 0) return <span className="text-muted">—</span>;
  const shown = all ? refs : refs.slice(0, 5);
  return (
    <span className="flex flex-wrap gap-x-2">
      {shown.map((r) => <LinkButton key={r} onClick={() => onOpen(r)}>{r}</LinkButton>)}
      {refs.length > shown.length && <button type="button" className="text-muted underline" onClick={() => setAll(true)}>{refs.length - shown.length} more</button>}
    </span>
  );
}
