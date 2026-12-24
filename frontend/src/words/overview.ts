/** The words of Overview: the actions of page 14, and what its lists are. */
import type { Do } from "../api/overview";

/** The names of page 14. */
export const ACTION: Record<Do, string> = {
  purchase: "Purchase required",
  expedite: "Expedite delivery",
  late: "Late delivery",
  hold: "QC hold review",
  verify: "Verify Supply",
};
export const CRITICAL = {
  label: "Critical materials",
  means: "The materials that affect the most orders, then the earliest need. An order is affected when it lacks some of the material, gets some of it after its start, or counts on a late delivery of it.",
};
