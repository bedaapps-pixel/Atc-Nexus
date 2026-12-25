/** The words of Overview (p17, T129): its six figures, its two views and its lists. The states are those of words/orders, the actions those of words/actions. */
import type { Action } from "../api/buying";
import type { Part } from "../board";
import { DATA_ISSUE } from "./actions";
import { STATE, UNCONFIRMED } from "./orders";

/** The periods of page 17: the month of the files, three months, six months. */
export const SPANS = [1, 3, 6];
export const span = (months: number, first: string) => (months === 1 ? first : `${months} months`);
/** The fourth choice: a range of one's own, by its first and its last month. */
export const OWN = { id: "own", label: "Own range", first: "First month", last: "Last month", from: (month: string) => `From ${month}`, to: (month: string) => `To ${month}` };
/** Which months the figures cover. `materials` only where they cover others than the orders: for one month that one and the next two. */
export const COVERS = (orders: string, materials?: string, later = false) =>
  later ? `${orders}. Orders that start before are left out. Those without a Start and late deliveries have no month, so they are in every period.` : materials ? `Orders: ${orders}, with every open order from before. Materials and suppliers: ${materials}.` : `${orders}, with every open order from before`;

/** The three views of the page. */
export const WAYS = { answers: "Who frees them", weeks: "Week by week", mine: "My dashboard" };
export const GROUP_PICK = "Product group";
/** A product group chooses orders. What a material or a supplier needs is that of the whole plant, and the page says so. */
export const WHOLE_PLANT = "whole plant";

/** The six figures of page 17 (R027 for the late ones). Under each stands what it counts. */
export const BAND = {
  label: "Where we stand",
  of: (orders: string) => `of ${orders}`,
  more: (n: string, day: string) => `${n} more than in the plan of ${day}`,
  fewer: (n: string, day: string) => `${n} fewer than in the plan of ${day}`,
  same: (day: string) => `as many as in the plan of ${day}`,
  first: (n: number) => (n === 0 ? "no order has all its material yet" : `stock covers all ${n === 1 ? "it needs" : "they need"}`),
  would: (n: string) => `${n} more would wait for nothing else`,
  plans: (n: number) => `The last ${n} plans`,
  trend: (says: string[]) => `Ready Now in the last ${says.length} plans: ${says.join(", ")}`,
};
// Many materials have a delivery that comes, only a smaller one: never say of an order or a material that nothing is ordered.
export const OF_SHORT = (one: boolean) => `${one ? "order needs" : "orders need"} more than stock and open deliveries cover`;
export const OF_MATERIALS: Record<Exclude<Action, "verify">, { one: string; other: string }> = {
  expedite: { one: "material comes after a Start", other: "materials come after a Start" },
  late: { one: "material is past its delivery day", other: "materials are past their delivery day" },
  hold: { one: "material has stock on hold that may help", other: "materials have stock on hold that may help" },
  purchase: { one: "material needs more than stock and open deliveries cover", other: "materials need more than stock and open deliveries cover" },
};
/** Every late delivery is asked about, and how many of them orders need is said beside it (R027). */
export const NEEDED = (n: string, unsure: string) => `orders need ${n} of them${unsure && `, and of ${unsure} it is not known`}`;

/** The parts an order can be in: the states of page 12, with Data Issue in two. `short`: where there is little room. */
export const PART: Record<Part, { label: string; short: string; means: string }> = {
  ready: { ...STATE.ready, short: STATE.ready.label, means: "Stock covers what it asks for." },
  covered: { ...STATE.covered, short: "Covered" },
  late: { ...STATE.late, short: "Late" },
  confirm: { label: `${DATA_ISSUE}: no date`, short: "No date", means: `${UNCONFIRMED}. It counts on a late delivery without a new date.` },
  short: { ...STATE.short, short: "Shortage" },
  fix: { label: `${DATA_ISSUE}: files`, short: "Files", means: "Something in the files is missing or does not agree. Put it right first." },
  none: { ...STATE.none, short: "No lines", means: "It waits for no material." },
};

