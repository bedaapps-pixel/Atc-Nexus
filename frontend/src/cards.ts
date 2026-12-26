/**
 * What a card of a dashboard shows (T132): the answer of the server for it (`look`), or what the page draws itself of the
 * plan it has read, and where each part of it leads. A way is there only where the page behind it lists the very rows
 * that were counted: under a slicer that this page cannot take, there is none.
 */
import type { Format } from "hadi-ui";
import { to, type OrdersAt } from "./addresses";
import type { Drawn } from "./api/ai";
import type { ApiError } from "./api/call";
import type { Board, Weeks } from "./api/board";
import type { Cell, Figure, Head, Listed, Picked, Shown } from "./api/dashboard";
import type { By } from "./api/materials";
import type { State } from "./api/orders";
import type { Overview } from "./api/overview";
import { answersOf, flowOf, nameOf, type Answer, type Flow, type Part } from "./board";
import type { Card, Kind, Slicer } from "./dashboard";
import { isWords } from "./ai";
import { labelsOf, seriesOf } from "./drawn";
import { named } from "./pages/periods";
import type { Drawn as Series } from "./Plot";
import { quantity } from "./quantity";
import { monthsAfter, reaching, type Months } from "./range";
import type { Sight } from "./sight";
import { GROUP, MATERIALS, NONE, ORDERS } from "./words";
import { LATE_LINES, NO_SUPPLIER, UNASSIGNED } from "./words/buying";
import { CARD, NO_START, READY, TODO_SHORT } from "./words/dashboard";
import { HELD, STATE } from "./words/orders";
import { FLOW } from "./words/overview";

export interface Chart {
  labels: string[];
  /** They are names and no days, so none is left out. */
  names: boolean;
  series: Series[];
  unit: string;
  /** What is counted, where that is one thing. */
  noun: string;
  hrefs?: (string | null)[];
  /** Its labels are parts of one whole: each thing counts once, and none is left out. */
  whole?: boolean;
  /** Its colours are parts of each label, and need their names also where the slicers left one of them. */
  parts?: boolean;
  /** Its labels are periods, and one goes into them (A146). */
  time?: InTime;
}
/** The two ready cards over dates. */
export type OverTime = "starts" | "below";
export interface FromNear {
  /** Some of the months in a finer cut. */
  read: (at: Sight, signal: AbortSignal) => Promise<Chart>;
  /** Of which plan, months and choices it is: when this is another one, it is read again. */
  of: string;
  /** The card itself still stands there with those of before: it is read first. */
  waits: boolean;
}
export interface InTime {
  of: OverTime;
  by: By;
  /** The first day of each label. Empty: it has none, as the orders without a Start. */
  days: string[];
}
export interface Piece {
  title: string;
  about: string;
  /** The colour before a figure. */
  part?: Part;
  /** The slicers that are on and do not touch it. */
  notBy: Slicer[];
  refused?: string;
  /** Its own source could not be read, and this asks for it again. */
  failed?: { words: string; again: () => void };
  /** Without this and all that follows it is still being worked out. */
  empty?: true;
  chart?: Chart;
  figure?: Figure & { href?: string | null; noun: string };
  list?: Listed & { noun: { one: string; other: string } };
  flow?: { flow: Flow; found: Answer[] };
  /** To all that is counted in it, in words. */
  all?: { href: string; says: string };
}
type Source<T> = { data: T | null; failed?: Piece["failed"] };
export interface Known {
  /** Of the orders. */
  months: Months;
  /** Of the materials: three where one was asked for. */
  materials: Months;
  cutoff: string;
  picked: Picked;
  format: Format;
  overview: Overview;
  board: Source<Board>;
  weeks: Source<Weeks>;
  /** Asks for the figures once more. */
  again: () => void;
  /** The two cards over dates, looked at from near. */
  near: Record<OverTime, FromNear>;
  onStop: (e: ApiError) => void;
}

/** All series of a label in one figure. Null: none of them is known. */
export const sums = ({ labels, series }: Pick<Chart, "labels" | "series">): (number | null)[] =>
  labels.map((_, i) => series.reduce((sum: number | null, s) => (s.values[i] === null || s.values[i] === undefined ? sum : (sum ?? 0) + s.values[i]), null));

/** Where each part of a whole begins and ends in it, from 0 to 1. */
export function shares(values: number[]): [number, number][] {
  const sum = values.reduce((a, b) => a + b, 0) || 1;
  let from = 0;
  return values.map((v) => [from, (from += v / sum)]);
}

/** Beside the late lines: of how many suppliers they are. */
const LATE_BY = "Suppliers";
const TIME: Drawn["labelKind"][] = ["date", "month"];
const PARTS_MOST = 12;
const CRITICAL_MOST = 10;
/** What the server writes under what has no month: here an order without a Start. */
const NOT_KNOWN = "Not known";
/** What the server writes over what is from before the first month: without the year it has room beside the others. */
const EARLIER = /^(Before \w+) \d{4}$/;

