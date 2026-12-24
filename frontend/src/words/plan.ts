/** The words of Material Plan (p18): one material looked into, and the same columns for all of them. */
export const VIEWS = [
  { id: "one", label: "One material" },
  { id: "list", label: "List" },
] as const;
/** The columns of a month, in one material and in the list. */
export const MONTH = {
  demand: "Demand",
  older: "Of it older",
  fromStock: "Allocated stock",
  dated: "Incoming, dated",
  credit: "Late, no date",
  gap: "Monthly gap",
  closing: "Closing balance",
} as const;
export const SUM = "Closing = the one before + dated + late − demand. The first begins with what is usable. The gap is what the orders of that month alone miss at its end.";
export const DELIVERY = "Open is what the supplier still owes. Credited is what the orders of these months have of it.";
export const TURN = "The earliest start first. Need = stock + late + dated + missing.";
/** Where no delivery that comes has a day, and a late one is all there is. */
export const ONLY_LATE = "No delivery with a day comes in these months. What is late counts once, in the first month, and nobody knows when it comes.";
export const LIST = "One row for each material and month. 0 is none, — is not known.";
export const UNREAD = "None of the order lines that ask for it can be read, so what it needs is not known.";
export const MONTHS = { one: "month", other: "months" };
export const ROWS = { one: "row", other: "rows" };
