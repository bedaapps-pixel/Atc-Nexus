import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/states";
import { formatDate, formatQty } from "@/lib/format";
import { type OrderDetail, type OrderLine, type RangeValue, usePlan } from "./api";
import { Notes, sourceText } from "./MaterialView";
import type { PanelEntry } from "./panel";
import { LinkButton, MiniTable, PlanError, QtyText, Section, Stats, StatusBadge } from "./parts";

const BLOCKING = new Set(["data_issue", "uncovered_shortage", "late_material"]);

/** One manufacturing order: why it is or is not ready, blocking materials first. */
export function OrderView({ orderRef, range, go }: { orderRef: string; range: RangeValue; go: (entry: PanelEntry) => void }) {
  const [all, setAll] = useState(false);
  const order = usePlan<OrderDetail>("order", { ref: orderRef });
  if (order.isPending) return <Spinner />;
  if (order.isError) return <PlanError error={order.error} onRetry={() => order.refetch()} />;
  const o = order.data;
  const blocking = o.lines.filter((l) => !l.excluded && BLOCKING.has(l.status));
  const lines = all ? o.lines : blocking;
  // Reasons that belong to a listed material are shown beside it, not repeated here.
  const known = new Set(o.lines.flatMap((l) => l.reasons));
  const why = [...new Set([...o.reasons, ...o.warnings])].filter((r) => !known.has(r));
  const openOrder = (ref: string) => go({ kind: "order", ref, range });

  return (
    <div>
      <p className="text-sm">{o.product}</p>
      <div className="mb-3 mt-2 flex flex-wrap items-center gap-2">
        <StatusBadge status={o.status} />
        {o.awaiting_confirmation && <Badge tone="warning">Awaiting delivery confirmation</Badge>}
        {o.overlap_review && <Badge tone="warning">Possible MO and PCON overlap</Badge>}
      </div>
      <Stats
        items={[
          { label: "Start", value: formatDate(o.start) },
          { label: "Expected ready", value: formatDate(o.ready_date) },
          { label: "Days late", value: o.days_late ?? "—" },
          { label: "Quantity", value: `${formatQty(o.order_qty)} ${o.product_uom ?? ""}` },
          { label: "State", value: o.state },
          { label: "Sales order line", value: o.so_line ?? "—" },
          { label: "Product group", value: o.product_group ?? "Unassigned" },
          { label: "SEC Item", value: `${o.sec_item ?? "—"} (${o.sec_source})` },
          { label: "Source", value: o.source ?? "—" },
        ]}
      />
      <Notes title="Why" items={why} />
      {o.overlap_with.length > 0 && <Section title="Possible overlap" note="Nothing was removed. Check whether these orders repeat the same demand."><Refs refs={o.overlap_with} open={openOrder} /></Section>}
      {o.parent && <Section title="Parent order"><Refs refs={[o.parent]} open={openOrder} /></Section>}
      {o.linked.length > 0 && (
        <Section title="Linked child orders" note="Their materials count towards this order's readiness.">
          <MiniTable
            caption="Linked child orders"
            rows={o.linked}
            rowKey={(l) => l.ref}
            columns={[
              { header: "Order", cell: (l) => <LinkButton onClick={() => openOrder(l.ref)}>{l.ref}</LinkButton> },
              { header: "Product", cell: (l) => l.product },
              { header: "Start", cell: (l) => <span className="whitespace-nowrap">{formatDate(l.start)}</span> },
              { header: "Status", cell: (l) => <StatusBadge status={l.status} /> },
            ]}
          />
        </Section>
      )}

      <section className="mt-6">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">{all ? `All materials (${o.lines.length})` : `Blocking materials (${blocking.length})`}</h3>
          {o.lines.length > blocking.length && (
            <Button variant="secondary" size="sm" aria-pressed={all} onClick={() => setAll(!all)}>{all ? "Show blocking only" : "Show all materials"}</Button>
          )}
        </div>
        <MiniTable<OrderLine>
          caption={all ? "All materials" : "Blocking materials"}
          rows={lines}
          rowKey={(l) => l.id}
          empty="No material is blocking this order."
          columns={[
            {
              header: "Material",
              cell: (l) => (
                <div className="min-w-36">
                  <LinkButton onClick={() => go({ kind: "material", code: l.code, uom: l.uom, range })}>{l.code}</LinkButton>
                  <p className="text-xs text-muted">{l.name}</p>
                  {l.order_ref !== o.ref && <p className="text-xs text-muted">from {l.order_ref}</p>}
                </div>
              ),
            },
            { header: "Status", cell: (l) => (l.excluded ? <Badge>Excluded</Badge> : <StatusBadge status={l.status} />) },
            { header: "Required", right: true, cell: (l) => <><QtyText value={l.required} /> <span className="text-xs text-muted">{l.uom}</span></> },
            { header: "From stock", right: true, cell: (l) => <QtyText value={l.stock} /> },
            { header: "Missing", right: true, cell: (l) => <QtyText value={l.uncovered} tone="shortage" /> },
            { header: "Usable", cell: (l) => <span className="whitespace-nowrap">{formatDate(l.ready_date)}</span> },
            {
              header: "Supply and reasons",
              cell: (l) => (
                <ul className="min-w-56 text-xs text-muted">
                  {l.reasons.map((r) => <li key={r}>{r}</li>)}
                  {l.sources.map((s, i) => <li key={i}>{sourceText(s)}</li>)}
                </ul>
              ),
            },
          ]}
        />
      </section>
      {o.issues.length > 0 && (
        <Section title="Lines that could not be planned">
          <MiniTable caption="Lines that could not be planned" rows={o.issues} rowKey={(_, i) => String(i)} columns={[
            { header: "Order", cell: (i) => i.order_ref },
            { header: "Row", right: true, cell: (i) => i.row ?? "—" },
            { header: "Problem", cell: (i) => i.message },
          ]} />
        </Section>
      )}
      {o.excluded_codes.length > 0 && <Section title="Globally excluded materials" note="These do not affect this order's readiness. Their demand and balances are unchanged."><p className="break-words text-sm">{o.excluded_codes.join(", ")}</p></Section>}
      {all && o.other_components.length > 0 && (
        <Section title="Other components" note="Not evaluated for material readiness.">
          <MiniTable caption="Other components" rows={o.other_components} rowKey={(c) => String(c.row)} columns={[
            { header: "Component", cell: (c) => <>{c.code ?? "No code"}<p className="text-xs text-muted">{c.name}</p></> },
            { header: "Category", cell: (c) => c.category },
            { header: "Quantity", right: true, cell: (c) => `${formatQty(c.qty)} ${c.uom ?? ""}` },
            { header: "Why", cell: (c) => c.note },
          ]} />
        </Section>
      )}
    </div>
  );
}

function Refs({ refs, open }: { refs: string[]; open: (ref: string) => void }) {
  return <p className="flex flex-wrap gap-x-3 text-sm">{refs.map((r) => <LinkButton key={r} onClick={() => open(r)}>{r}</LinkButton>)}</p>;
}
