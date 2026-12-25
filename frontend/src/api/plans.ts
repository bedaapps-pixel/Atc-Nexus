/** The shortages of the plans that are kept (T142): what “Earlier plans” on Shortage Analysis, and the large screen, ask for. */
import { asked } from "../range";
import { download, forget, once, query } from "./call";

/** One plan that is kept. Each counts as many months, from its own day of files on (R069). */
export interface KeptPlan {
  /** The day of its files. */
  cutoff: string;
  publishedAt: string;
  /** Materials with a shortage in it, and those of which it is not known. The lists have the same number of rows. */
  short: number;
  unknown: number;
  /** Its orders with an uncovered shortage, and all of them, as MO Readiness had them. Null: what holds them was judged with another list of excluded materials than the one of now. */
  orders: { short: number; all: number } | null;
  /** They are being judged again, and are known in a moment. Without it and without `orders` they never will be. */
  pending: boolean;
}
/** A material with a shortage in one of the plans, or of which one does not know it. One figure for each plan, in their order. */
export interface PlansRow {
  code: string;
  uom: string;
  name: string;
  category: string;
  /** What Shortage Analysis has under “Shortage”. 0: nothing is missing, or nobody asked for it. Null: not known. */
  shortage: (number | null)[];
  /** Affected orders. */
  orders: (number | null)[];
}
export interface Plans {
  revision: number;
  months: number;
  /** The one in use last. */
  plans: KeptPlan[];
  rows: PlansRow[];
}
/** One material in one plan, over all of its months. */
export interface PlanOf {
  opening: number | null;
  demand: number | null;
  incoming: number | null;
  shortage: number | null;
  orders: number | null;
}
export interface MaterialPlans {
  revision: number;
  code: string;
  uom: string;
  name: string;
  /** In the order of `Plans.plans`. Null: no open order of that plan asked for it. */
  plans: (PlanOf | null)[];
}

/** An answer in which the orders of a plan are still being judged is not kept: they are known a minute later, and nothing would tell. */
export const plansOf = (revision: number, months: number) => {
  const url = `/api/shortages/plans?${query({ revision, ...asked(months) })}`;
  return once<Plans>(url, revision).then((said) => {
    if (waitsIn(said)) forget(url);
    return said;
  });
};
export const waitsIn = ({ plans }: Plans) => plans.some((p) => p.pending);
export const materialPlans = (revision: number, months: number, { code, uom }: { code: string; uom: string }) => once<MaterialPlans>(`/api/shortages/plans/material?${query({ revision, ...asked(months), code, uom })}`, revision);
/** The rows as they stand on the page, each with its shortage in every plan. */
export const plansExcel = (revision: number, months: number, rows: [code: string, uom: string][], shown: string) =>
  download("/api/shortages/plans.xlsx", { revision, months, rows, shown }, "Nexus Shortages over the Plans.xlsx");
