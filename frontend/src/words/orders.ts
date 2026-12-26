/** The words of an order: its state of page 12, what holds it, and why it did not start. */
import type { Cause, Kind, OrderHead, OrderRow, Reason, State, Why } from "../api/orders";
import { FAULT, FINDING, type Tone } from "../words";
import { ACTIONS, DATA_ISSUE } from "./actions";

/** Wherever an order or a delivery hangs on a late delivery without a new date (C24). */
export const UNCONFIRMED = "Overdue Incoming — Delivery Date Unconfirmed";
/** The same where there is no room for it: on the button of the filter and in a row. The whole of it stands in the title. */
export const UNCONFIRMED_SHORT = "Delivery date unconfirmed";

/** The five states of page 12, and “No material lines”. `none`: what an empty view of it says. */
export const STATE: Record<State, { label: string; tone: Tone; means: string; none: string }> = {
  data: { label: DATA_ISSUE, tone: "unknown", means: "Something is unknown, or a material is covered only with a late delivery that has no confirmed date.", none: "No order has a data issue" },
  short: { label: "Uncovered Shortage", tone: "danger", means: "Something is covered by neither stock nor an open delivery.", none: "No order has an uncovered shortage" },
  late: { label: "Late Material", tone: "warning", means: "Everything has a date, some of it after the start.", none: "No order waits for late material" },
  covered: { label: "Covered by Incoming", tone: "info", means: "What is not in stock arrives in time.", none: "No order is covered by incoming deliveries" },
  ready: { label: "Ready Now", tone: "success", means: "Stock covers what it asks for. Excluded materials and what was taken off as written twice are not asked for.", none: "No order is ready" },
  none: { label: "No material lines", tone: "neutral", means: "It waits for no material: it has no raw material and no consumable, or they are excluded, taken off as written twice, or there with a quantity of 0.", none: "Every order asks for material" },
};
/** The views of MO Readiness, in the order of the book (p18). */
export const VIEWS: { id: State | "all"; label: string; means: string; none: string }[] = [
  { id: "all", label: "All", means: "Every open order of the period, the earliest start first.", none: "No order is open" },
  ...(["data", "short", "late", "covered", "ready", "none"] as const).map((id) => ({ id, label: STATE[id].label, means: STATE[id].means, none: STATE[id].none })),
];

/**
 * What to do about it. One name on the button of a row and in the panel. The server never says
 * `hold` and `come` as a kind: a page puts the first before a `buy` whose `held` is more than 0, and the second in
 * place of an `advance` with `come`.
 */
export const TODO: Record<Kind | "hold" | "come", { label: string; tone: Tone }> = {
  check: { label: "Put right in Odoo", tone: ACTIONS.verify.tone },
  start: { label: "Set the starts right", tone: ACTIONS.late.tone },
  hold: { label: "Ask quality", tone: ACTIONS.hold.tone },
  buy: { label: "Buy", tone: ACTIONS.purchase.tone },
  confirm: { label: "Ask for a new date", tone: ACTIONS.late.tone },
  advance: { label: "Ask for an earlier day", tone: ACTIONS.expedite.tone },
  come: { label: "Ask when it arrives", tone: ACTIONS.late.tone },
};
/** Under `come`, in place of the day it may arrive on. */
export const COME = "It was due by today. Has it left, and when does it arrive?";
/** In place of the components of an order without a Start, or beside those of the others: `noStart` of the panel. */
export const NO_START = (refs: string[]) => `${refs.join(", ")} ${refs.length === 1 ? "has" : "have"} no Start, so what ${refs.length === 1 ? "it asks" : "they ask"} for is not known here.`;
/** Beside what a search by component found: `notSearched` of the list. */
export const NOT_SEARCHED = (n: number) => `${n} ${n === 1 ? "order has" : "orders have"} no Start, so ${n === 1 ? "its" : "their"} components were not searched.`;
/** Under the name of what holds it, where no supplier stands. */
export const HELD: Record<"buy" | "start" | "unnamed", string> = {
  buy: "Not ordered",
  start: "The part starts after the order",
  unnamed: "Supplier not named",
};

/** Why an order is to check, asks for no material or has no day. `says`: in a cell. What to do about a fault is a sentence of the server (`check.next`). */
const unread = (what: string) => ({ says: FINDING[what]!.label, means: "Until it is there, nobody can say what the order waits for." });
export const WHY: Record<Why | Cause, { says: string; means: string }> = {
  no_components: { says: "Order without components", means: "What it needs is not known, so it is never ready." },
  no_start: { says: "No start date", means: "Its material is not planned until it has one." },
  line_unread: { says: "A component that cannot be read", means: "One of its lines has no code, quantity, unit or category." },
  no_category: unread("no_category"),
  no_code: unread("no_code"),
  no_quantity: unread("no_quantity"),
  no_unit: unread("no_unit"),
  incoming_differs: { says: "Deliveries and stock report differ", means: "Until they agree, Nexus says neither buy nor bring forward." },
  no_stock: { says: "Not in the stock file", means: FAULT.no_stock! },
  unit: { says: "Another unit than the stock", means: FAULT.unit! },
  stock_value: { says: "Stock without a quantity or unit", means: FAULT.stock_value! },
  same_rank: { says: "Two orders with the same turn", means: FAULT.same_rank! },
  no_rank: { says: "Order number that cannot be read", means: FAULT.no_rank! },
  start: { says: "The part starts after the order", means: "The two starts do not fit, so no delivery can free the order." },
  no_material: { says: "No raw material and no consumable", means: "It asks for no raw material and no consumable." },
  zero: { says: "Asks for 0 of its material", means: "Its raw material and consumables stand in the file with a quantity of 0." },
  left_out: { says: "All its materials are excluded", means: "Every material it asks for is excluded, so it waits for none." },
  written_twice: { says: "Written twice with another order", means: "All it asks for is written in another order too, and was taken off here. The other one asks for it." },
  twice_left_out: { says: "Written twice, and the rest excluded", means: "Some of what it asks for is written in another order too, and was taken off here. All the rest is excluded, so it waits for none." },
  uncovered: { says: "Not covered", means: "No day can be given before everything is ordered." },
  date_unconfirmed: { says: UNCONFIRMED, means: "No day can be given before the supplier names one." },
};

