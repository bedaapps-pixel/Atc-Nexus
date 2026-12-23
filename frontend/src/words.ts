/** Every word a person reads that belongs to a state, an action or a fault. Another language would replace this file. */
import type { ActionKind, Condition, LineStatus } from "./api";

type Tone = "success" | "info" | "warning" | "danger" | "unknown" | "neutral";

export const CONDITION: Record<Condition, { label: string; tone: Tone; means: string }> = {
  short: { label: "Runs short", tone: "danger", means: "The balance falls below zero at the end of a month." },
  risk: {
    label: "Hangs on a late delivery",
    tone: "warning",
    means: "Enough only if a delivery that is already late, and has no new date, still comes.",
  },
  wait: {
    label: "Waits for a delivery",
    tone: "warning",
    means: "Enough in all, but an order needs it before the delivery comes, or the delivery is late and has no new date.",
  },
  check: { label: "To check", tone: "unknown", means: "Something in the files does not agree. Put it right first." },
  enough: { label: "Enough", tone: "success", means: "Every open order has it in stock or gets it in time." },
};

export const ACTION: Record<ActionKind, { label: string; tone: Tone }> = {
  check: { label: "Check data", tone: "unknown" },
  confirm: { label: "Confirm delivery", tone: "warning" },
  advance: { label: "Bring forward", tone: "info" },
  buy: { label: "Buy", tone: "danger" },
  hold: { label: "Review hold", tone: "neutral" },
};

export const LINE: Record<LineStatus, { label: string; tone: Tone }> = {
  data: { label: "To check", tone: "unknown" },
  short: { label: "Not covered", tone: "danger" },
  late: { label: "Arrives late", tone: "warning" },
  covered: { label: "On its way", tone: "info" },
  ready: { label: "In stock", tone: "success" },
};
/** Why a line is to be checked, where the word above says too little. */
export const REASON: Record<string, string> = {
  date_unconfirmed: "No new date",
  incoming_differs: "Files differ",
};

export const FAULT: Record<string, string> = {
  no_stock: "This material is not in the stock file, so nobody can say how much there is.",
  unit: "The orders ask for it in another unit than the stock file counts it in.",
  stock_value: "The stock file has no quantity or no unit for it.",
  same_rank: "Two orders of the same day have the same number, so who comes first is not known.",
  no_rank: "An order that asks for it has no number at its end, so its turn is not known.",
};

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
  unit: "Another unit than the stock",
};

/** What was found in the files. `matters`: it changes what can be said about an order or a material. */
export const FINDING: Record<string, { label: string; means: string; matters: boolean }> = {
  incoming_differs: {
    label: "Deliveries and stock report differ",
    means: "Nexus counts the deliveries of the transfers file. Buying advice waits until the two agree.",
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
  stock_value: { label: "Stock without a quantity or unit", means: "Its cover is not known.", matters: true },
  same_rank: { label: "Two orders with the same turn", means: "Who gets the material first is not known.", matters: true },
  no_rank: { label: "Order number that cannot be read", means: "Its turn is not known.", matters: true },
  receipt_unit: { label: "Delivery in another unit", means: "It is not counted.", matters: true },
  receipt_no_quantity: { label: "Delivery without a quantity", means: "It is not counted.", matters: true },
  receipt_no_date: { label: "Delivery without a date", means: "It is not counted.", matters: true },
  receipt_new_route: { label: "Delivery to another store", means: "It is counted. See that this store is right.", matters: true },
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

/** The tabs of the materials. Whoever waits for a delivery stands in one, whatever would happen without it. */
export const TABS: { id: string; label: string; of: Condition[]; means?: string }[] = [
  { id: "short", label: "Runs short", of: ["short"] },
  { id: "wait", label: "Waits for a delivery", of: ["risk", "wait"], means: "Enough in all, if every delivery comes, and some of them are late." },
  { id: "check", label: "To check", of: ["check"], means: CONDITION.check.means },
  { id: "all", label: "All", of: ["short", "risk", "wait", "check", "enough"] },
];

export const MATERIALS = { one: "material", other: "materials" };
export const ORDERS = { one: "order", other: "orders" };
export const DAYS = { one: "day", other: "days" };
