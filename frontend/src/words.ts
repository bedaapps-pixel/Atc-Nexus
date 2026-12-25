/** Every word a person reads that belongs to a state, an action or a fault. Another language would replace this file. */
import type { Part } from "./board";
import type { Condition, LineStatus } from "./api/materials";

export type Tone = "success" | "info" | "warning" | "danger" | "unknown" | "neutral";

export const CONDITION: Record<Condition, { label: string; tone: Tone; means: string }> = {
  short: { label: "Runs short", tone: "danger", means: "The balance falls below zero at the end of a month." },
  // One name for both: enough in all, but not without a delivery that is late. What would happen without it is told in the details.
  risk: { label: "Waits for a delivery", tone: "warning", means: "Enough in all, if every delivery comes, and some of them are late." },
  wait: { label: "Waits for a delivery", tone: "warning", means: "Enough in all, if every delivery comes, and some of them are late." },
  check: { label: "To check", tone: "unknown", means: "Something in the files does not agree. Put it right first." },
  enough: { label: "Enough", tone: "success", means: "Every open order has it in stock or gets it in time." },
};
/** What was written down when it was said, in a task or a notice. An older one can say that the material was excluded. */
export const conditionSaid = (said: string) => (said in CONDITION ? CONDITION[said as Condition].label : "Excluded");

export const LINE: Record<LineStatus, { label: string; tone: Tone }> = {
  data: { label: "To check", tone: "unknown" },
  short: { label: "Not covered", tone: "danger" },
  late: { label: "Arrives late", tone: "warning" },
  covered: { label: "On its way", tone: "info" },
  ready: { label: "In stock", tone: "success" },
};
export const FAULT: Record<string, string> = {
  no_stock: "This material is not in the stock file, so nobody can say how much there is.",
  unit: "The orders ask for it in another unit than the stock file counts it in.",
  stock_value: "The stock file or the quality hold has no quantity or no unit for it.",
  same_rank: "Two orders of the same day have the same number, so who comes first is not known.",
  no_rank: "An order that asks for it has no number at its end, so its turn is not known.",
};

/** Of a material whose orders name it in lines that cannot be read. */
export const UNREAD = "None of the order lines that ask for it can be read, so what it needs is not known.";

/** In an address and in a list of choices: those that have none. */
export const NONE = "-";
export const GROUP = { all: "All product groups", several: "product groups", none: "No product group" };
/** After a press on a copy button. */
export const COPIED = (what: string) => `${what} is copied.`;
export const NOT_COPIED = (what: string) => `The browser did not copy ${what}. Mark it and copy it by hand.`;
export const NO_SEC = "No SEC item";
/** Where the filters leave nothing. */
export const NO_FILTERS = "Take the filters off";
/** The same in the bar of a list, with how many are on. */
export const CLEAR = (on: number) => `Clear ${on}`;
/** On a sheet of paper. */
export const TOO_WIDE = "the last columns do not fit on paper: choose fewer months, or take the Excel file";

export const ROLE: Record<string, string> = {
  orders: "Manufacturing orders",
  stock: "Stock on hand",
  hold: "Quality hold (HM01)",
  receipts: "Incoming transfers",
  reference: "Classification",
};

export const NOT_COUNTED: Record<string, string> = {
  not_ready: "Not Ready in Odoo yet",
  closed: "Done or cancelled",
  not_vendor: "Not from a supplier",
  no_code: "No material code",
  no_quantity: "No quantity or unit",
  no_date: "No date",
  unit: "In another unit",
};

