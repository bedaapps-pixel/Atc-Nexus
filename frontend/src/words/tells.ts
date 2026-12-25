/** The words of the cards that open where the pointer rests: what a column, a state and an action mean, and where a figure comes from. The tours of the pages say the same words. */
import { CONDITION, LINE, ROLE, type Tone } from "../words";
import { TO_DO } from "./actions";
import { COLUMNS } from "./buying";
import { STATE, TODO } from "./orders";
import { CRITICAL, PART } from "./overview";
import { MONTH } from "./plan";
import { CARRIED, NO_DATE, NO_DATE_MEANS, USABLE } from "./periods";
import { LINE_MEANS, TODO_MEANS } from "./rules";

/** The files of Odoo, called as on Data. */
export const FILE = {
  orders: ROLE.orders!,
  stock: ROLE.stock!,
  hold: ROLE.hold!,
  receipts: ROLE.receipts!,
  plan: "Worked out by Nexus",
};
type File = keyof typeof FILE;
export const from = (...files: File[]) => files.map((f) => FILE[f]).join(" + ");

export interface Meant {
  counts: string;
  source: string;
  /** The rule behind it, or what is good to know. */
  rule?: string;
  /** Under the head only: on a cell of it the card of the name in its row says more. */
  named?: true;
}
const DELIVERED = "The day after it is due. From day 25 it counts from the first of the next month.";
const NEXUS = "Kept by Nexus";
export const TURN = "The earlier start gets the material first.";
const LATE_ONCE = "Late deliveries count once, in the first month: nobody knows their day.";
/** By the head of the column, without its month. A head that means the same on every page stands here once. */
export const HEAD: Record<string, Meant> = {
  Code: { counts: "The code of the material in Odoo.", source: from("orders", "stock"), named: true },
  Material: { counts: "The code of the material, with its name.", source: from("orders", "stock"), named: true },
  Description: { counts: "The name of the material, its unit, and the first day an order needs it.", source: from("orders", "stock"), named: true },
  "On Hand": { counts: "All that is in stock, with what is on quality hold.", source: from("stock"), rule: "Below zero in Odoo counts as nothing usable." },
  "QC Hold": { counts: "Stock that quality has not released. It never counts as usable.", source: from("hold"), rule: "Released, it would be usable at once." },
  Usable: { counts: "What can be used now: on hand less quality hold, never below zero.", source: from("stock", "hold") },
  Demand: { counts: "What the open orders that start in this month still need.", source: from("orders"), rule: "Demand from before the files stands in the first month until it is closed." },
  Incoming: { counts: "What suppliers deliver and can be used in this month.", source: from("receipts"), rule: USABLE },
  Balance: { counts: "What is left at the end of the month. Red is below zero: that much is missing.", source: from("plan"), rule: "The balance before, plus incoming, less demand." },
  [MONTH.closing]: { counts: "What is left at the end of the month. Red is below zero: that much is missing.", source: from("plan"), rule: "The balance before, plus incoming, less demand." },
  [CARRIED]: { counts: "The balance at the end of the month before these.", source: from("plan") },
  "Short from": { counts: "The first month that ends below zero.", source: from("plan") },
  Short: { counts: "The first month that ends below zero.", source: from("plan") },
  "Affected orders": { counts: CRITICAL.means, source: from("orders", "plan") },
  [MONTH.fromStock]: { counts: "The stock that the orders of the month are given, the earliest start first.", source: from("plan") },
  [MONTH.dated]: { counts: "Deliveries that have a day.", source: from("receipts") },
  [MONTH.credit]: { counts: "Deliveries whose day has passed. The supplier has given no new one.", source: from("receipts"), rule: LATE_ONCE },
  [MONTH.gap]: { counts: "What the orders of this month alone still miss at its end.", source: from("plan") },
  Shortage: { counts: "What the orders of each month miss at its end, added up.", source: from("plan"), rule: "Each need counts in its own month, so nothing is counted twice." },
  Quantity: { counts: "How many the order makes.", source: from("orders") },
  Start: { counts: "The day the order is planned to start.", source: from("orders"), rule: TURN },
  State: { counts: "Where it stands now. Rest on a sign to read what that one means.", source: from("plan") },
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
  [COLUMNS.usable]: { counts: "The first day the delivery can be used.", source: from("receipts", "plan"), rule: DELIVERED },
  [COLUMNS.target.label]: { counts: `${COLUMNS.target.means}.`, source: from("plan") },
  [COLUMNS.days.label]: { counts: `${COLUMNS.days.means}.`, source: from("receipts") },
  [COLUMNS.orders.label]: { counts: `${COLUMNS.orders.means}.`, source: from("plan") },
  [COLUMNS.supplier]: { counts: "Who has to answer.", source: from("receipts"), named: true },
  Unit: { counts: "The unit of its quantities in Odoo. One code in two units is two materials.", source: from("orders", "stock") },
  Order: { counts: "The number of the order in Odoo.", source: from("orders"), named: true },
  Transfer: { counts: "The number of the transfer in Odoo.", source: from("receipts") },
  "Was due": { counts: "The day of the delivery in Odoo. It has passed.", source: from("receipts") },
  "Local or import": { counts: "Whether the supplier delivers from inside the country.", source: from("receipts") },
  Month: { counts: "One month of the plan. Its last day decides whether the material is enough.", source: from("plan") },
  Period: { counts: "Some days of a month. Weeks are 1 to 7, 8 to 14, 15 to 21 and 22 to the end; half months are 1 to 15 and 16 to the end.", source: from("plan") },
  [NO_DATE]: { counts: NO_DATE_MEANS, source: from("receipts") },
  [MONTH.older]: { counts: "The part of the demand that is from before the files. It stays until its orders are closed.", source: from("orders") },
  Category: { counts: "Raw material or consumable, as in Odoo.", source: from("orders") },
  Receipts: { counts: "What suppliers deliver and can be used in these months.", source: from("receipts"), rule: LATE_ONCE },
  Closing: { counts: "What is left at the end of these months. Red is below zero.", source: from("plan"), rule: "Usable, plus receipts, less demand." },
  "First affected start": { counts: "The start of the first order that misses this material or gets it too late.", source: from("orders", "plan") },
  "What to do, how much": { counts: "What has to be done so that no order waits for this material, and the quantity.", source: from("plan") },
  "What to do": { counts: "What has to be done so that no order waits, and the quantity.", source: from("plan"), named: true },
  "Late lines": { counts: "Deliveries whose day has passed. The supplier has given no new one.", source: from("receipts"), named: true },
  Oldest: { counts: "How long ago the first of its late deliveries was due.", source: from("receipts"), named: true },

  // One material looked into: its deliveries, and the orders that share it.
  "Purchase order, supplier": { counts: "The purchase order, and who delivers it.", source: from("receipts") },
  "Transfer, row": { counts: "The transfer in Odoo, and where it stands in the file.", source: from("receipts") },
  Scheduled: { counts: "The day of the delivery in Odoo.", source: from("receipts") },
  "Usable from": { counts: "The first day the delivery can be used.", source: from("receipts", "plan"), rule: DELIVERED },
  Open: { counts: "What the supplier still owes of it.", source: from("receipts") },
  Credited: { counts: "What the orders of these months have of it.", source: from("plan") },
  "To later orders": { counts: "What orders that start after these months have of it.", source: from("plan") },
  "Left over": { counts: "What no order has of it.", source: from("plan") },
  "SEC item, order, row": { counts: "The order, and where it asks for the material in the file.", source: from("orders") },
  "Order, start": { counts: "The order, and the day it is planned to start.", source: from("orders") },
  Need: { counts: "What the order still needs of the material.", source: from("orders") },
  Needs: { counts: "What the order still needs of the material.", source: from("orders") },
  Stock: { counts: "What the order has of the stock.", source: from("stock", "plan"), rule: TURN },
  "In stock": { counts: "What the order has of the stock.", source: from("stock", "plan"), rule: TURN },
  Late: { counts: "What the order has of late deliveries. Nobody knows their day.", source: from("receipts", "plan") },
  Dated: { counts: "What the order has of deliveries with a day.", source: from("receipts", "plan") },
  Missing: { counts: "What neither stock nor an open delivery covers.", source: from("plan"), rule: "Procurement says whether it has to be bought." },
  "Also waits for": { counts: "What else holds the order. One answer is not enough then.", source: from("plan") },
  Deliveries: { counts: "What the open deliveries of the material add up to.", source: from("receipts") },
  "Stock report": { counts: "What the stock report says is coming.", source: from("stock") },
  Difference: { counts: "How far the two are apart. Until they agree nobody can say how much is coming.", source: from("receipts", "stock") },
  "Of it in stock": { counts: "The part on hold that stands in stock, and that a release would add.", source: from("stock", "hold") },
  "The hold would cover": { counts: "What a release would cover of the shortage.", source: from("hold", "plan") },
  "Still short": { counts: "What stays missing after a release.", source: from("plan") },

  // More about an order.
  "In Odoo": { counts: "The state of the order in Odoo.", source: from("orders") },
  "In the files": { counts: "Where the order stands in the file, to find it there.", source: from("orders") },
  "Sales line": { counts: "The line of the sales order that this order makes.", source: from("orders") },
  "Product group": { counts: "The group of the product, as the first page counts it.", source: from("orders") },
  "SEC item": { counts: "The item number of the product.", source: from("orders") },

  // Tasks, people, reports and the files.
  Task: { counts: "What a colleague asked for.", source: NEXUS },
  About: { counts: "What it is about: an order, a material, a supplier or a report.", source: NEXUS },
  "Pending with": { counts: "Who has to do the next step.", source: NEXUS },
  "Pending days": { counts: "Calendar days it has been with this person.", source: NEXUS, rule: "A comment stops no clock. Handing it over starts a new one." },
  "Days in all": { counts: "Calendar days since the task was given.", source: NEXUS },
  "Wanted by": { counts: "The day the task has to be done.", source: NEXUS },
  Status: { counts: "Whether the task is still open, and whether its day has passed.", source: NEXUS },
  Who: { counts: "The person who did it.", source: NEXUS },
  "Last update": { counts: "When somebody last wrote or changed something in it.", source: NEXUS },
  "Open tasks": { counts: "How many tasks are with this person now.", source: NEXUS },
  "Last sign-in": { counts: "When the person last signed in.", source: NEXUS },
  Role: { counts: "What the person may do in Nexus.", source: NEXUS },
  "Rights given beside the role": { counts: "What the person may do beyond the role.", source: NEXUS },
  "Rows now": { counts: "How many rows the report has with the plan in use.", source: from("plan") },
  "Last taken": { counts: "When you last took its Excel file.", source: NEXUS },
  "One row is": { counts: "What one line of the report stands for.", source: NEXUS },
  "Its figures are those of": { counts: "The page that shows the same figures. Nothing is worked out a second way.", source: NEXUS },
  Views: { counts: "Ready-made choices of the same report.", source: NEXUS },
  "What was found": { counts: "Something in the files that cannot be read or does not agree.", source: "Checks of the files" },
  Lines: { counts: "How many lines of the files have it.", source: "Checks of the files" },
  Matters: { counts: "How much it changes the plan.", source: "Checks of the files" },
  "What Nexus does with it": { counts: "How the plan treats such lines until they are put right in Odoo.", source: "Checks of the files" },
  When: { counts: "The time in Riyadh.", source: NEXUS },
  "Did what": { counts: "What the person did in Nexus.", source: NEXUS },
  Result: { counts: "Whether it was done or refused.", source: NEXUS },
  "How often": { counts: "How many times the same error came.", source: NEXUS },
};
/** A column of half months or weeks: the balance is all it shows. */
export const PERIOD: Meant = { counts: "What is left at the end of these days. Red is below zero: that much is missing.", source: from("plan"), rule: "The balance before, plus incoming, less demand." };

