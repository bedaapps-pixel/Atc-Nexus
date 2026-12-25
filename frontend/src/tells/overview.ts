/** The cards of the first page: its figures and what stands in the flow. */
import type { Format } from "hadi-ui";
import { PARTS, type Part } from "../board";
import { MATERIALS, ORDERS } from "../words";
import { ACTIONS } from "../words/actions";
import { PART, WEEKS } from "../words/overview";
import { STATE } from "../words/orders";
import { CARD, FIGURE, LANE, from } from "../words/tells";
import { scaleOf } from "./orders";
import { parts, type Share, type Told } from "./told";

type Parts = Record<Part, number>;
/** The colours are those of the flow and of the bars of the page. */
const byPart = (of: { part: Part; n: number }[]): Share[] => parts(of.map(({ part, n }) => [PART[part].label, n, { part }]));
const shares = (n: Parts) => [{ label: "Where they stand", of: byPart(PARTS.map((part) => ({ part, n: n[part] }))) }];
const all = (n: Parts) => PARTS.reduce((sum, p) => sum + n[p], 0);

export function ofReady(stand: Parts, plans: { day: string; n: number }[], format: Format): Told {
  return {
    sign: "overview", title: STATE.ready.label, value: { text: format.number(stand.ready), unit: `of ${format.count(all(stand), ORDERS)}` }, counts: STATE.ready.means, shares: shares(stand),
    facts: plans.slice(-3).map((p) => ({ label: `Plan of ${format.date(p.day)}`, value: format.number(p.n) })),
    source: from("orders", "stock", "receipts"), press: CARD.press.list,
  };
}
export const ofGroup = (name: string, stand: Parts, format: Format): Told => ({
  sign: "order", title: name, value: { text: format.number(stand.ready), unit: `of ${format.number(all(stand))} ready` }, counts: "The open orders of this product group, by where they stand with their material.", shares: shares(stand), source: from("orders", "stock", "receipts"), press: CARD.press.list,
});
/** One week of the second view, or another period of it (`by`). */
export function ofWeek(name: string, n: { due: number; able: number; parts: { part: Part; n: number }[]; deliveries: number; below: number | null }, format: Format, by = "week"): Told {
  const lack = Math.max(0, n.due - n.able);
  return {
    sign: "plan", title: name, value: { text: format.number(lack), unit: "lack material", tone: lack ? "danger" : "success" },
    counts: `By its end ${format.count(n.due, ORDERS)} ${n.due === 1 ? "is" : "are"} due, and ${format.number(n.able)} can start.`,
    shares: n.parts.some((p) => p.n) ? [{ label: "Orders that start in it", of: byPart(n.parts) }] : undefined,
    facts: [{ label: "Deliveries that can be used in it", value: format.number(n.deliveries), tone: "info" }, { label: "Materials below zero at its end", value: format.number(n.below), tone: n.below ? "danger" : undefined }],
    source: from("orders", "stock", "receipts"), press: `Press to see the ${by}`,
  };
}
export const ofShortOrders = (n: number, all: number, format: Format): Told => ({
  sign: "order", title: STATE.short.label, value: { text: format.number(n), unit: n === 1 ? ORDERS.one : ORDERS.other, tone: n ? "danger" : undefined }, scale: scaleOf("short"), counts: STATE.short.means,
  shares: [{ of: [{ label: STATE.short.label, qty: n, look: "less" }, { label: "The other open orders", qty: all - n, look: "need" }] }],
  source: from("orders", "stock", "receipts"), press: CARD.press.list,
});
/** Materials under one action. `needed` and `unsure`: only of the late ones. */
export function ofPairs(action: "purchase" | "expedite" | "late" | "hold", n: number, late: { needed: number; unsure: number }, format: Format): Told {
  const { label, tone } = ACTIONS[action];
  return {
    sign: action === "purchase" ? "shortage" : action === "hold" ? "material" : "supplier",
    title: label, value: { text: format.number(n), unit: n === 1 ? MATERIALS.one : MATERIALS.other, tone: tone === "neutral" ? undefined : tone }, ...FIGURE[action],
    shares: action === "late" && n ? [{ of: [{ label: "Orders need them", qty: late.needed, look: "unsure" }, { label: "Not known", qty: late.unsure, look: "check" }, { label: "No order needs them now", qty: n - late.needed - late.unsure, look: "need" }] }] : undefined,
    press: CARD.press.list,
  };
}
/** A name in the flow: so many orders, by where they stand. */
export function ofNode(name: string, under: string, n: number, stand: { part: Part; n: number }[], one: Part | undefined, format: Format): Told {
  return {
    sign: "overview", title: name, value: { text: format.number(n), unit: n === 1 ? ORDERS.one : ORDERS.other },
    counts: under ? `${under.replace(/\.$/, "")}.` : "Orders by the month they start in.",
    shares: one ? undefined : [{ label: "Where they stand", of: byPart(stand) }],
    rule: "Each order stands once in every column.", source: from("orders", "stock", "receipts"), press: CARD.press.list,
  };
}

/** The name of a lane of that view, with the figure under it. `all`: over all weeks, those without a day too. */
export function ofLane(lane: keyof typeof LANE, n: number, all: { parts: { part: Part; n: number }[][]; late: number; dated: number; due: number; able: number }, format: Format, step: "week" | "day" = "week"): Told {
  // One month by day has the same lanes: only their step has another name.
  const { counts, rule, ...means } = LANE[lane];
  const named = (s: string) => (step === "day" ? s.replaceAll("week", "day") : s);
  const by = byPart(PARTS.map((part) => ({ part, n: all.parts.reduce((sum, week) => sum + (week.find((x) => x.part === part)?.n ?? 0), 0) })));
  return {
    sign: lane === "deliveries" ? "supplier" : lane === "below" ? "shortage" : "order", title: WEEKS.lanes[lane][0], value: { text: format.number(n), tone: n && (lane === "due" || lane === "below") ? "danger" : undefined }, ...means, counts: counts && named(counts), rule: rule && named(rule),
    shares: lane === "starts" && by.length ? [{ label: "Where they stand", of: by }] : lane === "deliveries" ? [{ of: [{ label: CARD.incoming, qty: all.dated, look: "comes" }, { label: CARD.late, qty: all.late, look: "unsure" }] }] : lane === "due" ? [{ label: "Due by the end", of: [{ label: "Able to start", qty: all.able, look: "good" }, { label: "Lack material", qty: n, look: "less" }] }] : undefined,
  };
}