/** The ways to draw this chart, the usual one first. */
export function kindsOf({ series, names, labels, parts, whole }: Chart): Kind[] {
  // What is below 0 is no part of a whole, and nothing stands on it.
  const above = series.every((s) => s.values.every((v) => v === null || v >= 0));
  if (series.length > 1 || parts) return [parts && above ? "stacked" : "bars", "line", "table"];
  const ring = whole && above && labels.length <= PARTS_MOST && series[0]?.values.some((v) => v);
  return ["bars", "lying", ...(names ? [] : (["line"] as const)), ...(names || !above ? [] : (["area"] as const)), ...(ring ? (["ring"] as const) : []), "table"];
}

/** What stands in a column or in a figure. Nothing there is a dash, and what nobody knows is never 0. */
export function said(value: Cell | undefined, kind: Head["kind"], format: Format): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return CARD.unknown;
  if (typeof value === "number") return quantity(value);
  return (kind === "date" || kind === "month") && !isWords(value, kind) ? format[kind](value) : value;
}

// ------------------------------------------------------------------ the ways

/** The slicers as MO Readiness filters them. Null: it cannot list these very orders. */
export function ordersBy(picked: Picked, cutoff: string): OrdersAt | null {
  const at: OrdersAt = {};
  for (const [id, chosen] of Object.entries(picked) as [Slicer, string[]][]) {
    if (!chosen.length) continue;
    const one = chosen[0]!;
    if (chosen.length > 1) return null;
    if (id === "group") at.group = one === GROUP.none ? NONE : one;
    else if (id === "state") at.view = (Object.keys(STATE) as State[]).find((s) => STATE[s].label === one);
    // What is from before the files has no month there, and the month of the files begins with their day.
    else if (id === "month" && (one === "none" || one > cutoff.slice(0, 7))) at.start = one as OrdersAt["start"];
    else return null;
  }
  return at;
}
const supplierOf = (name: string, months: Months) => (name === HELD.unnamed || !name ? null : to.supplier(`supplier:${name}`, months));

/** What a cell of a list opens: its order, its material in its unit, or its supplier. */
export function opens({ names }: Head, value: Cell, row: Cell[], columns: Head[], { months, materials }: Pick<Known, "months" | "materials">): string | null {
  if (typeof value !== "string") return null;
  if (names === "O") return to.order(value, months);
  if (names === "S") return UNNAMED.has(value) ? null : supplierOf(value, materials);
  const uom = row[columns.findIndex((c) => c.id === "uom")];
  return names === "M" ? (typeof uom === "string" ? to.material({ code: value, uom }, materials) : to.materials({ q: value, months: materials })) : null;
}
/** They stand in the column of the supplier and name nobody (`NAMELESS` in backend/ai/tables.py). */
const UNNAMED = new Set<string>([HELD.unnamed, NO_SUPPLIER.label, UNASSIGNED.label]);

// ------------------------------------------------------------------ the pieces

export function pieceOf(card: Pick<Card, "of" | "title">, shown: Shown | undefined, k: Known): Piece {
  const ready = typeof card.of === "string" ? READY[card.of] : undefined;
  const base = { title: card.title || (ready?.title ?? ""), about: ready?.about ?? "", part: ready?.part, notBy: (shown && "notBy" in shown && shown.notBy) || [] };
  if (!shown) return base;
  if ("refused" in shown) return { ...base, ...(shown.again ? { failed: { words: shown.refused, again: k.again } } : { refused: shown.refused }) };
  const drawn = typeof card.of === "string" ? DRAWN[card.of] : undefined;
  if (drawn) return { ...base, ...drawn(k, "orders" in shown ? shown.orders : null) };
  const noun = "noun" in shown && shown.noun ? shown.noun : (["", ""] as [string, string]);
  const own = ready ? null : words(shown);
  const said = { ...base, about: own ?? base.about };
  if ("empty" in shown) return { ...said, empty: true };
  if ("columns" in shown) return { ...said, list: { ...shown, noun: { one: noun[0], other: noun[1] } } };
  if ("figure" in shown) return { ...said, figure: { ...shown.figure, beside: card.of === "late_lines" ? shown.figure.beside.map((b) => ({ ...b, head: LATE_BY })) : shown.figure.beside, noun: noun[1], href: ready && shown.figure.value ? FIGURE[card.of as string]?.(k) : null } };
  if (!("chart" in shown)) return said;
  const { chart } = shown;
  const ofStart = chart.labelKind === "month" && shown.table === "readiness";
  const series = seriesOf(chart, "bar");
  const time = card.of === "starts" ? timeOf(chart.labels) : undefined;
  const drawing = {
    labels: labelsOf(chart, k.format).map((l) => (!ofStart ? l : l === NOT_KNOWN ? NO_START : l.replace(EARLIER, "$1"))),
    series: card.of === "late" ? series.map((s) => ({ ...s, look: "unsure" as const })) : series, // as on the first page
  };
  const all = ready && ALL[card.of as string]?.(k, drawing);
  return {
    ...said,
    about: cutOf(chart, said.about, k.format),
    chart: { ...chartOf(chart, noun[1], k.format), ...drawing, time, hrefs: ready && chart.labels.map((l) => (typeof l === "string" ? (WAYS[card.of as string]?.(l, k) ?? null) : null)) },
    all: all && all.href ? { href: all.href, says: all.says } : undefined,
  };
}
type Given = Omit<Extract<Shown, { chart: unknown }>["chart"], "title" | "about">;
/** What the server worked out, as it is drawn. `noun`: what is counted. */
export const chartOf = (of: Given, noun: string, format: Format): Chart => ({
  labels: labelsOf(of, format), series: seriesOf(of, "bar"), whole: of.whole, names: !TIME.includes(of.labelKind), unit: of.unit, noun: of.unit ? "" : noun, parts: of.parts,
});
/** What is said of it, and before that how many of its labels a limit left. */
export const cutOf = ({ cut, labels }: Given, about: string, format: Format) =>
  cut === undefined ? about : [cut ? CARD.cut(format.number(labels.length), format.number(cut)) : CARD.cutSome, about].filter(Boolean).join(" ");
