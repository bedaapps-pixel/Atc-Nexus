/** The words of “If material changed hands”, in the panel of an order (T065; C35, A43). */
import type { WaitsFor } from "../api/hands";
import { quantity } from "../quantity";
import { ORDERS } from "../words";
import { TODO, WHY } from "./orders";

export const HANDS = {
  title: "If material changed hands",
  advice: "Advice only. Nexus moves nothing, here or in Odoo.",
  open: "Work it out",
  close: "Hide it",
  /** What it has from stock, and who could start with it. */
  lets: "If it let go of what it has",
  has: "It has this from stock:",
  hasNone: "It has nothing from stock, so there is nothing to let go.",
  /** Said first where the files hide some of it: nothing below holds for that (I06: not known is not none). */
  unsure: "Not known until it is put right in the files, and left out below:",
  starts: (orders: string) => `${orders} could then start:`,
  startsNone: "No other order could start with it.",
  self: "What becomes of it:",
  others: "Orders that would wait for something else",
  /** What it lacks, and who has it. */
  takes: "If it got what it lacks",
  takesNone: "It lacks nothing that another order could have from stock.",
  /** In its place for an order without a Start. */
  noStart: "It has no start date. Nothing is given out to it until it has one, so it holds only itself.",
  giversNone: "No other order has it from stock while it waits for something else.",
  givers: "Other orders that have it",
  compare: "Compare",
  hide: "Hide",
  qty: "Quantity to change hands",
  receives: "receives",
  gives: "gives",
  othersNone: "No other order changes.",
  also: "changes too",
};
export const OTHER_ORDERS = { one: `other ${ORDERS.one}`, other: `other ${ORDERS.other}` };

/** One thing an order waits for, and the code or the order it is about: “Buy: 5 KG of”, “RM-01”. */
export function waitsFor(w: WaitsFor): [says: string, about: string] {
  return [w.cause ? `${WHY[w.cause].says}:` : `${TODO[w.kind].label}: ${quantity(w.qty)} ${w.uom} of`, w.material || w.about];
}
