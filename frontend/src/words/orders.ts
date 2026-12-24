/** The words of an order: its steps, what holds it, its state of page 12, and why it did not start. */
import type { Cause, Kind, OrderRow, Reason, State, Step, Why } from "../api/orders";
import { FAULT, FINDING, type Tone } from "../words";

/** Wherever an order or a delivery hangs on a late delivery without a new date (C24). */
export const UNCONFIRMED = "Overdue Incoming — Delivery Date Unconfirmed";

/** `label` in a sentence or a cell, `means` at the foot of its view and where the mouse rests. */
export const STEP: Record<Step, { label: string; tone: Tone; means: string; none: string }> = {
  ready: { label: "Ready", tone: "success", means: "All its material is in usable stock, also for the parts that are made for it.", none: "No order is ready" },
  buy: { label: "To buy", tone: "danger", means: "Something it needs is covered by neither stock nor an open delivery.", none: "Nothing has to be bought for an order" },
  confirm: { label: "Date unconfirmed", tone: "warning", means: `${UNCONFIRMED}: it counts on a late delivery, and the supplier has given no new date.`, none: "No order waits for a new date" },
  late: { label: "Arrives late", tone: "warning", means: "Everything is on its way, and some of it can be used only after the start.", none: "Nothing arrives late" },
  way: { label: "On its way", tone: "info", means: "Everything is in stock or arrives in time.", none: "No order waits for a delivery that is in time" },
  check: { label: "To check", tone: "unknown", means: "Something in the files is missing or does not agree, so nobody can say what it waits for.", none: "No order has to be checked" },
  none: { label: "No material", tone: "neutral", means: "It asks for no raw material and no consumable.", none: "Every order asks for material" },
};
/** The views of the page, in their order. What is not here stands under All, with a filter by step. */
export const VIEWS: { id: string; step?: Step; label: string; means: string; none: string }[] = [
  ...(["ready", "buy", "confirm", "late", "check"] as const).map((step) => ({ id: step, step, label: STEP[step].label, means: STEP[step].means, none: STEP[step].none })),
  { id: "all", label: "All", means: "Every open order of the period, the earliest start first.", none: "No order is open" },
];

/** The five states of page 12, and “No material lines”: the chart of Overview and the filter of Orders. */
export const STATE: Record<State, { label: string; tone: Tone; means: string }> = {
  data: { label: "Data Issue", tone: "unknown", means: "Something is unknown, or the order counts on a late delivery without a confirmed date" },
  short: { label: "Uncovered Shortage", tone: "danger", means: "Something is covered by neither stock nor an open delivery" },
  late: { label: "Late Material", tone: "warning", means: "Everything has a date, some of it after the start" },
  covered: { label: "Covered by Incoming", tone: "info", means: "What is not in stock arrives in time" },
  ready: { label: "Ready Now", tone: "success", means: "Stock covers all of it" },
  none: { label: "No material lines", tone: "neutral", means: "It asks for no raw material and no consumable" },
};

/**
 * What to do about it. One name on the button of a row, in the panel and in the Excel file. The server never says
 * `hold`: a page puts it before a `buy` whose `held` is more than 0.
 */
export const TODO: Record<Kind | "hold", { label: string; tone: Tone }> = {
  check: { label: "Put right in Odoo", tone: "unknown" },
  start: { label: "Set the starts right", tone: "warning" },
  hold: { label: "Ask quality", tone: "neutral" },
  buy: { label: "Buy", tone: "danger" },
  confirm: { label: "Ask for a new date", tone: "warning" },
  advance: { label: "Ask for an earlier day", tone: "info" },
};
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
  no_material: { says: "No raw material and no consumable", means: STEP.none.means },
  zero: { says: "Asks for 0 of its material", means: "Its raw material and consumables stand in the file with a quantity of 0." },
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
export const LATE_COUNTED = { label: "Counts on a late delivery", means: UNCONFIRMED };
export const PART_OF = "part of another";
