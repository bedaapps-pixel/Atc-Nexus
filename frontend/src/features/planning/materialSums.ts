import { type MaterialDetail, type Qty, receiptName } from "./api";
import type { MaterialFigure, MaterialSection } from "./panel";
import { minus, plus, type SumStep } from "./Sum";

interface MaterialSum {
  steps: SumStep[];
  /** Where the rows behind it are listed. */
  rows?: MaterialSection;
}

/** Stock less hold. The lines add up also where more is held than stands on hand. */
export function openingSteps({ on_hand, hold, opening }: { on_hand: Qty; hold: Qty; opening: Qty }): SumStep[] {
  const net = minus(on_hand, hold);
  const raised = net !== null && opening !== null && Number(net) < 0;
  return [
    { label: "On hand", value: on_hand },
    { label: "QC hold", value: hold, sign: "−" },
    ...(raised ? [{ label: "Raised to zero, because less than nothing cannot be used", value: minus("0", net), sign: "+" as const }] : []),
    { label: "Available opening", value: opening, strong: true },
  ];
}

/** How each worked-out total of a material is made. Every last line is the total itself. */
export function materialSum(m: MaterialDetail, figure: MaterialFigure): MaterialSum {
  const taken = (overdue: boolean): Qty => plus(...m.receipts.filter((r) => r.overdue === overdue).map((r) => r.allocated));
  /** Uncovered quantities mean nothing while the stock is unknown. */
  const known = (value: Qty): Qty => (m.status === "ok" ? value : null);
  switch (figure) {
    case "opening":
      return { steps: openingSteps(m) };
    case "allocated":
      return { rows: "allocation", steps: [{ label: "Available opening", value: m.opening }, { label: "Left after every order", value: m.stock_left, sign: "−" }, { label: "Allocated stock", value: m.allocated_stock }] };
    case "demand": {
      const inside = plus(...m.periods.map((p) => p.demand));
      return { rows: "demand", steps: [{ label: "In the selected period", value: inside }, { label: "In other months", value: minus(m.demand_total, inside), sign: "+" }, { label: "Total demand", value: m.demand_total }] };
    }
    case "incoming":
      return { rows: "incoming", steps: [{ label: "Confirmed", value: minus(m.incoming, m.incoming_conditional) }, { label: "Overdue, not confirmed", value: m.incoming_conditional, sign: "+" }, { label: "Incoming", value: m.incoming }] };
    case "conditional":
      return { rows: "incoming", steps: [...m.receipts.filter((r) => r.overdue).map((r) => ({ label: receiptName(r), value: r.open_qty, sign: "+" as const })), { label: "Overdue, not confirmed", value: m.incoming_conditional }] };
    case "uncovered":
      return { rows: "demand", steps: [{ label: "Total demand", value: m.demand_total }, { label: "From stock", value: m.allocated_stock, sign: "−" }, { label: "From overdue supply, not confirmed", value: taken(true), sign: "−" }, { label: "From confirmed receipts", value: taken(false), sign: "−" }, { label: "Uncovered", value: known(m.uncovered) }] };
    case "uncovered_in_range":
      return { rows: "demand", steps: [{ label: "Uncovered in the whole plan", value: known(m.uncovered) }, { label: "In other months", value: known(minus(m.uncovered, m.uncovered_in_range)), sign: "−" }, { label: "Uncovered in the selected period", value: known(m.uncovered_in_range) }] };
  }
}
