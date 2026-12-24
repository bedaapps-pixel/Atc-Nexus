/** The words of Today: the four steps, and whose answer frees the most orders. */
import type { Answer } from "../api/today";

export const VIEWS = [
  { id: "first", label: "What to do first" },
  { id: "readiness", label: "Readiness" },
] as const;

/** The four steps, the first one to begin with. `counts`: what the figure counts. */
export const STEPS = {
  start: { label: "Start", counts: "ready orders whose start has come", open: "Open them" },
  call: { label: "Call suppliers", counts: "suppliers with a late delivery, or one to bring forward", open: "Open the calls" },
  buy: { label: "Buy", counts: "materials that neither stock nor an open delivery covers", open: "Open the list" },
  check: { label: "Check the data", counts: "orders with a fault in the files", open: "Open them" },
};

export const WHO: Record<Answer["who"], { name: string; under: string }> = {
  supplier: { name: "Supplier not named", under: "Supplier" },
  purchasing: { name: "Purchasing", under: "Not ordered in full" },
};
export const ANSWERS = { one: "answer", other: "answers" };
export const FIRST = "First what lets the most orders start that are due within 30 days. An order that waits for two answers counts under both.";
export const NOT_THE_VIEWS = "Orders counts by the next step instead: there, an order that waits only for a date stands under “Date unconfirmed”, and one that also has something to buy under “To buy”.";
export const NO_GROUP = "No product group";