export const FLOW = {
  columns: ["When they start", "Where they stand", "Whose answer they wait for"],
  title: (orders: string, one: boolean, who: string, holds: string) => `${orders} ${one ? "waits" : "wait"} for one answer${one ? "" : " each"}. ${who} alone holds ${holds} of them`,
  none: "No order waits for one answer alone",
  note: "A ribbon is as thick as it has orders. Press a name to see its orders. Each order stands once in every column.",
  noteTable: "Each order stands once in each of the two parts.",
  /** The column of the table that comes with the first tick. */
  freed: "Would be free",
  passed: "Start has come",
  rest: (month: string) => `Rest of ${month}`,
  never: "No Start",
  /** The last column, where it is no single name: what stands there, and what has to happen. */
  who: {
    free: ["Can start now", "Planning"],
    coming: ["Arrives in time", "Nobody has to act"],
    two: ["Two answers", "Both have to come"],
    more: ["Three or more", "All have to come"],
    files: ["The files first", "Put right in Odoo"],
    nothing: [STATE.none.label, "Waits for no material"],
  } as Record<string, [string, string]>,
  other: (n: number): [string, string] => [`${n} other single ${n === 1 ? "answer" : "answers"}`, "One answer frees each"],
  buy: (code: string) => `Buy ${code}`,
  all: "All",
};
export const WHAT_IF = {
  label: "What if they answered?",
  best: (n: number) => (n === 1 ? "Tick the best one" : `Tick the best ${n === 2 ? "two" : "three"}`),
  clear: "Clear",
  ask: "Tick who might answer, and see which orders nothing else holds.",
  frees: (answers: string, one: boolean, orders: string) => `${answers} would free ${orders}. Nothing else holds ${one ? "it" : "them"}.`,
  nothing: (answers: string) => `${answers} would free no order: something else holds each of them too.`,
  see: "See them",
  freed: "Would wait for nothing else",
  ticked: "Ticked",
  of: (n: string) => `of ${n}`,
  /** What a screen reader hears of the two figures of a row. */
  says: (gain: string, holds: string) => `frees ${gain} of the ${holds} it holds`,
  write: "Ask",
  open: "Open the message to send",
  buy: "Buy",
  toBuy: "Open what to buy",
  look: "See",
  material: "Open the material: a part that starts in other months lacks it",
  every: (n: string) => `Show all ${n}`,
  few: "Show the first nine",
  means: "Green: orders that nothing else holds. The day they can start follows from the date that is given.",
  empty: "No order waits for an answer",
};
export const LISTED = {
  order: "the earliest Start first",
  more: (n: number) => `Show ${n} more`,
  open: (page: string) => `Open in ${page}`,
  close: "Close",
  files: "Files to put right",
  waits: (who: string, more: number) => `Waits for ${who}${more ? ` and ${more} more` : ""}`,
};
/** The bars of the readiness, in place of the flow where there is no room for it. */
export const CHART = {
  title: (orders: string) => `Readiness of ${orders}`,
  share: (orders: string, of: string) => `${orders} of ${of}`,
  waits: (n: string, words: string) => `${n} of them: ${words}`,
  empty: "No order is open in these months",
  emptyGroup: (n: number) => `No order of ${n === 1 ? "this product group" : "these product groups"} is open in these months`,
};
export const GROUPS_OF = {
  label: "Product groups",
  order: "where their orders stand",
  empty: "No product group has an open order",
  ready: (n: string, of: string) => `${n} of ${of} ready`,
};
export const WEEKS = {
  title: (day: string, due: string, one: boolean, able: string) => `By ${day}, ${due} ${one ? "is" : "are"} due and ${able} can start`,
  none: "No order of these months has a Start",
  before: (n: string, one: boolean, day: string) => `${n} of the others ${one ? "was" : "were"} due before ${day}.`,
  /** The orders that no line of due and able holds. */
  left: (n: string, one: boolean) => `${n} without material lines ${one ? "is" : "are"} left out of the two lines.`,
  first: (day: string) => `Before ${day}`,
  head: "Before",
  noDate: "No date",
  week: "Week",
  due: "due",
  able: "able",
  /** The names of the lanes, and what is said under the figure of each. */
  lanes: {
    due: ["Due, and able to start", "due by the end will\nstill lack material then"],
    starts: ["Orders by their Start", "each in its state"],
    deliveries: ["Deliveries", "can be used by the end"],
    below: ["Materials below zero", "after the last week\nSolid: new in that week"],
  } as const,
  late: (n: string) => `${n} late, without a new day`,
  noStart: "no Start",
  scale: ["Orders without all their material: none", "nearly all"],
  heads: ["Week", "Orders that start", "Due by its end", "Able to start", "Deliveries", "Materials below zero"],
  says: (starts: string, due: string, able: string) => `${starts} start. Due by its end: ${due}, able to start: ${able}`,
  also: (deliveries: string, below: string) => `Deliveries: ${deliveries}. Materials below zero: ${below}`,
  earlier: "Earlier",
  later: "Later",
};
/** The same of one month by day, where it says something else. */
export const BY_DAY = {
  week: "Day",
  lanes: { below: ["Materials below zero", "after the last day\nSolid: new on that day"] } as const,
  heads: ["Day", ...WEEKS.heads.slice(1)],
};
export const ONE_WEEK = {
  held: "Start without all their material",
  noneStart: "No order starts",
  allHave: (n: number) => (n === 1 ? "The one that starts has it" : `All ${n} that start have it`),
  see: (n: number) => `See all ${n} that start`,
  start: (week: string) => `Start ${week}`,
  who: "Who can free them",
  files: "The files have to be put right first",
  nobody: "Nobody has to answer",
  holds: (n: string, of: string) => `holds ${n} of ${of}`,
  deliveries: "Deliveries that can be used",
  noDelivery: (day: boolean) => (day ? "None on this day" : "None in this week"),
  late: (n: string) => `${n} late ${n === "1" ? "one has" : "ones have"} no new day`,
  below: "Materials below zero at its end",
  noneBelow: "None",
  unknown: "Not counted from before the files",
  isNew: "New",
  every: (n: number) => `Show all ${n}`,
  first: (n: number, of: string) => `The first ${n} of ${of}.`,
  few: "Show fewer",
};
export const CRITICAL = {
  label: "Critical materials",
  order: "most affected orders first, then the earliest need",
  means: "An order is affected when it lacks some of the material, gets some of it after its Start, counts on a late delivery of it, or when its data has to be put right first.",
  first: "The earliest Start of the orders it affects",
  empty: "No order lacks a material or waits for one",
  differ: "The two totals differ",
  fault: "Put its data right first",
};
export const OVERDUE = {
  label: "Overdue suppliers",
  order: "most late lines first, then the oldest",
  empty: "No delivery is late",
  all: "Open every late delivery",
  /** The head of the number, and its name for a screen reader. Procurement counts beside them who only wants an earlier day. */
  lines: "Deliveries whose day has passed. The supplier has given no new one",
  wait: "Orders wait for them",
  waitFor: (name: string) => `Orders that wait for the late lines of ${name}: `,
};
