/** The three sentences above the first page. Every figure is that of the page it leads to. */
import { once, query } from "./call";

export interface Morning {
  revision: number;
  /** How many months the sentences speak of, whatever the page below shows. */
  months: number;
  cutoff: string;
  ready: number;
  /** Materials that run short. */
  short: number;
  /** The plan that was in use before. Null: it is not there any more, or there was none. */
  before: { cutoff: string; ready: number; newlyShort: number } | null;
  /** The material that holds the most orders (R035). `late`: how many days its oldest late delivery is late. */
  worst: { n: number; code: string; uom: string; name: string; orders: number; late: number | null } | null;
  /** The one answer that frees the most orders. `buy`: it is to be bought, and `supplier` is empty. */
  start: { key: string; buy: boolean; supplier: string; n: number | null; code: string; uom: string; frees: number; orders: number } | null;
}
export const morning = (revision: number) => once<Morning>(`/api/morning?${query({ revision })}`, revision, 120_000);
