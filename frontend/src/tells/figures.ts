/** The cards of the figures of a material in a list: each is made of what its row says already, and nothing is worked out a second way. */
import type { Format } from "hadi-ui";
import type { Figures, MaterialRow, ShortageRow } from "../api/materials";
import { quantity } from "../quantity";
import { HANGS, ORDERS } from "../words";
import { TO_DO } from "../words/actions";
import { MONTH } from "../words/plan";
import { CARD, HEAD, from } from "../words/tells";
import type { Step, Told } from "./told";

/** Of Material Explorer: “Demand Dec 2026”. Of half months and weeks, or from a later month on, only what stands there is said (`whole`). */
export function ofColumn(r: Figures, column: string, months: string[], whole: boolean, format: Format): Told | null {
  const at = months.findIndex((m) => column.endsWith(` ${format.monthShort(m)} ${m.slice(0, 4)}`));
  return ofFigure(r, at < 0 ? column : column.slice(0, column.indexOf(" ")), at, months, whole, format);
}
/** `months`: the first day of each. `at`: which of them the figure is of. */
export function ofFigure(r: Figures, what: string, at: number, months: string[], whole: boolean, format: Format): Told | null {
  const meant = HEAD[what];
  if (!meant) return null;
  const of = `${r.code}, ${r.name}`;
  const value = (q: number | null | undefined) => ({ text: quantity(q), unit: r.uom, tone: (q ?? 0) < 0 ? ("danger" as const) : undefined });
  const card = (q: number | null | undefined, more: Partial<Told> = {}): Told => ({ sign: "material", title: what, of, value: value(q), ...meant, ...more });

  if (["On Hand", "QC Hold", "Usable"].includes(what)) {
    const held = r.held ?? 0;
    const shares = r.opening === null || r.onHand === null || r.onHand <= 0 ? undefined : [{ of: [{ label: CARD.usable, qty: r.opening, look: "good" as const }, { label: CARD.hold, qty: held, look: "unsure" as const }] }];
    return card(what === "On Hand" ? r.onHand : what === "QC Hold" ? r.held : r.opening, { shares });
  }
  if (at < 0 || !whole) return null;
  const month = `${format.monthShort(months[at]!)} ${months[at]!.slice(0, 4)}`;
  const [demand, incoming, balance] = [r.demand[at], r.incoming[at], r.balances[at]];
  const credit = at === 0 ? (r.credit ?? 0) : 0;
  const older = at === 0 ? (r.older ?? 0) : 0;
  const chart = { label: `Balance at the end of each month, ${r.uom}`, months, values: r.balances, at };
  if (what === "Demand") return card(demand, { title: `Demand, ${month}`, shares: demand ? [{ of: [...(older ? [{ label: CARD.older, qty: older, look: "less" as const }] : []), { label: CARD.need, qty: demand - older, look: "rest" as const }] }] : undefined, rule: older ? meant.rule : undefined, press: CARD.press.figure });
  if (what === "Incoming") return card(incoming, { title: `Incoming, ${month}`, shares: incoming ? [{ of: [{ label: CARD.incoming, qty: incoming - credit, look: "comes" as const }, ...(credit ? [{ label: CARD.late, qty: credit, look: "unsure" as const }] : [])] }] : undefined, press: CARD.press.figure });
  if (what !== "Balance") return null;
  const before = at ? r.balances[at - 1] : r.opening;
  const known = [before, demand, incoming, balance].every((q) => q != null);
  const lines: Step[] | undefined = known
    ? [
        { label: at ? CARD.before : CARD.usable, qty: before!, look: before! < 0 ? "less" : "good" },
        ...(incoming! - credit ? [{ label: CARD.incoming, qty: incoming! - credit, look: "comes" as const }] : []),
        ...(credit ? [{ label: CARD.late, qty: credit, look: "unsure" as const }] : []),
        ...(older ? [{ label: CARD.older, qty: -older, look: "need" as const }] : []),
        ...(demand! - older ? [{ label: CARD.need, qty: older - demand!, look: "need" as const }] : []),
        { label: CARD.left, qty: balance!, look: balance! < 0 ? "less" : "good" },
      ]
    : undefined;
  return card(balance, {
    title: `Balance, ${month}`,
    counts: balance == null ? "It is not known: something in the files has to be put right first." : balance < 0 ? "So much is missing at the end of the month." : balance === 0 ? "Nothing is left at the end of the month, and nothing is missing." : "So much is left at the end of the month.",
    lines, months: chart, rule: r.hangs[at] ? `${HANGS.means}.` : undefined, source: from("stock", "receipts", "orders"), press: CARD.press.figure,
  });
}

/** Of the list of Material Plan, whose columns part what Material Explorer has in one. */
export function ofMonth(r: MaterialRow, column: string, at: number, months: string[], format: Format): Told | null {
  const same: Record<string, string> = { [MONTH.demand]: "Demand", [MONTH.older]: "Demand", [MONTH.dated]: "Incoming", [MONTH.credit]: "Incoming", [MONTH.closing]: "Balance" };
  if (column in same) return ofFigure(r, same[column]!, at, months, true, format);
  const q = { [MONTH.fromStock]: r.fromStock[at], [MONTH.gap]: r.gaps[at] }[column];
  if (q == null) return null;
  return {
    sign: "plan", title: `${column}, ${format.monthShort(months[at]!)}`, of: `${r.code}, ${r.name}`, value: { text: quantity(q), unit: r.uom, tone: column === MONTH.gap && q > 0 ? "danger" : undefined }, ...HEAD[column]!,
    ...(column === MONTH.gap && { months: { label: `Balance at the end of each month, ${r.uom}`, months, values: r.balances, at } }),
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
