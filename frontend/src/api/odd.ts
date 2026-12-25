/** What looks odd in files that wait to be published, held against the plan in use (backend/ahead/odd.py). */
import { get, read, send } from "./call";

export interface OddRow {
  /** Names it for “It is right”. */
  key: string;
  kind: "stock" | "zero" | "need" | "one_need" | "unit" | "moved" | "left";
  /** Empty with orders that left. */
  code: string;
  uom: string;
  name: string;
  file: "orders" | "stock" | "receipts";
  /** In the file. Null: not one row alone, or not known. */
  row: number | null;
  /** The order that is most of the change, or the transfer. Empty with `need`: it is not one order alone. */
  ref: string;
  po: string;
  /** A quantity; with `unit` the unit, with `moved` the day; with `left` how many usually leave. */
  was: number | string;
  now: number | string;
  /** Of `was`: another one than `uom` when the unit changed. */
  wasUom: string;
  /** How many times as much, below 1 a part of it; with `moved` by how many days. */
  times: number | null;
  /** `finished`: the order of `ref` is not in the new files. */
  perhaps: "" | "digit" | "digit_less" | "unit" | "converted" | "used" | "missing" | "year" | "swapped" | "filter" | "changed" | "new_order" | "finished" | "all_changed" | "new_orders" | "orders_done";
  orders: number;
  /** Somebody looked at it. */
  right: { by: string; at: string } | null;
}
export interface Odd {
  total: number;
  /** What holds the most orders first; 200 at most. */
  rows: OddRow[];
  /** Until it is known how many orders usually leave: how many did now, and from how many plans it learned of so many. */
  learning: { left: number; seen: number; needed: number } | null;
}

export const odd = (upload: number) => get<Odd>(`/api/uploads/${upload}/odd`);
export const sayRight = (upload: number, key: string, right: boolean) => send(`/api/uploads/${upload}/odd/right`, { key, right }).then(read<Odd>);
