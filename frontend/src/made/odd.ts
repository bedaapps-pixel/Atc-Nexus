/** Files that wait to be published, and four things in them that look odd. */
import type { OddRow } from "../api/odd";

const row = (x: Pick<OddRow, "key" | "kind" | "was" | "now"> & Partial<OddRow>): OddRow => ({ code: "", uom: "", name: "", file: "stock", row: null, ref: "", po: "", wasUom: x.uom ?? "", times: null, perhaps: "", orders: 0, right: null, ...x });

export class OddFiles {
  private rows: OddRow[] = [
    row({ key: "zero TC-0007 PC", kind: "zero", code: "TC-0007", uom: "PC", name: "Tap changer, 5 positions", was: 46, now: 0, perhaps: "used", orders: 44 }),
    row({ key: "stock CF-0800 KG", kind: "stock", code: "CF-0800", uom: "KG", name: "Copper foil, 0.8 mm", was: 2140, now: 21400, times: 10, perhaps: "digit", orders: 39 }),
    row({ key: "left", kind: "left", file: "orders", was: 6, now: 38, perhaps: "filter", orders: 38 }),
    row({ key: "moved 63", kind: "moved", file: "receipts", code: "PB-0030", uom: "KG", name: "Pressboard sheet, 3 mm, pre-compressed", row: 63, ref: "RM01/IN/00412", po: "P02988", was: "2027-01-28", now: "2028-01-28", times: 365, perhaps: "year", orders: 3 }),
  ];
  answer(body: { key?: string; right?: boolean }): [number, unknown] {
    if (body.key) this.rows = this.rows.map((x) => (x.key === body.key ? { ...x, right: body.right ? { by: "Ann Planner", at: "2026-12-21T07:20:00Z" } : null } : x));
    return [200, { total: this.rows.length, rows: this.rows, learning: null }];
  }
}
