import { Spinner } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatQty } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type PeriodExplanation, type Qty, type RangeValue, usePlan } from "./api";
import type { PanelEntry } from "./panel";
import { LinkButton, MiniTable, PlanError, QtyText, Section } from "./parts";

/** How one period's balance was made, with the source rows behind it. */
export function PeriodView({ code, uom, start, range, go }: { code: string; uom: string; start: string; range: RangeValue; go: (entry: PanelEntry) => void }) {
  const q = usePlan<PeriodExplanation>("material/period", { code, uom, start, ...range });
  if (q.isPending) return <Spinner />;
  if (q.isError) return <PlanError error={q.error} onRetry={() => q.refetch()} />;
  const e = q.data;
  const steps: { label: string; value: Qty; sign?: string; strong?: boolean }[] = [
    ...(e.first_period ? [{ label: "On hand", value: e.on_hand }, { label: "QC hold", value: e.hold, sign: "−" }] : []),
    { label: e.first_period ? "Available opening" : "Balance carried in", value: e.opening, strong: true },
    { label: "Confirmed incoming", value: e.incoming_dated, sign: "+" },
    { label: "Conditional incoming (overdue)", value: e.incoming_conditional, sign: "+" },
    { label: "Demand", value: e.demand, sign: "−" },
    { label: "Closing balance", value: e.closing, strong: true },
  ];
  const file = (role: string) => (e.files[role] ? `Workbook: ${e.files[role]}.` : "");
  return (
    <div>
      <p className="text-sm">{e.name}</p>
      <LinkButton className="text-sm" onClick={() => go({ kind: "material", code, uom, range })}>Open material {code}</LinkButton>
      <table className="mt-4 w-full max-w-md text-sm">
        <caption className="sr-only">Balance calculation</caption>
        <tbody>
          {steps.map((s) => (
            <tr key={s.label} className={cn(s.strong && "border-t border-border font-semibold")}>
              <th scope="row" className={cn("py-1.5 text-left", !s.strong && "font-normal text-muted")}>{s.label}</th>
              <td className="num py-1.5 text-right">{s.sign} <QtyText value={s.value} /> <span className="text-xs font-normal text-muted">{uom}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      {e.closing !== null && <p className="num mt-2 text-xs text-muted">{formatQty(e.opening)} + {formatQty(e.incoming_dated)} + {formatQty(e.incoming_conditional)} − {formatQty(e.demand)} = {formatQty(e.closing)} {uom}</p>}
      <p className="mt-3 text-sm">
        Shortage in this period: <QtyText value={e.shortage} tone="shortage" />
        <span className="block text-xs text-muted">Demand of this period not covered by allocated stock, overdue supply, or receipts usable by the end of the month.</span>
      </p>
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
          { header: "Usable", cell: (r) => (r.overdue ? <Badge tone="warning">Overdue</Badge> : formatDate(r.usable)) },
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
