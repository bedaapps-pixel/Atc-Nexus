/** The cards of the figures of a material in a list: each is made of what its row says already, and nothing is worked out a second way. */
import type { Format } from "hadi-ui";
import type { By, Figures, MaterialDetail, MaterialRow, MonthLine, PeriodRow, ShortageRow } from "../api/materials";
import { named } from "../pages/periods";
import { quantity } from "../quantity";
import { HANGS, ORDERS } from "../words";
import { TO_DO } from "../words/actions";
import { BY, CARRIED, NO_DATE, NO_DATE_MEANS } from "../words/periods";
import { MONTH } from "../words/plan";
import { CARD, HEAD, from } from "../words/tells";
import type { Step, Told } from "./told";

/** The periods that stand side by side, whole months or not: those have no last day. `later`: what came before the first is carried in. */
export interface Over {
  periods: { first: string; last?: string | null }[];
  by: By;
  later: boolean;
}
export const wholeMonths = (months: string[]): Over => ({ periods: months.map((first) => ({ first })), by: "month", later: false });

/** The head of a period of Material Explorer. The month stays one word: it breaks before it. */
export const headOf = (t: Over["periods"][number], by: By, format: Format) => (t.last === null ? `${NO_DATE}, ${format.monthShort(t.first)}` : `${named(t, by, format)}\u00a0${t.first.slice(0, 4)}`);

/** Of Material Explorer: “Demand Dec 2026”, and of half months and weeks “1–15 Dec 2026”, which is a balance. */
export function ofColumn(r: Figures, column: string, over: Over, format: Format): Told | null {
  const at = over.periods.findIndex((t) => column.endsWith(headOf(t, over.by, format).replace("\u00a0", " ")));
  return ofFigure(r, at < 0 ? column : over.by === "month" ? column.slice(0, column.indexOf(" ")) : "Balance", at, over, format);
}
/** `at`: which of the periods the figure is of. */
export function ofFigure(r: Figures, what: string, at: number, { periods, by, later }: Over, format: Format): Told | null {
  const meant = HEAD[what];
  if (!meant) return null;
  const of = `${r.code}, ${r.name}`;
  const value = (q: number | null | undefined) => ({ text: quantity(q), unit: r.uom, tone: (q ?? 0) < 0 ? ("danger" as const) : undefined });
  const card = (q: number | null | undefined, more: Partial<Told> = {}): Told => ({ sign: "material", title: what, of, value: value(q), ...meant, ...more });
  const carried = (r as Partial<PeriodRow>).carried;

  if (["On Hand", "QC Hold", "Usable"].includes(what)) {
    const held = r.held ?? 0;
    const shares = r.opening === null || r.onHand === null || r.onHand <= 0 ? undefined : [{ of: [{ label: CARD.usable, qty: r.opening, look: "good" as const }, { label: CARD.hold, qty: held, look: "unsure" as const }] }];
    return card(what === "On Hand" ? r.onHand : what === "QC Hold" ? r.held : r.opening, { shares });
  }
  if (what === CARRIED) return card(carried, { facts: r.credit ? [{ label: CARD.late, value: `${quantity(r.credit)} ${r.uom}`, tone: "warning" }] : undefined });
  const t = periods[at];
  if (!t) return null;
  const month = t.last === null ? NO_DATE : headOf(t, by, format);
  const [demand, incoming, balance] = [r.demand[at], r.incoming[at], r.balances[at]];
  // The late deliveries count once: in the first month, or in the period that no day belongs to.
  const credit = !later && (by === "month" ? at === 0 : t.last === null) ? (r.credit ?? 0) : 0;
  const older = at === 0 && !later ? (r.older ?? 0) : 0;
  const need = CARD.need(BY[by].of);
  const chart = { label: `Balance at the end of each ${BY[by].one}, ${r.uom}`, months: periods.map((p) => (p.last === null ? "Late" : p.last ? format.dateShort(p.first) : format.monthShort(p.first))), values: r.balances, at };
  if (what === "Demand") return card(demand, { title: `Demand, ${month}`, shares: demand ? [{ of: [...(older ? [{ label: CARD.older, qty: older, look: "less" as const }] : []), { label: need, qty: demand - older, look: "rest" as const }] }] : undefined, rule: older ? meant.rule : undefined, press: CARD.press.figure });
  if (what === "Incoming") return card(incoming, { title: `Incoming, ${month}`, shares: incoming ? [{ of: [{ label: CARD.incoming, qty: incoming - credit, look: "comes" as const }, ...(credit ? [{ label: CARD.late, qty: credit, look: "unsure" as const }] : [])] }] : undefined, press: CARD.press.figure });
  if (what !== "Balance") return null;
  const before = at ? r.balances[at - 1] : later ? carried : r.opening;
  const known = [before, demand, incoming, balance].every((q) => q != null);
  const lines: Step[] | undefined = known
    ? [
        { label: at ? CARD.before : later ? CARRIED : CARD.usable, qty: before!, look: before! < 0 ? "less" : "good" },
        ...(incoming! - credit ? [{ label: CARD.incoming, qty: incoming! - credit, look: "comes" as const }] : []),
        ...(credit ? [{ label: CARD.late, qty: credit, look: "unsure" as const }] : []),
        ...(older ? [{ label: CARD.older, qty: -older, look: "need" as const }] : []),
        ...(demand! - older ? [{ label: need, qty: older - demand!, look: "need" as const }] : []),
        { label: CARD.left, qty: balance!, look: balance! < 0 ? "less" : "good" },
      ]
    : undefined;
  const end = t.last === null ? "with the late deliveries" : by === "month" ? "at the end of the month" : "at the end of these days";
  const missed = (r as Partial<PeriodRow>).missed?.[at];
  return card(balance, {
    title: `Balance, ${month}`,
    counts: balance == null ? "It is not known: something in the files has to be put right first." : balance < 0 ? `So much is missing ${end}.` : balance === 0 ? `Nothing is left ${end}, and nothing is missing.` : `So much is left ${end}.`,
    lines, months: chart, facts: missed ? [{ label: `Missing on ${format.date(missed.day)}`, value: `${quantity(missed.qty)} ${r.uom}`, tone: "danger" }] : undefined,
    rule: t.last === null ? NO_DATE_MEANS : r.hangs[at] ? `${HANGS.means}.` : undefined, source: from("stock", "receipts", "orders"), press: CARD.press.figure,
  });
}

