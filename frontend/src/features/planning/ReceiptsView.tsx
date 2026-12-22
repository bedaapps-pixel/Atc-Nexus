import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/states";
import { formatDate } from "@/lib/format";
import { type RangeValue, type ReceiptLine, usePlan } from "./api";
import type { PanelEntry } from "./panel";
import { LinkButton, MiniTable, PlanError, QtyText } from "./parts";

/** Open receipt lines of one purchase order or one supplier. */
export function ReceiptsView({ by, value, range, go }: { by: "po" | "supplier"; value: string; range: RangeValue; go: (entry: PanelEntry) => void }) {
  const q = usePlan<{ count: number; lines: ReceiptLine[] }>("receipts", { [by]: value });
  if (q.isPending) return <Spinner />;
  if (q.isError) return <PlanError error={q.error} onRetry={() => q.refetch()} />;
  const { count, lines } = q.data;
  const other = by === "po"
    ? { header: "Supplier", cell: (r: ReceiptLine) => (r.supplier ? <LinkButton onClick={() => go({ kind: "receipts", by: "supplier", value: r.supplier!, range })}>{r.supplier}</LinkButton> : "—") }
    : { header: "Purchase order", cell: (r: ReceiptLine) => (r.po ? <LinkButton onClick={() => go({ kind: "receipts", by: "po", value: r.po!, range })}>{r.po}</LinkButton> : "—") };
  return (
    <div>
      <p className="mb-3 text-sm text-muted">{count.toLocaleString("en-US")} open receipt {count === 1 ? "line" : "lines"}, by scheduled date{count > lines.length ? `. The first ${lines.length} are listed` : ""}.</p>
      <MiniTable<ReceiptLine>
        caption="Open receipts"
        rows={lines}
        rowKey={(r) => r.id}
        columns={[
          {
            header: "Material",
            cell: (r) => (
              <div className="min-w-36">
                {r.code && r.uom && r.opens ? <LinkButton onClick={() => go({ kind: "material", code: r.code!, uom: r.uom!, range })}>{r.code}</LinkButton> : (r.code ?? "No code")}
                <p className="text-xs text-muted">{r.name}</p>
              </div>
            ),
          },
          { header: "Open", right: true, cell: (r) => <><QtyText value={r.open_qty} /> <span className="text-xs text-muted">{r.uom}</span></> },
          { header: "For orders", right: true, cell: (r) => (r.planned ? <QtyText value={r.allocated} /> : "—") },
          { header: "Scheduled", cell: (r) => <span className="num whitespace-nowrap">{formatDate(r.scheduled)}</span> },
          { header: "Usable", cell: (r) => (r.overdue ? <Badge tone="warning">Overdue</Badge> : r.planned ? <span className="num whitespace-nowrap">{formatDate(r.usable)}</span> : <span className="text-muted">Not used in planning</span>) },
          other,
          { header: "Transfer", cell: (r) => r.transfer },
          { header: "Excel row", right: true, cell: (r) => r.row },
        ]}
      />
    </div>
  );
}
