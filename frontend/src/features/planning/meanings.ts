import type { Action, Counted, Status } from "./api";

const OVERDUE_RULE = "A period that starts later than the snapshot month counts only the receipts its orders count on.";

/**
 * What a count counts, in the words of docs/BUSINESS_RULES.md. Written once: the card beside a number on the Overview
 * and the hint of a count above a table read the same text.
 */
export interface Meaning {
  counts: string;
  /** How it is worked out, where the count alone does not say so. */
  rule?: string;
}

export const STATUS_MEANING: Record<Status, Meaning> = {
  ready_now: { counts: "Orders whose material is all in usable stock.", rule: "Stock goes to the earliest Start date first, then to the lower order number. Stock on QC hold is not used." },
  covered_by_incoming: { counts: "Orders that need open receipts, all usable by the Start date.", rule: "A receipt is usable the day after it is scheduled; from day 25 on, on the first of the next month." },
  late_material: { counts: "Orders whose material is in stock or on the way, but some of it becomes usable only after the Start date." },
  uncovered_shortage: { counts: "Orders with material that neither stock nor open receipts cover." },
  data_issue: { counts: "Orders with something unknown or not confirmed: stock, a quantity, a supply that does not match, or cover that counts on overdue supply.", rule: "It comes before every other state, so such an order is never shown as ready." },
  no_material_lines: { counts: "Orders that need no raw material or consumable, or whose materials are all excluded." },
};

export const ACTION_MEANING: Record<Action, Meaning> = {
  late: { counts: "Materials with an open receipt whose scheduled date passed before the snapshot date.", rule: OVERDUE_RULE },
  purchase: { counts: "Materials that orders need and that neither stock nor open receipts cover.", rule: "Need, less usable stock, overdue supply and dated receipts." },
  expedite: { counts: "Materials with a receipt that becomes usable only after an order that needs it should start." },
  qc_review: { counts: "Materials with stock on QC hold that are also to buy, late or to expedite.", rule: "Held stock never counts as available." },
  verify: { counts: "Materials whose open receipts do not match the Incoming quantity in Odoo.", rule: "Buying and expediting are not advised until it is checked." },
  data_issue: { counts: "Materials whose stock is unknown or whose orders cannot be ranked, so nothing can be allocated." },
};

export const CONDITION_MEANING: Record<Counted, Meaning> = {
  short: { counts: "Materials whose need is not covered by the end of a month, or whose balance falls below zero." },
  not_confirmed: { counts: "Materials that are enough only if overdue supply without a delivery date arrives." },
  due_week: { counts: "Materials with a receipt scheduled within 7 days from the snapshot date.", rule: "It does not depend on the period." },
  held: { counts: "Materials with stock on QC hold.", rule: "It does not depend on the period. Held stock never counts as available." },
  unknown: { counts: "Materials whose stock is unknown, or whose orders cannot be ranked." },
};

/** Conditions of an order, beside its state. */
export const ORDER_MEANING = {
  one_blocker: { counts: "Orders that only one material holds up: it is short, late or not confirmed.", rule: "Clear that material and nothing else known stands in the way." },
  awaiting: { counts: "Orders that count on overdue supply, in any state.", rule: "Overdue supply is counted once, in the snapshot month, without a confirmed date." },
} satisfies Record<string, Meaning>;

export const OVERDUE_RECEIPTS: Meaning = { counts: "Open receipts, one for each line, whose scheduled date passed before the snapshot date.", rule: `One material can have several receipts. ${OVERDUE_RULE}` };

export const SUPPLIER_ORDERS: Meaning = { counts: "Orders that count on overdue receipts of the supplier.", rule: "One order can wait for several suppliers, so the numbers overlap." };

/** Why an order is "Data issue" (backend `causes.py`). Each order has one cause, so they add up. */
export const CAUSE_MEANING: Record<string, Meaning> = {
  delivery: { counts: "Orders whose only open question is overdue supply without a confirmed date." },
  delivery_more: { counts: "Orders that count on overdue supply without a confirmed date and have another reason too." },
  verify: { counts: "Orders with material whose open receipts do not match the Incoming quantity in Odoo." },
  components: { counts: "Orders without component lines, or with a linked order that has none, so what they need is unknown." },
  record: { counts: "Orders with a missing code or quantity, unknown stock, or two orders that cannot be ranked." },
};
