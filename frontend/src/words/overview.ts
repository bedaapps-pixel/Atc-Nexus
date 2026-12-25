/** The words of Overview (p17): what its cards count, its chart and its two lists. The states are those of words/orders, the actions those of words/actions. */
import type { Action } from "../api/buying";

/** The periods of page 17: the month of the files, three months, six months. */
export const SPANS = [1, 3, 6];
export const span = (months: number, first: string) => (months === 1 ? first : `${months} months`);
/** The fourth choice: a range of one's own, by its first and its last month. */
export const OWN = { id: "own", label: "Own range", first: "First month", last: "Last month", from: (month: string) => `From ${month}`, to: (month: string) => `To ${month}` };
/** Which months the figures cover. `materials` only where they cover others than the orders: for one month that one and the next two. */
export const COVERS = (orders: string, materials?: string, later = false) =>
  later ? `${orders}. Orders that start before are left out. Those without a Start and late deliveries have no month, so they are in every period.` : materials ? `Orders: ${orders}, with every open order from before. Materials and suppliers: ${materials}.` : `${orders}, with every open order from before`;

/** What stands under the number of a card. It says what is counted. */
export const OF_ORDERS = {
  ready: (all: string) => `of ${all}: stock covers all they need`,
  short: (all: string) => `of ${all}: something is not ordered`,
};
export const OF_MATERIALS: Record<Exclude<Action, "verify">, { one: string; other: string }> = {
  expedite: { one: "material arrives too late for an order", other: "materials arrive too late for an order" },
  late: { one: "material is past its delivery day, with no new one", other: "materials are past their delivery day, with no new one" },
  hold: { one: "material has stock on hold that may help", other: "materials have stock on hold that may help" },
  purchase: { one: "material is covered by no open delivery", other: "materials are covered by no open delivery" },
};
/** Every late delivery is asked about, and how many of them orders need is said beside it (R027). */
export const NEEDED = (n: string, unsure: string) => `Orders need ${n} of them${unsure && `, and of ${unsure} it is not known`}`;
export const HEADS = { orders: "Orders", materials: "Materials, each code and unit once" };

export const CHART = {
  title: (orders: string) => `Readiness of ${orders}`,
  pick: "Product group of this chart",
  /** The group changes nothing else, and the page says so. */
  alone: (excel: boolean) => `The product group changes only this chart${excel ? " and its Excel file" : ""}.`,
  share: (orders: string, of: string) => `${orders} of ${of}`,
  waits: (n: string, words: string) => `${n} of them: ${words}`,
  empty: "No order is open in these months",
  emptyGroup: (n: number) => `No order of ${n === 1 ? "this product group" : "these product groups"} is open in these months`,
};
/** The orders by the month they start in, one bar for each month, of the same states. */
export const STARTS = {
  title: (orders: string) => `${orders} by the month of their Start`,
  first: (month: string) => `${month} holds every open order from before too.`,
  without: (orders: string, one: boolean) => `${orders} without a Start ${one ? "stands" : "stand"} in no bar, and in the list of every month.`,
  press: "Press a month to see its orders.",
  empty: "No order of these months has a Start",
};
/** The materials below zero, month by month. */
export const BELOW = {
  label: "Below zero",
  most: (materials: string, one: boolean, month: string) => `${materials} ${one ? "is" : "are"} below zero at the end of ${month}`,
  none: "No material ends a month below zero",
  means: "Each code and unit once. What is short for several months counts in each of them.",
  press: "Press a month to see which.",
};
export const CRITICAL = {
  label: "Critical materials",
  order: "most affected orders first, then the earliest need",
  means: "An order is affected when it lacks some of the material, gets some of it after its Start, counts on a late delivery of it, or when its data has to be put right first.",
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
  wait: "Orders wait for them",
  waitFor: (name: string) => `Orders that wait for the late lines of ${name}: `,
};
