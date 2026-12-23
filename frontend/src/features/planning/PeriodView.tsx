import { Loading } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatQty } from "@/lib/format";
import { type PeriodExplanation, type RangeValue, receiptName, usePlan } from "./api";
import type { PanelEntry, PeriodMeasure } from "./panel";
import { LinkButton, MiniTable, PlanError, QtyButton, QtyText, Section, UsableDate } from "./parts";
import { openingSteps } from "./materialSums";
import { minus, Sum, type SumStep } from "./Sum";

export const MEASURE_NAME: Record<PeriodMeasure, string> = { opening: "Opening balance", demand: "Demand", incoming: "Incoming", incoming_dated: "Confirmed incoming", incoming_conditional: "Conditional incoming", shortage: "Shortage", closing: "Balance" };

function stepsFor(e: PeriodExplanation, measure: PeriodMeasure): SumStep[] {
  const opening: SumStep[] = e.first_period ? openingSteps(e) : [{ label: "Balance carried in", value: e.opening, strong: true }];
  const confirmed: SumStep = { label: "Confirmed incoming", value: e.incoming_dated, sign: "+" };
  const conditional: SumStep = { label: "Conditional incoming (overdue, not confirmed)", value: e.incoming_conditional, sign: "+" };
  const receipts = (overdue: boolean): SumStep[] => e.receipt_lines.filter((r) => r.overdue === overdue).map((r) => ({ label: receiptName(r), value: r.qty, sign: "+" }));
  switch (measure) {
    case "opening": return opening;
    case "demand": return [{ label: "Orders that start in this period", value: minus(e.demand, e.backlog) }, { label: "Orders whose Start date has passed", value: e.backlog, sign: "+" }, { label: "Demand", value: e.demand }];
    case "incoming": return [{ ...confirmed, sign: undefined }, conditional, { label: "Incoming", value: e.incoming }];
    case "incoming_dated": return [...receipts(false), { ...confirmed, sign: undefined }];
    case "incoming_conditional": return [...receipts(true), { ...conditional, sign: undefined }];
    case "shortage": return [{ label: "Demand", value: e.demand }, { label: "Covered by the end of the period", value: minus(e.demand, e.shortage), sign: "−" }, { label: "Shortage", value: e.shortage }];
    case "closing": return [...opening, confirmed, conditional, { label: "Demand", value: e.demand, sign: "−" }, { label: "Closing balance", value: e.closing }];
  }
}

