/** The words of Material Explorer and of the panel of a material. */
import type { Action, ActionKind } from "../api/materials";
import { ACTIONS, DATA_ISSUE } from "./actions";

/** What the calculation asks for, under the names of page 14: they are those of Procurement and of the Excel file. */
export const DO: Record<ActionKind, (typeof ACTIONS)["purchase"]> = {
  buy: ACTIONS.purchase,
  advance: ACTIONS.expedite,
  confirm: ACTIONS.late,
  hold: ACTIONS.hold,
  check: ACTIONS.verify,
};
/** `check` also stands for something in the files that cannot be read. Then no two totals differ, and there is no supply to verify. */
export const doing = (a: Action, disputed: boolean) => (a.kind === "check" && !disputed ? DATA_ISSUE : DO[a.kind].label);

/** Why an order is to check, in a cell. The deliveries say it in full: `UNCONFIRMED` in words/orders.ts. */
export const REASON: Record<string, string> = {
  date_unconfirmed: "Delivery date unconfirmed",
  incoming_differs: "Files differ",
};

/** In stock, and no open order asks for it (p17). */
export const IDLE = {
  label: "Not requested",
  means: "In stock, and no open order asks for it. In no total and in no other view.",
  none: "Everything in stock is asked for",
};
/** At the foot of the list. */
export const PRESS = "Press a figure to see what makes it.";
export const LATE = "of it on late deliveries without a new date";
export const OLDER = (month: string) => `part of the demand from before ${month}`;
