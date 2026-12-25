/** The cards of Procurement: of a supplier, and of what one action says. */
import type { Format } from "hadi-ui";
import type { ActionRow, Call } from "../api/buying";
import { quantity } from "../quantity";
import { DAYS, ORDERS } from "../words";
import { ACTIONS } from "../words/actions";
import { COLUMNS, DELIVERY, whence } from "../words/buying";
import { CARD, HEAD, from } from "../words/tells";
import { parts, type Told } from "./told";

export function ofSupplier(c: Call, format: Format): Told {
  return {
    sign: "supplier",
    title: c.supplier,
    of: whence(c.origin, c.country),
    counts: c.dates ? `${format.count(c.dates, { one: "delivery is", other: "deliveries are" })} late, the oldest ${format.count(c.oldest ?? 0, DAYS)}.` : "Nothing of it is late.",
    shares: [
      { label: "Its open deliveries", of: [{ label: "Late, more than 60 days", qty: c.still, look: "less" }, { label: "Late", qty: c.dates - c.still, look: "unsure" }, { label: "Needed earlier", qty: c.earlier, look: "ahead" }, { label: DELIVERY.other.title, qty: c.others, look: "good" }] },
      ...(c.orders ? [{ label: "Orders that wait for its answer", of: [{ label: "Can start after it", qty: c.frees, look: "good" as const }, { label: "Wait for something else too", qty: c.orders - c.frees, look: "need" as const }] }] : []),
    ],
    rule: c.first ? `The first order that waits starts ${format.date(c.first)}.` : undefined,
    source: from("receipts", "orders"),
    press: CARD.press.name,
  };
}

/** `column`: its head, as in COLUMNS. */
export function ofAction(r: ActionRow, column: string, format: Format): Told | null {
  const meant = HEAD[column];
  const { label, tone } = ACTIONS[r.action];
  const head = { sign: "supplier" as const, title: column, of: [`${r.code}, ${r.name}`, r.supplierKey && r.supplier].filter(Boolean).join(", "), states: [{ label, tone }] };
  if (!meant) return null;
  if ((column === COLUMNS.open.label || column === COLUMNS.qty.label) && r.open !== null) {
    const q = column === COLUMNS.open.label ? r.open : r.qty;
    const shares = r.qty !== null && r.qty <= r.open ? [{ of: r.action === "expedite" ? parts([["Too late for its orders", r.qty, "ahead"], ["The rest of it", r.open - r.qty, "need"]]) : parts([["Orders of these months need", r.qty, "comes"], ["Not needed in these months", r.open - r.qty, "need"]]) }] : undefined;
    return { ...head, ...meant, value: { text: quantity(q), unit: r.uom }, shares };
  }
  const when = [r.due && { label: COLUMNS.due, value: format.date(r.due) }, r.usable && { label: COLUMNS.usable, value: format.date(r.usable) }, r.target && !r.passed && { label: COLUMNS.target.label, value: format.date(r.target), tone: "info" as const }, r.first && { label: COLUMNS.first.label, value: format.date(r.first), tone: "warning" as const }].filter((x) => !!x);
  if (column === COLUMNS.days.label && (r.days !== null || r.daysEarlier !== null)) return { ...head, ...meant, counts: r.days !== null ? CARD.passed : "It has to come so many days earlier to be in time.", value: { text: String(r.days ?? r.daysEarlier), unit: r.days !== null ? "days overdue" : "days earlier", tone: "warning" }, facts: when };
  const day = { [COLUMNS.due]: r.due, [COLUMNS.usable]: r.usable, [COLUMNS.target.label]: r.passed ? null : r.target, [COLUMNS.first.label]: r.first }[column];
  if (day) return { ...head, ...meant, value: { text: format.dateShort(day), unit: day.slice(0, 4) }, facts: when };
  if (column === COLUMNS.orders.label && r.orders !== null) return { ...head, ...meant, value: { text: String(r.orders), unit: r.orders === 1 ? ORDERS.one : ORDERS.other }, facts: r.first ? [{ label: "The first starts", value: format.date(r.first) }] : [] };
  return null;
}