/** How one quantity of a period was made, with the source rows behind it. */
export function PeriodView({ code, uom, start, range, measure = "closing", go }: { code: string; uom: string; start: string; range: RangeValue; measure?: PeriodMeasure; go: (entry: PanelEntry) => void }) {
  const q = usePlan<PeriodExplanation>("material/period", { code, uom, start, ...range });
  if (q.isPending) return <Loading />;
  if (q.isError) return <PlanError error={q.error} onRetry={() => q.refetch()} />;
  const e = q.data;
  const steps = stepsFor(e, measure);
  const state = measure === "closing" ? e.state : null;
  const file = (role: string) => (e.files[role] ? `Workbook: ${e.files[role]}.` : "");
  return (
    <div>
      <p className="text-sm">{e.name}</p>
      <LinkButton className="text-sm" onClick={() => go({ kind: "material", code, uom, range })}>Open material {code}</LinkButton>
      <Sum className="mt-4" caption={`${MEASURE_NAME[measure]} calculation`} steps={steps} uom={uom} />
      {state === "not_confirmed" && (
        <p className="mt-3 text-sm">
          <span className="font-medium text-warning">Not confirmed.</span> This balance counts on {formatQty(e.overdue_total)} {uom} of overdue supply without a confirmed delivery date. Without it the balance is <QtyText value={e.closing_confirmed} /> {uom}.
        </p>
      )}
      {measure === "closing" && (
        <p className="mt-3 text-sm">
          Shortage in this period: <QtyButton quiet value={e.shortage} tone="shortage" label={`Shortage of ${code}`} onClick={() => go({ kind: "period", code, uom, start, range, measure: "shortage" })} />
        </p>
      )}
      {(measure === "closing" || measure === "shortage") && <p className="text-xs text-muted">A shortage is demand of this period not covered by allocated stock, overdue supply, or receipts usable by the end of the period.</p>}
      {Number(e.backlog) > 0 && <p className="mt-2 text-sm text-muted">Demand includes {formatQty(e.backlog)} from orders whose Start date has passed.</p>}
      {Number(e.deferred_out) > 0 && <p className="mt-2 text-sm text-muted">{formatQty(e.deferred_out)} is scheduled in this period but only usable in a later month.</p>}
      <Section title="Demand rows and their allocation" note={[e.demand_count > e.demand_lines.length && `First ${e.demand_lines.length} of ${e.demand_count} rows.`, "Allocation is for the whole plan, so supply can come from another period.", file("mo")].filter(Boolean).join(" ")}>
        <MiniTable caption="Demand rows" rows={e.demand_lines} rowKey={(d) => `${d.order_ref}-${d.row}`} columns={[
          { header: "Order", cell: (d) => <LinkButton onClick={() => go({ kind: "order", ref: d.order_ref, range })}>{d.order_ref}</LinkButton> },
          { header: "Start", cell: (d) => <span className="num whitespace-nowrap">{formatDate(d.start)} {d.backlog && <Badge tone="warning">Past start</Badge>}</span> },
          { header: "Required", right: true, cell: (d) => <QtyText value={d.required} /> },
          { header: "From stock", right: true, cell: (d) => <QtyText value={d.stock} /> },
          { header: "Confirmed", right: true, cell: (d) => <QtyText value={d.dated} /> },
          { header: "Conditional", right: true, cell: (d) => <QtyText value={d.overdue} /> },
          { header: "Uncovered", right: true, cell: (d) => <QtyText value={d.uncovered} tone="shortage" /> },
          { header: "Excel row", right: true, cell: (d) => d.row },
        ]} />
      </Section>
      <Section title="Receipt rows" note={file("transfer")}>
        <MiniTable caption="Receipt rows" rows={e.receipt_lines} rowKey={(r) => `${r.transfer}-${r.row}`} columns={[
          { header: "PO / Transfer", cell: (r) => <>{r.po ?? "—"}<p className="text-xs text-muted">{r.transfer}</p></> },
          { header: "Supplier", cell: (r) => r.supplier ?? "—" },
          { header: "Scheduled", cell: (r) => formatDate(r.scheduled) },
          { header: "Usable", cell: (r) => <UsableDate receipt={r} /> },
          { header: "Quantity", right: true, cell: (r) => <QtyText value={r.qty} /> },
          { header: "Allocated", right: true, cell: (r) => <QtyText value={r.allocated} /> },
          { header: "Excel row", right: true, cell: (r) => r.row },
        ]} />
      </Section>
      {e.first_period && (
        <Section title="Stock rows">
          <MiniTable caption="Stock rows" rows={e.stock_rows} rowKey={(r) => `${r.kind}-${r.row}`} columns={[
            { header: "File", cell: (r) => (r.kind === "stock" ? "Stock on hand" : "HM01 hold") },
            { header: "On hand", right: true, cell: (r) => <QtyText value={r.on_hand} /> },
            { header: "Excel row", right: true, cell: (r) => r.row },
          ]} />
        </Section>
      )}
      <Section title="Planning rules">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Closing balance = opening + confirmed incoming + conditional incoming − demand. It carries into the next period.</li>
          <li>The first opening is stock on hand less QC hold.</li>
          <li>Confirmed receipts count from the date they are usable. Overdue receipts have no confirmed date, so they count in the first period and are shown as conditional.</li>
          <li>Supply goes to the earliest Start date first, then to the lower order number.</li>
        </ul>
      </Section>
      <p className="mt-6 break-words text-xs text-muted">{Object.keys(e.files).length > 0 && `Source files: ${Object.values(e.files).join(", ")}. `}Calculation rules {e.rule_version}.</p>
    </div>
  );
}