export const SEC_FROM: Record<OrderRow["secFrom"], string> = {
  direct: "From the classification of the product",
  sales_line: "From the sales line of the order",
  ambiguous: "The sales line has more than one, so none is named",
  unassigned: "The files name none",
};

/** When it starts, held against the day of the files. `come`, `old` and `recent` have passed; `soon` holds them too. */
export const START: Record<"come" | "recent" | "old" | "soon" | "later", string> = {
  come: "Start has come",
  recent: "Start passed within 30 days",
  old: "Start more than 30 days ago",
  soon: "Starts within 30 days, or has come",
  later: "Starts after 30 days",
};
/** An order whose Start is long past is asked about; the others only want to be explained. */
export const ASK_WHY = { old: "Still needed?", other: "Say why" };
/** The same for all that are ticked. */
export const SAY_WHY = (orders: string) => `Say why ${orders} did not start`;
/** The part of the panel that says what holds the order and who has to answer. */
export const WHAT_TO_DO = "What to do";

/** Why it did not start (R032). `back` takes the reason back. */
export const NOT_STARTED: Record<Reason, string> = {
  waits: "Waits for a part or a machine",
  started: "Started, Odoo is not up to date",
  postponed: "Postponed",
  not_needed: "Not needed any more",
  other: "Another reason",
  back: "Take the reason back",
};

export const ALONE = { label: "One thing holds it", means: "One answer, and it can start" };
/** Inside Data Issue: the filter and the mark of those that wait for a confirmed date (p17). */
export const WAITS_FOR_DATE = { label: UNCONFIRMED, means: "It counts on a late delivery, and the supplier has given no new date." };
export const PART_OF = "part of another";
export const NOTHING = "Nothing";

/** In a row: why there is no day on which the order can start (p18). */
export const NO_DAY = (why: Why) => (why === "date_unconfirmed" ? UNCONFIRMED_SHORT : WHY[why].says);
/** In the panel, after the state: whether it can start, and when. `day` writes a date, `days` a number of them. */
export function canStart(o: OrderHead, day: (iso: string) => string, days: (n: number) => string): string {
  if (o.why === "date_unconfirmed") return `${WAITS_FOR_DATE.means.slice(0, -1)}, so no day can be promised.`;
  if (o.why === "uncovered") return `${STATE.short.means} ${WHY.uncovered.means}`;
  if (o.status === "none") return WHY[o.why || "no_material"].means;
  if (o.why) return `${WHY[o.why].says}. ${WHY[o.why].means}`;
  if (o.status === "ready") return o.leftOut ? "Stock covers all that is not excluded." : "Stock covers what it asks for.";
  const from = o.ready ? `It can start on ${day(o.ready)}` : "";
  if (o.status === "late") return `${STATE.late.means} ${from}${o.lateDays ? `, ${days(o.lateDays)} late` : ""}.`;
  return `${STATE[o.status].means}${from && ` ${from}.`}`;
}

/** What a filter of the address is called on its control. */
export const FILTER = {
  search: "Order, product, material",
  start: "Any start",
  noStart: "No start date",
  held: "Held by anything",
  odoo: "Any state in Odoo",
};
/** Where a search found nothing. */
export const NONE_FITS = { title: "No order fits", means: "A component is found by a part of its code, from two letters on." };
/** At the foot of a list that was searched: rows of which nothing in sight says why they are there. */
export const THROUGH = (orders: string, n: number, code: string) => `${orders} ${n === 1 ? "asks" : "ask"} for a component with “${code}” in its code.`;

/** Writing why orders did not start. The number is said before anything is written. */
export const REASON_FORM = {
  title: (orders: string) => `Why did ${orders} not start?`,
  write: (orders: string) => `Write it for ${orders}`,
  over: (orders: string) => `Write it over that, for ${orders}`,
  done: (orders: string) => `The reason of ${orders} is written.`,
  back: (orders: string) => `The reason of ${orders} is taken back.`,
  replaces: (n: number) => `${n} of them already ${n === 1 ? "has" : "have"} a reason. The new one takes its place, and the record of changes keeps the old one.`,
  /** Filled in by Ask AI over one that stands there already. */
  stands: (what: string, words: string, by: string, on: string) => `A reason stands there already: ${what}${words && `, “${words}”`}${by && `, ${by}`}, ${on}. What is filled in here takes its place, and the record of changes keeps the old one.`,
  most: 500,
  tooMany: (n: string) => `A reason goes to 500 orders at once, and ${n} are ticked. Tick fewer.`,
  letters: 300,
};