/** The materials that Overview counts, by what has to be done. */
export const FIGURE: Record<"purchase" | "expedite" | "late" | "hold", Meant> = {
  purchase: { counts: "Materials that orders need and that neither stock nor an open delivery covers.", source: from("orders", "stock", "receipts") },
  expedite: { counts: "Materials whose delivery can be used only after an order starts.", source: from("orders", "receipts") },
  late: { counts: "Materials with a delivery whose day has passed. The supplier has given no new one.", source: from("receipts"), rule: "They are asked about also when no order needs them now." },
  hold: { counts: "Materials that orders miss, with stock on quality hold that may help.", source: from("hold", "orders"), rule: "Stock on hold never counts until it is released." },
};

/** The lanes of “Week by week”. */
export const LANE: Record<"due" | "starts" | "deliveries" | "below", Meant> = {
  due: { counts: "Orders whose Start has come by the last week, and how many of them can start by then. Between the two lines lie those that lack material.", source: from("orders", "stock", "receipts") },
  starts: { counts: "The orders by the week of their Start, each in the colour of its state.", source: from("orders", "plan") },
  deliveries: { counts: "The open deliveries by the week in which they can be used.", source: from("receipts"), rule: "Late ones have no day, so they stand before the weeks." },
  below: { counts: "Materials whose balance is below zero at the end of the week. Solid ones are new in it.", source: from("stock", "orders", "receipts") },
};

