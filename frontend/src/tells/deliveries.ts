/** The cards of one delivery and of what one order has of a material: in the panels and on Material Plan. */
import type { Format } from "hadi-ui";
import type { Delivery } from "../api/buying";
import type { NeedLine, ReceiptLine } from "../api/materials";
import type { OrderLine } from "../api/orders";
import { quantity } from "../quantity";
import { DAYS, NOT_COUNTED } from "../words";
import { source } from "../words/buying";
import { NOTHING_OPEN } from "../words/materials";
import { COME } from "../words/orders";
import { LINE_MEANS } from "../words/rules";
import { CARD, TURN, from } from "../words/tells";
import { parts, type Told } from "./told";

/** When it comes, and to whom one speaks about it. */
const facts = (d: { due: string | null; days: number | null; usable: string | null; supplier?: string }, format: Format): Told["facts"] => [
  { label: "Due", value: `${format.date(d.due)}${d.days ? `, ${format.count(d.days, DAYS)} ago` : ""}`, tone: d.days ? "warning" : undefined },
  ...(d.usable && !d.days ? [{ label: "Usable from", value: format.date(d.usable), tone: "info" as const }] : []),
  ...(d.supplier ? [{ label: "Supplier", value: d.supplier }] : []),
];

/** Of a material: who has what of it. */
export function ofReceipt(r: ReceiptLine, format: Format): Told {
  const known = r.counted && r.qty !== null && r.later !== null && r.spare !== null;
  return {
    sign: "supplier", title: r.po || r.ref, of: r.po && r.ref, value: { text: quantity(r.qty), unit: r.uom },
    counts: !r.counted ? `It does not count: ${NOT_COUNTED[r.whyNot]}.` : r.overdue ? `${CARD.passed} It counts once, in the first month.` : r.usable === null ? `${NOTHING_OPEN}.` : !known ? CARD.unshared : r.late > 0 ? `${quantity(r.late)} ${r.uom} of it comes after an order starts.` : "It comes in time for every order that needs it.",
    shares: known ? [{ label: "Who has it", of: parts([["Orders of these months", r.used, "comes"], ["Orders before them", r.earlier, "need"], ["Orders after them", r.later, "ahead"], ["Left over", r.spare, "good"]]) }] : undefined,
    facts: facts({ due: r.scheduled, days: r.overdue ? r.daysOverdue : null, usable: r.usable, supplier: r.supplier }, format), rule: source(r.n, r.po && r.ref), source: from("receipts", "plan"),
  };
}
/** Of a supplier: how much of it orders wait for. */
export function ofDelivery(d: Delivery, format: Format): Told {
  const given = d.serves.reduce((sum, s) => sum + s.qty, 0);
  return {
    sign: "supplier", title: d.po || d.transfer, of: `${d.material}, ${d.name}`, value: { text: quantity(d.open), unit: d.uom },
    counts: d.days !== null ? CARD.passed : d.passed ? COME : d.needed === null ? CARD.unshared : d.check ? CARD.differ : d.kind === "earlier" ? "It comes after an order starts." : d.serves.length ? "It comes in time for the orders that need it." : "No order of these months needs it.",
    // `needed` is what orders wait for. Where nobody waits, those that get it in time say how much is spoken for.
    shares: d.needed === null ? undefined : [{ of: d.needed ? parts([["Orders wait for it", d.needed, d.days !== null ? "unsure" : "ahead"], ["The rest of it", d.open - d.needed, "need"]]) : parts([["Goes to orders", given, "good"], ["The rest of it", d.open - given, "need"]]) }],
    facts: [...facts(d, format)!, ...(d.target ? [{ label: "Ask for it by", value: format.date(d.target), tone: "info" as const }] : [])], rule: source(d.row, d.transfer), source: from("receipts", "plan"),
  };
}

/** What one order has of a material. */
export function ofNeed(n: NeedLine, code: string, uom: string, format: Format): Told {
  return {
    sign: "order", title: [n.sec, n.order].filter(Boolean).join(", "), of: code, value: { text: quantity(n.qty), unit: uom }, counts: LINE_MEANS[n.status],
    shares: [{ label: "Where its need comes from", of: parts([["Stock", n.fromStock, "good"], [CARD.late, n.fromOverdue, "unsure"], [CARD.incoming, n.fromDated, "ahead"], ["Missing", n.uncovered, "less"]]) }],
    facts: [{ label: "Start", value: format.date(n.start) }, ...(n.gapAtStart ? [{ label: "Missing on that day", value: `${quantity(n.gapAtStart)} ${uom}`, tone: "danger" as const }] : [])], rule: TURN, source: from("orders", "stock", "receipts"),
  };
}
/** The same, in the panel of the order. */
export function ofLine(l: OrderLine, format: Format): Told {
  return {
    sign: "material", title: l.code || "No code", of: l.name, value: { text: quantity(l.need), unit: l.uom }, counts: l.excluded ? "It is excluded, so it holds nothing." : [l.need, l.stock, l.overdue, l.dated, l.missing].includes(null) ? CARD.unshared : l.missing ? "Part of it is covered by neither stock nor an open delivery." : l.overdue ? "Part of it is on a late delivery that has no new day." : l.late ? "Part of it comes after the order starts." : "All of it is there or comes in time.",
    shares: [{ label: "Where its need comes from", of: parts([["Stock", l.stock, "good"], [CARD.late, l.overdue, "unsure"], [CARD.incoming, l.dated, "ahead"], ["Missing", l.missing, l.excluded ? "need" : "less"]]) }],
    facts: [...(l.last ? [{ label: "The last of it usable", value: format.date(l.last) }] : []), ...(l.via ? [{ label: "For the part", value: l.via }] : [])], rule: TURN, source: from("orders", "stock", "receipts"),
  };
}
