/** The words of “Likely late”, the third view of Procurement. */
export const LIKELY = {
  tab: "Likely late",
  table: "Deliveries with a day still to come",
  failed: "The likely days could not be read",
  title: (n: number, orders: string) => (n ? `${orders} ${n === 1 ? "rests" : "rest"} on a day that the supplier usually misses` : "No order rests on a day that the supplier usually misses"),
  /** As long as no supplier has enough of them. */
  tooFew: (needed: string) => `Nexus is still learning: it says something of a supplier after ${needed}`,
  guess: "Deliveries that an order needs, with a day still to come. A guess from the past, which changes no order and no state.",
  search: "Search the deliveries",
  searches: "Material, supplier, PO",
  none: "No delivery with a day still to come is needed by an order",
  fits: "No delivery fits",
  delivery: "Delivery",
  supplier: "Supplier",
  says: "Says",
  first: (day: string) => `first ${day}`,
  usually: "Usually",
  late: (days: string) => `${days} late`,
  onDay: "On its day",
  unknown: "Not known yet",
  likely: "Likely",
  when: "When",
  risk: "Orders at risk",
  riskOf: (orders: string, code: string) => `${orders} at risk by ${code}`,
  starts: (day: string) => `starts ${day}`,
  key: { says: "The day it says", likely: "The likely day", needs: "The first order needs it" },
};
export const HABITS = {
  title: "How late each supplier usually is",
  means: "Each dot is a delivery that came. The line is the middle one.",
  none: "No delivery has come since Nexus began to learn.",
  of: (have: string, needed: string) => `${have} of ${needed} needed`,
  learned: (plans: string) => `Learned from ${plans}. A line that left the files counts as delivered: Nexus cannot tell it from one that was cancelled.`,
};
export const PLANS = { one: "plan", other: "plans" };
export const LINES = { one: "delivery", other: "deliveries" };