/** Months one after the other: under a slicer that chose some of them there is no time to go along. What is from before them leads into the first. */
function timeOf(labels: Drawn["labels"]): InTime | undefined {
  const days = labels.filter((l): l is string => typeof l === "string" && !isWords(l, "month"));
  const first = days[0];
  if (!first || days.some((d, i) => d !== monthsAfter(first)[i])) return undefined;
  return { of: "starts", by: "month", days: labels.map((l) => (typeof l !== "string" || l === NOT_KNOWN ? "" : isWords(l, "month") ? first : l)) };
}
/** The orders by the parts of a month. They lead nowhere: MO Readiness has the months of a Start, and nothing finer. */
export function startsFrom(shown: Shown | undefined, at: Sight, format: Format): Chart | null {
  if (!shown || !("chart" in shown) || !shown.chart.ends) return null;
  const { chart } = shown;
  const days = chart.labels as string[];
  return { labels: days.map((first, i) => named({ first, last: chart.ends![i]! }, at.by, format)), series: seriesOf(chart, "bar"), names: false, unit: "", noun: ORDERS.other, parts: true, time: { of: "starts", by: at.by, days } };
}
/** How many materials are below zero at the end of each week, or of each day of one month. What nobody knows is left out. */
export function belowOf({ weeks, below }: Weeks, by: By, format: Format): Chart {
  const known = weeks.flatMap((w, i) => (w.first === null || below[i] === null || below[i] === undefined ? [] : [{ first: w.first, last: w.last, n: below[i] }]));
  return {
    labels: known.map((w) => format.dateShort(w.last)), names: false, unit: "", noun: MATERIALS.other,
    series: [{ name: upper(MATERIALS.other), values: known.map((w) => w.n), look: "less", as: "bar" }],
    time: { of: "below", by, days: known.map((w) => w.first) },
  };
}
const upper = (noun: string) => noun[0]!.toUpperCase() + noun.slice(1);
const words = (shown: Shown) => ("columns" in shown ? shown.about : "figure" in shown ? shown.figure.about : "chart" in shown ? shown.chart.about : "");

