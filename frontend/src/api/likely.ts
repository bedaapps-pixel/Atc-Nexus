/** The day a delivery likely comes, by what its supplier did before (backend/ahead/likely.py). A guess beside the plan. */
import { download, once, query } from "./call";

export interface LikelyRow {
  /** Its row in the file of the transfers. */
  n: number;
  code: string;
  uom: string;
  name: string;
  po: string;
  transfer: string;
  qty: number | null;
  supplier: string;
  supplierKey: string;
  /** How many of the supplier's deliveries came and are counted. */
  came: number;
  /** The day in the files, and the first one that Nexus was told. */
  says: string;
  first: string;
  /** Days late, of the middle one. Null: too few of them to say, and then there is no likely day and nobody knows the risk. */
  usual: number | null;
  likely: string | null;
  /** The first Start of the orders that take from it, and how many they are. */
  needs: string;
  orders: number;
  /** In time by the day it says, and too late by the likely one. The first Start first. */
  risk: { n: number; ref: string; start: string }[] | null;
}
export interface SupplierHabit {
  supplier: string;
  /** Of each delivery that came, the earliest first. */
  days: number[];
  usual: number | null;
}
export interface Likely {
  revision: number;
  /** From how many plans it was learned. */
  plans: number;
  /** So many deliveries of a supplier before anything is said. */
  needed: number;
  rows: LikelyRow[];
  /** At risk, each once. */
  orders: number;
  suppliers: SupplierHabit[];
}

export const likely = (revision: number) => once<Likely>(`/api/likely?${query({ revision })}`, revision, 120_000);
export const likelyExcel = (revision: number, rows: number[], shown: string) => download("/api/likely.xlsx", { revision, rows, shown }, "Nexus Likely Late.xlsx");