interface Said { tone: Tone; means: string }
const said = ({ label, tone, means }: Said & { label: string }): [string, Said] => [label, { tone, means: /\.$/.test(means) ? means : `${means}.` }];
/** By the words on its sign: the states of an order and a material, and what is to be done. Where two have one word, the last holds. */
export const SAID: Record<string, Said> = Object.fromEntries([
  ...Object.entries(LINE).map(([is, x]) => said({ ...x, means: LINE_MEANS[is as keyof typeof LINE] })),
  ...Object.entries(TODO).map(([kind, x]) => said({ ...x, means: TODO_MEANS[kind as keyof typeof TODO] })),
  ...[...Object.values(CONDITION), ...[PART.confirm, PART.fix].map((p) => ({ ...p, tone: "unknown" as const })), ...Object.values(TO_DO), ...Object.values(STATE)].map(said),
]);

export const CARD = {
  files: (day: string) => `Files of ${day}`,
  loading: "Reading",
  failed: "Nexus could not read more about it.",
  /** Nothing was found under the name. */
  gone: { material: "No open order asks for it.", order: "It is not among the open orders of the plan in use.", supplier: "Nothing has to be asked of this supplier now." },
  /** Of a material without a stock that can be read, and of what hangs on one. */
  unknown: "Nobody can judge it: something about it in the files has to be put right first.",
  differ: "The deliveries and the stock report differ, so no earlier day is asked for until they agree.",
  unshared: "Which order gets how much of it is not known: something about the material in the files has to be put right first.",
  passed: "Its day has passed, and the supplier has given no new one.",
  press: { figure: "Press to see each order and delivery in it", name: "Press to open it", list: "Press to see which" },
  /** The lines of a sum. */
  before: "Balance before",
  usable: "Usable now",
  incoming: "Deliveries with a day",
  late: "Late deliveries, no day",
  need: (one: string) => `Orders of ${one}`,
  needs: "Orders of these months",
  older: "Orders from before",
  left: "Balance",
  hold: "On quality hold",
};
