/**
 * How the shortages moved from one plan to the next (T142, R085). The quantities are those of Shortage Analysis in each
 * plan; here two of them are only held against each other, by code and unit.
 */
import type { Plans, PlansRow } from "./api/plans";

/** `open`: something is missing, and the plan before did not know how much. `unknown`: this one does not. */
export type Move = "new" | "worse" | "same" | "better" | "solved" | "open" | "unknown";
export const MOVES: Move[] = ["new", "worse", "same", "better", "solved"];

/** How a material stands in plan `at` against the one before. Null: nothing is missing, and nothing was. In the first plan there is none before, so it is `open`. */
export function moveOf({ shortage }: Pick<PlansRow, "shortage">, at: number): Move | null {
  const now = shortage[at]!;
  const before = at ? shortage[at - 1]! : null;
  if (now === null) return "unknown";
  if (!now) return before ? "solved" : null;
  if (before === null) return "open";
  if (!before) return "new";
  return now > before ? "worse" : now < before ? "better" : "same";
}
/** In how many plans in a row, up to `at`, something is missing of it. */
export function lasts({ shortage }: Pick<PlansRow, "shortage">, at: number): number {
  let n = 0;
  while (n <= at && shortage[at - n]) n++;
  return n;
}
/** Of the materials that are short in a plan, how many are new. The first plan has none before it, and so none that is new. */
export interface Step {
  fresh: number;
  solved: number;
}
/** What each plan brought. */
export function stepsOf({ plans, rows }: Pick<Plans, "plans" | "rows">): Step[] {
  return plans.map((_, at) => {
    const moves = rows.map((r) => moveOf(r, at));
    const many = (is: Move) => moves.reduce((n, m) => n + Number(m === is), 0);
    return { fresh: many("new"), solved: many("solved") };
  });
}
