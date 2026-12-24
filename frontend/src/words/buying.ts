/** The words of Procurement: its two views, its five actions, and what is asked of a supplier. */
import type { Action, Delivery, Origin } from "../api/buying";
import type { Tone } from "../words";
import { UNCONFIRMED } from "./orders";

/** The two views of Procurement: the same rows, under their supplier or under their material (p18). */
export const VIEWS = [
  { id: "supplier", label: "By Supplier", means: "One row is one action on one line of a delivery, or on one material. Who has the most late deliveries stands first, then who has the oldest." },
  { id: "material", label: "By Material", means: "The same rows, each under its material in its unit." },
] as const;
/** When there is no row, in either view. */
export const NO_ACTION = "Nothing has to be bought, expedited or asked about";

/** The actions of Procurement, in their order (p14). */
export const ACTIONS: Record<Action, { label: string; means: string }> = {
  purchase: { label: "Purchase required", means: "What no stock and no open delivery covers" },
  expedite: { label: "Expedite delivery", means: "It can be used only after an order starts" },
  late: { label: "Late delivery", means: "Its day has passed. Ask for a new one, also when no order needs it now" },
  hold: { label: "QC hold review", means: "Stock on hold of a material that orders miss. It never counts until it is released" },
  verify: { label: "Verify Supply", means: "The deliveries and the stock report say different totals. Neither buy nor expedite until they agree" },
};

export const ORIGIN: Record<Origin, { label: string; means: string }> = {
  local: { label: "Local", means: "From Saudi Arabia" },
  import: { label: "Import", means: "From another country" },
  unknown: { label: "Not known", means: "The files name no country" },
};

/** The parts of a panel, in the order of the message: first what may not come any more. */
export const DELIVERY: Record<Delivery["kind"], { title: string; label: string; tone: Tone; means: string }> = {
  still: { title: "Is it still coming?", label: UNCONFIRMED, tone: "warning", means: "More than 60 days late, without a new date from the supplier" },
  date: { title: "Ask for a new date", label: UNCONFIRMED, tone: "warning", means: "Late, without a new date from the supplier" },
  earlier: { title: "Ask for an earlier day", label: "Arrives late", tone: "info", means: "It can be used only after an order starts" },
  other: { title: "In time", label: "On its way", tone: "success", means: "Nothing has to be asked" },
};
/** Of `earlier`, whose own day has come since the files were made. */
export const PASSED = { title: "Have they left?", means: "They were due by today: ask when they arrive" };
export const SOON_AS_POSSIBLE = "as soon as possible";
export const COPY = { message: "Copy the message", request: "Copy the request", not: "Not copied", done: (day: string) => `Copied ${day}` };

/** What the figures count, for the card where the mouse rests (S13). */
export const COUNTS = {
  frees: { label: "Can start after it", means: "Orders that nothing else holds: with this one answer they can start." },
  wait: { label: "Wait for it", means: "Orders that need this answer, alone or with others. An order and the order it makes a part for both count; Material Explorer counts only the one whose component it is." },
};

export const ACTION_ROWS = { one: "action", other: "actions" };
export const SUPPLIERS = { one: "supplier", other: "suppliers" };
export const DELIVERIES = { one: "delivery", other: "deliveries" };
