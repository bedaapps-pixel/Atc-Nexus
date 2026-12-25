/** The words of Procurement: its two views and what is asked of a supplier. */
import type { Origin } from "../api/buying";
import { UNCONFIRMED } from "./orders";

/** The two views of Procurement: the same rows, under their supplier or under their material (p18). `means` says their order. */
export const VIEWS = [
  { id: "supplier", label: "By Supplier", means: "Most late lines first, then the oldest. A row is one action on one delivery line, or on one material." },
  { id: "material", label: "By Material", means: "Most affected orders first, then the earliest need. A material can need more than one action." },
] as const;
/** Every late delivery is a row, also one that nobody needs now (R027), and how many are needed is said beside. Each count: lines, and materials, which Overview counts. */
export const LATE_NEEDED = (late: Counted, needed: Counted, unsure: Counted | null) =>
  `${late.join(" of ")}. Orders need ${needed.join(" of ")}${unsure ? `, and of ${unsure.join(" of ")} it is not known` : ""}.`;
type Counted = readonly [lines: string, materials: string];
/** When there is no row, in either view. */
export const NO_ACTION = "Nothing has to be bought, expedited or asked about";

export const ORIGIN: Record<Origin, { label: string; means: string }> = {
  local: { label: "Local", means: "From Saudi Arabia" },
  import: { label: "Import", means: "From another country" },
  unknown: { label: "Unknown", means: "The files name no country" },
};
/** Where a supplier is (p17): “Import, Sweden”. */
export const whence = (origin: Origin, country: string) => (country ? `${ORIGIN[origin].label}, ${country}` : origin === "unknown" ? "Unknown country" : ORIGIN[origin].label);

/** Where a delivery stands in the files (p18). Without a purchase order its transfer is its name, said before. */
export const source = (row: number, transfer = "") => `${transfer ? `Transfer ${transfer}, row` : "Row"} ${row} of the transfers`;
/** Where an order asks for a material (p25, C4). */
export const asksIn = (row: number) => `Row ${row} of the manufacturing orders`;

/** The columns of a row. */
export const COLUMNS = {
  action: "What to do",
  material: "Material",
  supplier: "Supplier",
  po: "PO",
  open: { label: "Open", means: "The whole line of the delivery that has not arrived" },
  qty: { label: "Action qty", means: "The part of it that the orders of these months need" },
  first: { label: "Needed by", means: "The first Start that is affected" },
  due: "Scheduled",
  usable: "Usable from",
  target: { label: "Target day", means: "The day to ask for: the last one that is in time for that Start" },
  days: { label: "Days", means: "How many days earlier than scheduled, or how many days overdue on the day of the files" },
  orders: { label: "Orders", means: "The orders this action is for" },
};

/** The groups after the suppliers. */
export const UNASSIGNED = { label: "Unassigned", means: "No supplier until there is an order" };
export const NO_SUPPLIER = { label: "No supplier", means: "Asked inside the plant" };

/** The parts of the panel of a supplier, in the order of the message: first what may not come any more. */
export const DELIVERIES = { one: "delivery", other: "deliveries" };
export const DELIVERY = {
  late: { title: UNCONFIRMED, means: "Ask for a new date. Their old one has passed, so no day is promised." },
  passed: { title: "Have they left?", means: "They were due by today. Ask when they arrive." },
  earlier: { title: "Ask for an earlier day", means: "They can be used only after an order starts." },
  other: { title: "Nothing to ask", means: "In time, or needed by no order." },
};
export const STILL = "Still coming?";
export const STILL_MEANS = "More than 60 days late, without a new date from the supplier";
export const SOON_AS_POSSIBLE = "as soon as possible";
export const COME = "Ask when it arrives";

export const COPY = {
  /** On the heading of a supplier. */
  open: "Message",
  message: "Copy the message",
  request: "Copy the request",
  /** `day` without its year: the marks are of these weeks. */
  done: (day: string) => `Copied ${day}`,
  sends: "Nexus sends nothing.",
  refused: "The browser did not copy it. It stands beside the list: mark it and copy it by hand.",
};

/** What the figures count, for the card where the mouse rests (S13). */
export const COUNTS = {
  frees: "Orders that nothing else holds: with this one answer they can start.",
  wait: "Orders that need its answer about a late line or an earlier day, alone or with others, also those that wait only through a part that is made for them.",
};

/** Who waits for a supplier, and for what: `late` of all those `orders` wait for a late line, the number of Overview. The others wait only for an earlier day. */
export const WAITS = (orders: number, late: number, said: string) => {
  if (!orders) return "No order waits";
  const wait = `${said} ${orders === 1 ? "waits" : "wait"}`;
  return late === orders ? `${wait} for late lines` : late ? `${wait}, ${late} of them for late lines` : `${wait} for an earlier day`;
};

export const ACTION_ROWS = { one: "action", other: "actions" };
export const SUPPLIERS = { one: "supplier", other: "suppliers" };
export const LATE_LINES = { one: "late line", other: "late lines" };