/** What was found in the files. `matters`: it changes what can be said about an order or a material. */
export const FINDING: Record<string, { label: string; means: string; matters: boolean }> = {
  incoming_differs: {
    label: "Deliveries and stock report differ",
    means: "Nexus counts the deliveries of the transfers file. Where an order hangs on the difference, buying advice waits until the two agree.",
    matters: true,
  },
  no_components: { label: "Order without components", means: "What it needs is not known, so it is never ready.", matters: true },
  no_start: { label: "Order without a start date", means: "Its materials are not planned until it has one.", matters: true },
  no_code: { label: "Component without a code", means: "The line is left out and its order is marked.", matters: true },
  no_quantity: { label: "Component without a quantity", means: "The line is left out and its order is marked.", matters: true },
  no_unit: { label: "Component without a unit", means: "The line is left out and its order is marked.", matters: true },
  no_category: { label: "Component without a category", means: "It cannot be told whether it is a material, so its order is marked.", matters: true },
  no_stock: { label: "Material not in the stock file", means: "Its cover is not known.", matters: true },
  unit: { label: "Unit differs from the stock", means: "Its cover is not known. Nexus never converts units.", matters: true },
  stock_value: { label: "Stock or hold without a quantity or unit", means: "Its cover is not known.", matters: true },
  same_rank: { label: "Two orders with the same turn", means: "Who gets the material first is not known.", matters: true },
  no_rank: { label: "Order number that cannot be read", means: "Its turn is not known.", matters: true },
  receipt_unit: { label: "Delivery in another unit", means: "It is not counted.", matters: true },
  receipt_no_quantity: { label: "Delivery without a quantity", means: "It is not counted.", matters: true },
  receipt_no_date: { label: "Delivery without a date", means: "It is not counted.", matters: true },
  receipt_new_route: { label: "Delivery to another store", means: "It is counted. A store that was not used before needs the owner’s word: ask whether deliveries to it count.", matters: true },
  receipt_not_ready: { label: "Delivery in an unknown state", means: "It is not counted.", matters: true },
  state_unknown: { label: "Order in an unknown state", means: "It is not planned.", matters: true },
  stock_no_incoming: {
    label: "Stock without its Incoming figure",
    means: "Its deliveries are counted, and cannot be held against the stock report.",
    matters: true,
  },
  hold_above_stock: { label: "More on hold than in stock", means: "Nothing of it is usable.", matters: true },
  stock_negative: { label: "Stock below zero", means: "It counts as zero.", matters: true },
  receipt_no_code: { label: "Delivery line without a code", means: "It is not counted. Often a service or a one-off.", matters: false },
  receipt_not_vendor: { label: "Transfer inside the plant", means: "It is not supply, so it is not counted.", matters: false },
  stock_no_code: { label: "Stock line without a code", means: "It is not counted.", matters: false },
  bom_other: { label: "Component differs from the BoM", means: "The order’s own component is used.", matters: false },
  bom_none: { label: "Component without a BoM line", means: "The order’s own component is used.", matters: false },
};

/** The four groups a person sorts the materials into, on the page and before publishing. */
export const GROUPS: { id: string; part: Part; of: Condition[]; label: string; means: string; none: (months: number) => string }[] = [
  { id: "short", part: "short", of: ["short"], label: CONDITION.short.label, means: CONDITION.short.means, none: (m) => `Nothing runs short in ${m} months` },
  { id: "wait", part: "late", of: ["risk", "wait"], label: CONDITION.wait.label, means: CONDITION.wait.means, none: (m) => `Nothing waits for a delivery in ${m} months` },
  { id: "check", part: "fix", of: ["check"], label: CONDITION.check.label, means: CONDITION.check.means, none: () => "Nothing has to be checked" },
  { id: "enough", part: "ready", of: ["enough"], label: CONDITION.enough.label, means: CONDITION.enough.means, none: () => "" },
];
/** The tabs: what needs a look, then all. A material can stand in more than one. */
export const TABS = [
  ...GROUPS.slice(0, 3),
  { id: "all", of: ["short", "risk", "wait", "check", "enough"] as Condition[], label: "All", means: "What runs short first, then what the most orders wait for.", none: () => "No open order asks for a material" },
];

/** Of excluded materials, where any page speaks of them: how many there are, and never which. */
export const EXCLUDED = {
  means: "They are on no page, report, Excel file or search, and hold no order. Settings lists them.",
  many: (n: string) => `${n} excluded`,
  open: "Open the list",
  /** Of a material that an address asks for and no page has: an old link is of it too. */
  absent: "No open order asks for it, or it is excluded.",
  exclude: "Exclude this material",
  /** Of an order. */
  materials: (n: number) => `${n} ${n === 1 ? "material" : "materials"} excluded`,
  pending: { says: "being judged again", means: "The list of excluded materials was changed. This page still shows the plan as it was before, and shows the new one by itself in a moment." },
  /** Under that, in the panel of the order. */
  notHere: (n: number) => `${n === 1 ? "It is" : "They are"} not shown here, and ${n === 1 ? "holds" : "hold"} nothing.`,
  never: { says: "judged with an earlier list", means: "The list of excluded materials was changed, and Nexus could not judge this plan with it, so it stands as it was. The next plan is judged with the list as it is then." },
};

/** Beside a balance that is not below zero only because it counts a late delivery without a new date. */
export const HANGS = { short: "if it comes", means: "Only if a late delivery without a confirmed date still comes" };

export const MATERIALS = { one: "material", other: "materials" };
export const ORDERS = { one: "order", other: "orders" };
export const DAYS = { one: "day", other: "days" };
export const ANSWERS = { one: "answer", other: "answers" };
/** The list over the whole window: its button, and in the ring. */
export const FULL = { label: (on: boolean) => (on ? "Normal size" : "Full screen"), says: (on: boolean) => (on ? "Brings the rest of the page back" : "The list over the whole window") };
