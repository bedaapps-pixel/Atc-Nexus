/** The words of the cards that open where the pointer rests: what a column, a state and an action mean, and where a figure comes from. The tours of the pages say the same words. */
import { CONDITION, LINE, type Tone } from "../words";
import { TO_DO } from "./actions";
import { COLUMNS } from "./buying";
import { STATE, TODO } from "./orders";
import { LINE_MEANS, TODO_MEANS } from "./rules";

/** The files of Odoo by what is in them. */
export const FILE = {
  orders: "Manufacturing orders",
  stock: "Stock report",
  hold: "Quality hold",
  receipts: "Incoming transfers",
  plan: "Worked out by Nexus",
} as const;
type File = keyof typeof FILE;
export const from = (...files: File[]) => files.map((f) => FILE[f]).join(" + ");

export interface Meant {
  counts: string;
  source: string;
  /** The rule behind it, or what is good to know. */
  rule?: string;
}
const LATE_ONCE = "Late deliveries count once, in the first month: nobody knows their day.";
/** By the head of the column, without its month. A head that means the same on every page stands here once. */
export const HEAD: Record<string, Meant> = {
  Code: { counts: "The code of the material in Odoo.", source: from("orders", "stock") },
  Material: { counts: "The code of the material, with its name.", source: from("orders", "stock") },
  Description: { counts: "The name of the material, its unit, and the first day an order needs it.", source: from("orders", "stock") },
  "On Hand": { counts: "All that is in stock, with what is on quality hold.", source: from("stock"), rule: "Below zero in Odoo counts as nothing usable." },
  "QC Hold": { counts: "Stock that quality has not released. It never counts as usable.", source: from("hold"), rule: "Released, it would be usable at once." },
  Usable: { counts: "What can be used now: on hand less quality hold, never below zero.", source: from("stock", "hold") },
  Demand: { counts: "What the open orders that start in this month still need.", source: from("orders"), rule: "Demand from before the files stands in the first month until it is closed." },
  Incoming: { counts: "What suppliers deliver and can be used in this month.", source: from("receipts"), rule: "A delivery is usable the day after it is due. From day 25 it counts from the first of the next month." },
  Balance: { counts: "What is left at the end of the month. Red is below zero: that much is missing.", source: from("plan"), rule: "The balance before, plus incoming, less demand." },
  "Closing balance": { counts: "What is left at the end of the month. Red is below zero: that much is missing.", source: from("plan"), rule: "The balance before, plus incoming, less demand." },
  "Carried in": { counts: "The balance at the end of the month before these.", source: from("plan") },
  "Short from": { counts: "The first month that ends below zero.", source: from("plan") },
  Short: { counts: "The first month that ends below zero.", source: from("plan") },
  "Affected orders": { counts: "The orders that miss this material or get it too late.", source: from("orders", "plan") },
  "Allocated stock": { counts: "The stock that the orders of the month are given, the earliest start first.", source: from("plan") },
  "Incoming, dated": { counts: "Deliveries that have a day.", source: from("receipts") },
  "Late, no date": { counts: "Deliveries whose day has passed. The supplier has given no new one.", source: from("receipts"), rule: LATE_ONCE },
  "Monthly gap": { counts: "What the orders of this month alone still miss at its end.", source: from("plan") },
  Shortage: { counts: "What the orders of each month miss at its end, added up.", source: from("plan"), rule: "Each need counts in its own month, so nothing is counted twice." },
  Quantity: { counts: "How many the order makes.", source: from("orders") },
  Start: { counts: "The day the order is planned to start.", source: from("orders"), rule: "The earlier start gets the material first." },
  State: { counts: "Where the order stands with its material: the most severe thing that holds it.", source: from("plan") },
  "What holds it": { counts: "The first thing the order waits for, and who has to answer.", source: from("plan") },
  "Can start": { counts: "The day all its material can be used.", source: from("receipts", "plan"), rule: "No day is given while something is not ordered or has no date." },
  "Days late": { counts: "Days from its Start to the day it can start.", source: from("plan") },
  Product: { counts: "What the order makes, and its sales line.", source: from("orders") },
  "SEC item, order": { counts: "The SEC item of the product, and the number of the order.", source: from("orders") },
  [COLUMNS.po]: { counts: "The purchase order at the supplier.", source: from("receipts") },
  [COLUMNS.open.label]: { counts: `${COLUMNS.open.means}.`, source: from("receipts") },
  [COLUMNS.qty.label]: { counts: `${COLUMNS.qty.means}.`, source: from("plan") },
  [COLUMNS.first.label]: { counts: `${COLUMNS.first.means}.`, source: from("orders", "plan") },
  [COLUMNS.due]: { counts: "The day of the delivery in Odoo.", source: from("receipts") },
  [COLUMNS.usable]: { counts: "The first day the delivery can be used.", source: from("receipts", "plan"), rule: "The day after it is due. From day 25 it counts from the first of the next month." },
  [COLUMNS.target.label]: { counts: `${COLUMNS.target.means}.`, source: from("plan") },
  [COLUMNS.days.label]: { counts: `${COLUMNS.days.means}.`, source: from("receipts") },
  [COLUMNS.orders.label]: { counts: `${COLUMNS.orders.means}.`, source: from("plan") },
  [COLUMNS.supplier]: { counts: "Who has to answer.", source: from("receipts") },
};

/** The materials that Overview counts, by what has to be done. */
export const FIGURE: Record<"purchase" | "expedite" | "late" | "hold", Meant> = {
  purchase: { counts: "Materials that orders need and that neither stock nor an open delivery covers.", source: from("orders", "stock", "receipts") },
  expedite: { counts: "Materials whose delivery can be used only after an order starts.", source: from("orders", "receipts") },
  late: { counts: "Materials with a delivery whose day has passed. The supplier has given no new one.", source: from("receipts"), rule: "They are asked about also when no order needs them now." },
  hold: { counts: "Materials that orders miss, with stock on quality hold that may help.", source: from("hold", "orders"), rule: "Stock on hold never counts until it is released." },
};

/** By the words on its sign: the states of an order and a material, and what is to be done. */
export const SAID: Record<string, { tone: Tone; means: string }> = Object.fromEntries([
  ...Object.entries(LINE).map(([is, x]): [string, { tone: Tone; means: string }] => [x.label, { tone: x.tone, means: LINE_MEANS[is as keyof typeof LINE] }]),
  ...Object.entries(TODO).map(([kind, x]): [string, { tone: Tone; means: string }] => [x.label, { tone: x.tone, means: TODO_MEANS[kind as keyof typeof TODO] }]),
  ...[...Object.values(CONDITION), ...Object.values(STATE), ...Object.values(TO_DO)].map((x): [string, { tone: Tone; means: string }] => [x.label, { tone: x.tone, means: /\.$/.test(x.means) ? x.means : `${x.means}.` }]),
]);

export const CARD = {
  files: (day: string) => `Files of ${day}`,
  loading: "Reading",
  failed: "Nexus could not read more about it.",
  gone: "It is not in the plan in use.",
  press: { figure: "Press to see each order and delivery in it", name: "Press to open it", list: "Press to see which", week: "Press to see the week" },
  /** The lines of a sum. */
  before: "Balance before",
  usable: "Usable now",
  incoming: "Deliveries with a day",
  late: "Late deliveries, no day",
  need: "Orders of this month",
  needs: "Orders of these months",
  older: "Orders from before",
  left: "Balance",
  hold: "On quality hold",
};
