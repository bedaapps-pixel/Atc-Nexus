/** The cards of an order: of its name, and of what its row says. */
import type { Format } from "hadi-ui";
import type { Held, OrderRow, State } from "../api/orders";
import { quantity } from "../quantity";
import { DAYS, EXCLUDED, type Tone } from "../words";
import { HELD, STATE, TODO, WHY, canStart } from "../words/orders";
import { CARD, HEAD, from } from "../words/tells";
import type { Answer, Look, Told } from "./told";

export const LOOK: Record<Tone, Look> = { danger: "less", warning: "unsure", info: "ahead", success: "good", unknown: "check", neutral: "need" };
/** Page 12 has them in this order: the first that is true of an order is its state. */
const TURN: State[] = ["data", "short", "late", "covered", "ready"];
export const scaleOf = (state: State): Told["scale"] => (TURN.includes(state) ? { steps: TURN.map((s) => ({ label: STATE[s].label, look: LOOK[STATE[s].tone] })), at: TURN.indexOf(state) } : undefined);

const holds = (h: Held, format: Format) => ({
  label: h.material || TODO[h.kind].label,
  of: h.material && TODO[h.kind].label,
  value: h.cause ? WHY[h.cause].says : h.kind === "buy" ? `${quantity(h.qty)} ${h.uom}` : h.days ? `${format.count(h.days, DAYS)} late` : `Due ${format.date(h.due)}`,
  by: h.cause || h.kind === "buy" ? undefined : h.supplier || HELD.unnamed,
  tone: TODO[h.kind].tone,
});
const days = (r: OrderRow, cutoff: string): Told["days"] => (r.start && r.ready ? { files: cutoff, start: r.start, ready: r.ready, late: r.lateDays } : undefined);
const started = (r: OrderRow, format: Format) => (r.start && !r.ready ? [{ label: "Start", value: `${format.date(r.start)}${r.passed ? `, ${format.count(r.passed, DAYS)} ago` : ""}` }] : []);
const more = (n: number) => (n > 0 ? `${n} more ${n === 1 ? "thing holds" : "things hold"} it.` : "");
const means = (r: OrderRow, format: Format) => canStart(r, format.date, (n) => format.count(n, DAYS));

export function ofOrder(r: OrderRow, format: Format, cutoff: string): Told {
  return {
    sign: "order",
    title: r.sec ? `${r.sec}, ${r.ref}` : r.ref,
    of: [r.product, `${quantity(r.qty)} ${r.uom}`].filter(Boolean).join(", "),
    states: [STATE[r.status]],
    counts: means(r, format),
    days: days(r, cutoff),
    facts: [...started(r, format), ...r.held.slice(0, 3).map((h) => holds(h, format))],
    rule: [more(r.held.length - 3), r.alone && "One answer, and it can start.", r.leftOut > 0 && `${EXCLUDED.materials(r.leftOut)}.`].filter(Boolean).join(" "),
    source: from("orders", "stock", "receipts"),
    press: CARD.press.name,
  };
}

/** Of the head of the states there. */
export const ORDER_STATE: Told = { title: "State", counts: "Where the order stands with its material: the most severe thing that holds it.", source: from("plan") };
/** Of a cell of MO Readiness. */
export function ofOrderCell(r: OrderRow, column: string, format: Format, cutoff: string): Answer {
  const head = { sign: "order" as const, title: column, of: [r.sec, r.ref].filter(Boolean).join(", "), press: CARD.press.name };
  if (column === "Product") return { kind: "order", key: r.ref };
  if (column === "State")
    return { ...head, title: STATE[r.status].label, scale: scaleOf(r.status), counts: STATE[r.status].means, facts: r.held.slice(0, 2).map((h) => holds(h, format)), rule: r.status === "ready" || r.status === "none" ? undefined : "The most severe thing gives an order its state.", source: from("orders", "stock", "receipts") };
  if (column === "What holds it" && r.held.length)
    return { ...head, value: { text: String(r.held.length) }, counts: r.alone ? "One answer, and the order can start." : "All of it has to be settled before the order can start.", facts: r.held.slice(0, 6).map((h) => holds(h, format)), rule: more(r.held.length - 6), source: from("orders", "stock", "receipts") };
  if (["Start", "Can start", "Days late"].includes(column)) {
    const drawn = days(r, cutoff);
    const at = column === "Start" ? r.start : r.ready;
    return {
      ...head,
      ...HEAD[column]!,
      value: { text: column === "Days late" ? (r.lateDays === null ? "—" : String(r.lateDays)) : at ? format.dateShort(at) : "—", unit: column === "Days late" ? undefined : at?.slice(0, 4), tone: column === "Days late" && r.lateDays ? "warning" : undefined },
      ...(column !== "Start" && { counts: r.ready ? HEAD[column]!.counts : means(r, format) }),
      days: drawn,
      facts: drawn ? undefined : started(r, format),
    };
  }
  return null;
}
