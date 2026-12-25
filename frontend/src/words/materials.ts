/** The words of Material Explorer and of the panel of a material. */
import type { Format } from "hadi-ui";
import type { ActionKind, MaterialDetail, ToDo } from "../api/materials";
import { ORDERS } from "../words";
import { ACTIONS } from "./actions";

/** What the calculation asks for, under the names of page 14: they are those of Procurement and of the Excel file. */
const NAMED = { buy: "purchase", advance: "expedite", confirm: "late", hold: "hold", check: "verify" } as const;
export const DO: Record<ActionKind, (typeof ACTIONS)["purchase"]> = {
  buy: ACTIONS[NAMED.buy],
  advance: ACTIONS[NAMED.advance],
  confirm: ACTIONS[NAMED.confirm],
  hold: ACTIONS[NAMED.hold],
  check: ACTIONS[NAMED.check],
};
/** `check` stands for two totals that differ, for something in the files that cannot be read, or for both. */
export const namesOf = (kind: ActionKind, m: Pick<MaterialDetail, "disputed" | "fault" | "unread">): ToDo[] =>
  kind !== "check" ? [NAMED[kind]] : [...(m.fault || m.unread || !m.disputed ? (["data"] as const) : []), ...(m.disputed ? (["verify"] as const) : [])];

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
/** Of a delivery whose day has passed: it is not late, since nothing of it is still to come (C24, p14). */
export const NOTHING_OPEN = "Nothing of it is open";
/** Whom a material holds up. `first`: the earliest Start among them. */
export const affected = (n: number, first: string | null | undefined, format: Pick<Format, "count" | "date">) => `${format.count(n, ORDERS)} ${n === 1 ? "is" : "are"} affected${first ? `, the first starts ${format.date(first)}` : ""}.`;
/** At the foot of the list. */
export const PRESS = "Press a figure to see what makes it.";
export const LATE = "of it on late deliveries without a new date";
export const OLDER = (month: string) => `part of the demand from before ${month}`;
/** The chart of a material: its title says what the balance does at the end of the periods that are in sight. */
export const CHART = {
  demand: "Demand",
  dated: "Incoming, dated",
  late: "Late, no date",
  balance: "Balance",
  short: (period: string) => `Below zero at the end of ${period}`,
  enough: (one: string, within?: string) => `No ${one}${within ? ` of ${within}` : ""} ends below zero`,
  unread: "This part of the plan could not be read.",
  hangs: "Part of the balance is there only if a late delivery without a confirmed date still comes.",
  press: (one: string) => `Press a ${one} to see what makes its balance.`,
};
