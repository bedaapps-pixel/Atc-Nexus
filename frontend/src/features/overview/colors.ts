import type { Status } from "@/features/planning/api";

/** Fills for readiness. Neighbours in a stack stay distinguishable for colour-blind readers, which the text colours do not. */
export const STATUS_COLOR: Record<Status, string> = {
  ready_now: "var(--fill-ready)",
  covered_by_incoming: "var(--fill-covered)",
  late_material: "var(--fill-late)",
  uncovered_shortage: "var(--fill-uncovered)",
  data_issue: "var(--fill-issue)",
  no_material_lines: "var(--fill-none)",
};
