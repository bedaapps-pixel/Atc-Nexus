/** “Likely late” in the made-up plant. How it is worked out is `backend/ahead/likely.py`. */
import { addDays } from "hadi-ui";
import type { Likely, LikelyRow } from "../api/likely";
import { MATERIALS, usableOn, type Plant } from "./plant";

/** Days late of each delivery that came. */
const CAME: Record<string, number[]> = {
  "Norrvik Steel": [4, 9, 12, 15, 18, 19, 21, 22, 24, 27, 31, 33, 40, 52],
  "Hexley Gauges": [2, 6, 8, 11, 13, 14, 17, 20, 25, 38, 61],
  "Amberline Bushings": [0, 3, 5, 7, 9, 10, 12, 14, 15, 19, 28, 33],
  "Dune Wire Works": [-2, 0, 1, 2, 3, 4, 5, 6, 6, 7, 8, 9, 11, 12, 14, 18, 23, 30, 41],
  "Kestrel Insulation": [-3, 0, 1, 2, 4, 5, 6, 8, 9, 16],
  "Palm Oils & Fluids": [-4, -2, -1, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 5, 7, 9],
  "Tarrow Fasteners": [-5, -3, -2, 0, 0, 0, 0, 1, 1, 2, 3, 4, 6],
  "Okada Tap Changers": [3, 8, 12, 15],
  "Meridian Electrical Components and Industrial Insulation Trading Company Limited": [2, 20],
};
const NEEDED = 10;
const usualOf = (days: number[]) => (days.length < NEEDED ? null : Math.ceil((days[(days.length - 1) >> 1]! + days[days.length >> 1]!) / 2));
/** Code, purchase order, the day it says, the first one, the first need. */
const COMING: [code: string, po: string, who: string, says: string, first: string, orders: number][] = [
  ["SC-1200", "P03164", "Norrvik Steel", "2027-01-10", "2027-01-10", 9],
  ["GT-0150", "P02922", "Hexley Gauges", "2027-02-10", "2027-02-03", 7],
  ["RB-0025", "P03164", "Hexley Gauges", "2026-12-29", "2026-12-29", 6],
  ["BM-0170", "P02955", "Amberline Bushings", "2027-03-02", "2027-03-02", 5],
  ["CP-1206", "P03054", "Dune Wire Works", "2027-01-20", "2027-01-20", 4],
  ["PB-0030", "P03021", "Kestrel Insulation", "2027-01-28", "2027-01-28", 3],
  ["PK-0120", "P02999", "Kestrel Insulation", "2027-02-18", "2027-02-18", 3],
  ["OM-0001", "P03065", "Palm Oils & Fluids", "2027-01-26", "2027-01-26", 12],
  ["FN-0012", "P03186", "Tarrow Fasteners", "2027-01-05", "2027-01-05", 8],
  ["FB-1660", "", "Tarrow Fasteners", "2027-01-25", "2027-01-25", 8],
  ["TC-0007", "P03098", "Okada Tap Changers", "2027-01-19", "2027-01-19", 2],
];

/** `learned`: false as on the first day, when no delivery has come yet. */
export function likely(plant: Plant, revision: number, learned = true): Likely {
  const starts = plant.orders.flatMap(({ row }) => (row.start ? [{ n: row.n, ref: row.ref, start: row.start }] : [])).sort((a, b) => a.start.localeCompare(b.start));
  const rows = (plant.orders.length ? COMING : []).map(([code, po, supplier, says, first, orders], i): LikelyRow => {
    const { uom, name } = MATERIALS.find((m) => m.code === code)!;
    const days = learned ? (CAME[supplier] ?? []) : [];
    const usual = usualOf(days);
    const guess = usual === null ? null : addDays(first < says ? first : says, usual);
    const day = guess && (guess > says ? guess : says);
    const takers = starts.filter((o) => o.start >= usableOn(says)).filter((_, k) => k % 3 === i % 3).slice(0, orders);
    return {
      n: 40 + i * 6, code, uom, name, po, transfer: `RM01/IN/${4300 + i * 7}`, qty: 120 * (i + 1), supplier, supplierKey: `supplier:${supplier}`, came: days.length, says, first, usual, likely: day,
      needs: takers[0]?.start ?? addDays(says, 9), orders: Math.max(1, takers.length), risk: day === null ? null : takers.filter((o) => o.start < usableOn(day)),
    };
  }).sort((a, b) => (b.risk?.length ?? 0) - (a.risk?.length ?? 0) || (a.likely ?? a.says).localeCompare(b.likely ?? b.says));
  const suppliers = Object.entries(learned ? CAME : {}).map(([supplier, days]) => ({ supplier, days, usual: usualOf(days) }));
  return { revision, plans: learned ? 38 : 1, needed: NEEDED, rows, orders: new Set(rows.flatMap((r) => (r.risk ?? []).map((o) => o.n))).size, suppliers: suppliers.sort((a, b) => Number(a.usual === null) - Number(b.usual === null) || (b.usual ?? 0) - (a.usual ?? 0) || b.days.length - a.days.length) };
}