const sliced = ({ picked }: Known, ...by: Slicer[]) => by.some((x) => picked[x]?.length);
const listed = (k: Known, at: OrdersAt) => {
  const by = ordersBy(k.picked, k.cutoff);
  // One that says the same twice, such as a state under its own slicer, is left to the slicer.
  return by && !Object.keys(at).some((x) => x in by) ? to.orders({ view: "all", months: k.months, ...by, ...at }) : null;
};
const oneSupplier = ({ picked }: Known) => (picked.supplier?.length ? (picked.supplier.length === 1 && !UNNAMED.has(picked.supplier[0]!) ? `supplier:${picked.supplier[0]}` : null) : undefined);
const lateOf = (k: Known) => {
  const supplier = oneSupplier(k);
  return supplier === null ? null : to.procurement({ action: "late", months: k.materials, supplier });
};
/** Where a ready figure leads. */
const FIGURE: Record<string, (k: Known) => string | null> = {
  ready: (k) => listed(k, { view: "ready" }),
  short: (k) => listed(k, { view: "short" }),
  late_lines: lateOf,
};
/** Where one label of a ready chart leads. */
const WAYS: Record<string, (label: string, k: Known) => string | null> = {
  starts: (month, k) => (/^\d/.test(month) && month.slice(0, 7) > k.cutoff.slice(0, 7) ? listed(k, { start: month.slice(0, 7) as OrdersAt["start"] }) : month === NOT_KNOWN ? listed(k, { start: "none" }) : null),
  late: (name, k) => (UNNAMED.has(name) ? null : supplierOf(name, k.materials)),
  groups: (group, k) => listed(k, { group: group === GROUP.none ? NONE : group }),
};
/** Under a ready chart. In the first two each order is counted once, so how many they are stands there; the third shows the first suppliers alone. */
const everyOrder = (k: Known, of: Pick<Chart, "labels" | "series">) => ({ href: listed(k, {}), says: CARD.see(k.format.count(sums(of).reduce((all: number, v) => all + (v ?? 0), 0), ORDERS)) });
const ALL: Record<string, (k: Known, of: Pick<Chart, "labels" | "series">) => { href: string | null; says: string }> = {
  starts: everyOrder,
  groups: everyOrder,
  late: (k) => ({ href: lateOf(k), says: CARD.see(`the ${LATE_LINES.other}`) }),
};
const OF_MATERIALS = CARD.see(`the ${MATERIALS.other}`);

/** What the page draws itself. `orders`: the `n` of those that the slicers leave, null for all. */
const DRAWN: Record<string, (k: Known, orders: number[] | null) => Partial<Piece>> = {
  flow: (k, orders) =>
    of(k.board, (board) => {
      const rows = left(board, orders);
      const found = answersOf(board, rows);
      return rows.length ? { flow: { flow: flowOf(board, rows, found), found } } : { empty: true };
    }),
  answers: (k, orders) =>
    of(k.board, (board) => {
      const single = answersOf(board, left(board, orders)).filter((a) => a.frees);
      const names = single.map(({ who }) => (who.material ? FLOW.buy(nameOf(who)) : nameOf(who)));
      const href = ({ who }: Answer) => (sliced(k, "group", "state", "month", "supplier") ? null : to.orders({ view: "all", months: k.months, held: who.key, alone: true }));
      const drawn = counted(names, single.map((a) => a.frees), "good", ORDERS.other, single.map(href));
      return { ...drawn, chart: drawn.chart && { ...drawn.chart, whole: true } };
    }),
  todo: ({ overview: { pairs }, materials: months }) => {
    const actions = Object.keys(TODO_SHORT) as (keyof typeof TODO_SHORT)[];
    const at = (action?: (typeof actions)[number]) => to.procurement({ view: "material", action, months });
    const looks = { purchase: "less", late: "unsure", expedite: "ahead", hold: "need" } as const;
    const drawn = counted(actions.map((a) => TODO_SHORT[a]), actions.map((a) => pairs[a]), "need", MATERIALS.other, actions.map((a) => (pairs[a] ? at(a) : null)));
    return { ...drawn, chart: drawn.chart && { ...drawn.chart, series: drawn.chart.series.map((s) => ({ ...s, looks: actions.map((a) => looks[a]) })) }, all: { href: at(), says: OF_MATERIALS } };
  },
  critical: ({ overview: { critical }, materials, cutoff }) => {
    // Another view of this page may have asked for all of them.
    const ten = critical.rows.slice(0, CRITICAL_MOST);
    return {
      ...counted(ten.map((m) => m.code), ten.map((m) => m.orders), "less", ORDERS.other, ten.map((m) => to.short(m, reaching(materials, cutoff)))),
      all: { href: to.shortages({ months: reaching(materials, cutoff) }), says: OF_MATERIALS },
    };
  },
  below: (k) =>
    of(k.weeks, (weeks) => {
      const chart = belowOf(weeks, "week", k.format);
      return { ...(chart.series[0]!.values.some(Boolean) ? { chart } : { empty: true as const }), all: { href: to.runShort(k.months), says: OF_MATERIALS } };
    }),
};
const of = <T,>({ data, failed }: Source<T>, drawn: (data: T) => Partial<Piece>): Partial<Piece> => (data ? drawn(data) : failed ? { failed } : {});
const left = ({ orders }: Board, chosen: number[] | null) => {
  const some = chosen && new Set(chosen);
  return orders.n.flatMap((n, i) => (!some || some.has(n) ? [i] : []));
};
const counted = (labels: string[], values: number[], look: Series["look"], noun: string, hrefs?: (string | null)[]): Partial<Piece> =>
  values.some((v) => v) ? { chart: { labels, names: true, series: [{ name: upper(noun), values, look, as: "bar" }], unit: "", noun, hrefs } } : { empty: true };