/** The same figures out of the details of one material, so that its panel and Material Plan have the cards of the lists. */
export function rowOf(m: MaterialDetail): MaterialRow & PeriodRow {
  const each = <K extends keyof MonthLine>(name: K) => m.months.map((t) => t[name]);
  return {
    ...m, category: "", carried: m.months[0]?.opening ?? null, missed: m.months.map((t) => t.missed ?? null),
    demand: each("demand"), incoming: each("incoming"), balances: each("closing"), hangs: each("hangs"), dated: each("dated"), fromStock: each("fromStock"), gaps: each("gap"),
    credit: m.months.reduce((sum, t) => sum + (t.credit ?? 0), 0), older: m.months[0]?.backlog ?? null,
  };
}

/** Of the list of Material Plan, whose columns part what Material Explorer has in one. */
export function ofMonth(r: MaterialRow, column: string, at: number, months: string[], format: Format): Told | null {
  const same: Record<string, string> = { [MONTH.demand]: "Demand", [MONTH.dated]: "Incoming", [MONTH.credit]: "Incoming", [MONTH.closing]: "Balance" };
  if (column in same) return ofFigure(r, same[column]!, at, wholeMonths(months), format);
  const q = { [MONTH.older]: at === 0 ? r.older : 0, [MONTH.fromStock]: r.fromStock[at], [MONTH.gap]: r.gaps[at] }[column];
  if (q == null) return null;
  return {
    sign: "plan", title: `${column}, ${format.monthShort(months[at]!)}`, of: `${r.code}, ${r.name}`, value: { text: quantity(q), unit: r.uom, tone: column === MONTH.gap && q > 0 ? "danger" : undefined }, ...HEAD[column]!,
    ...(column === MONTH.gap && { months: { label: `Balance at the end of each month, ${r.uom}`, months: months.map((m) => format.monthShort(m)), values: r.balances, at } }),
    facts: [{ label: "Demand of the month", value: `${quantity(r.demand[at])} ${r.uom}` }],
  };
}

/** Of Shortage Analysis: one material over all its months. */
export function ofShortage(r: ShortageRow, column: string, format: Format): Told | null {
  const what = { Receipts: "Incoming", Closing: "Closing balance", "First affected start": "Needed by" }[column] ?? column;
  const q = { Usable: r.opening, Demand: r.demand, Incoming: r.incoming, Shortage: r.shortage, "Closing balance": r.closing, "Affected orders": r.waiting }[what];
  const meant = HEAD[what];
  if (!meant || q === undefined) return null;
  const head = { sign: "shortage" as const, title: column, of: `${r.code}, ${r.name}`, value: { text: quantity(q), unit: what === "Affected orders" ? undefined : r.uom, tone: q !== null && (what === "Shortage" ? q > 0 : q < 0) ? ("danger" as const) : undefined }, ...meant, press: CARD.press.name };
  const credit = r.credit ?? 0;
  if (what === "Incoming" && q) return { ...head, counts: "What suppliers deliver and can be used in these months.", shares: [{ of: [{ label: CARD.incoming, qty: q - credit, look: "comes" }, ...(credit ? [{ label: CARD.late, qty: credit, look: "unsure" as const }] : [])] }] };
  if (what === "Demand") return { ...head, counts: "What the open orders of these months still need." };
  if (what === "Closing balance" && [r.opening, r.incoming, r.demand, q].every((x) => x !== null))
    return {
      ...head, counts: q! < 0 ? "So much is missing at the end of these months." : "So much is left at the end of these months.",
      lines: [
        { label: CARD.usable, qty: r.opening!, look: "good" },
        ...(r.incoming! - credit ? [{ label: CARD.incoming, qty: r.incoming! - credit, look: "comes" as const }] : []),
        ...(credit ? [{ label: CARD.late, qty: credit, look: "unsure" as const }] : []),
        { label: CARD.needs, qty: -r.demand!, look: "need" },
        { label: CARD.left, qty: q!, look: q! < 0 ? "less" : "good" },
      ],
    };
  if (what === "Shortage") return { ...head, facts: r.actions.filter((a) => a.qty !== null).map((a) => ({ label: TO_DO[a.kind].label, value: `${quantity(a.qty)} ${r.uom}`, tone: TO_DO[a.kind].tone })) };
  if (what === "Affected orders" && q !== null) return { ...head, value: { text: String(q), unit: q === 1 ? ORDERS.one : ORDERS.other }, facts: r.first ? [{ label: "The first starts", value: format.date(r.first) }] : [] };
  return head;
}
