/** The shortages of the plans before, of the made-up plant (T140). The one in use is what Shortage Analysis says today; the others are made from it. */
import type { MaterialPlans, Plans, PlansRow } from "../api/plans";
import { BEFORE } from "./board";
import { CUTOFF, round, type Plant } from "./plant";
import type { Stockroom } from "./stock";

/** By material: how much of today's shortage, or of a tenth of its need, was missing in each plan. The same figures every time. */
const SHAPES = [
  [0, 0, 0, 0, 0, 0, 1.4, 1.2, 1], [1, 1, 1, 1, 1, 1, 1, 1, 1], [2.2, 2, 2, 1.6, 1.6, 1.3, 1.3, 1.1, 1.1], [0, 0, 0.4, 0.4, 0.6, 0.6, 0.8, 0.8, 0.9], [0, 0, 0, 0, 0, 0, 0, 0, 0],
] as const;
/** For what is not short today: it was, and was solved. */
const SOLVED = [[1, 1, 0.8, 0.5, 0, 0, 0, 0, 0], [1, 1.3, 1.3, 1.1, 1, 0.7, 0.7, 0, 0], [0, 0, 0, 1, 1, 0.9, 0.9, 0.6, 0.4], [1.2, 1, 1, 1, 0.8, 0.8, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0]] as const;

/** What no open order asks for any more, or what came: short in some plan before and in none of today. */
const GONE = [
  ["CW-0315", "KG", "Round copper wire, enamelled, 3.15 mm"], ["PB-0220", "KG", "Pressboard, 2.0 mm, sheet"], ["TR-1000", "KG", "Transformer oil, inhibited"], ["GK-0412", "PC", "Gasket, cover, nitrile, 4 mm"], ["BT-M12", "PC", "Bolt M12 x 60, galvanised"],
  ["SP-0060", "KG", "Steel plate S275, 6 mm"], ["CS-0027", "KG", "Core steel, 0.27 mm, slit to width"], ["VL-0025", "PC", "Drain valve, 1 inch, brass"], ["RD-0520", "PC", "Radiator panel, 520 x 1800"], ["TH-0002", "PC", "Oil thermometer with two contacts"],
  ["AL-0350", "KG", "Aluminium foil, 0.35 mm"], ["WS-0016", "PC", "Spring washer M16"], ["IN-0075", "M", "Insulating tube, 7.5 mm"], ["CB-0009", "PC", "Cable box, medium voltage"], ["PT-0021", "KG", "Paint, grey RAL 7033"], ["EP-0004", "KG", "Epoxy resin, two parts"], ["CT-0600", "PC", "Current transformer, 600/5 A"], ["DM-0010", "M", "Diamond-dotted paper, 0.10 mm"],
] as const;
const WAS = [[1, 1, 0.8, 0.8, 0, 0, 0, 0, 0, 0], [1, 1, 1, 1.2, 1, 0.6, 0.6, 0, 0, 0], [1, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0, 0], [1, 1, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 1, 1.4, 1.4, 1, 1, 0.5, 0.5, 0], [1, 1, 1, 1, 0, 0, 0, 0, 0, 0], [1, 1.1, 1.1, 1.1, 0.7, 0, 0, 0, 0, 0], [0, 1, 1, 1, 1, 0.4, 0.4, 0.4, 0.2, 0], [1, 1, 1, 1, 1, 1, 0, 0, 0, 0]] as const;
const gone = (): PlansRow[] => GONE.map(([code, uom, name], i) => {
  const shortage = WAS[i % WAS.length]!.map((part) => Math.round(part * (40 + ((i * 137) % 900))));
  return { code, uom, name, category: ["Raw Material / Steel", "Raw Material / Insulation", "Consumables"][i % 3]!, shortage, orders: shortage.map((q) => (q ? 2 + ((i * 5) % 13) : 0)) };
});

export function plansFrom(plant: Plant, stock: Stockroom, months: number, revision: number, few = false): Plans {
  const now = stock.shortages(months).rows.filter((r) => r.actions.length || r.shortage !== null);
  const all = plant.orders.length ? now.filter((r) => !r.conditions.includes("excluded")).map((r, i): PlansRow => {
    const shape = (r.shortage ? SHAPES : SOLVED)[i % 5]!;
    const of = r.shortage || Math.max(1, Math.round((r.demand ?? 0) / 10));
    const shortage = r.shortage === null ? [...BEFORE.map(() => null), null] : [...shape.map((part) => (part === 1 ? of : Math.round(of * part))), r.shortage];
    return { code: r.code, uom: r.uom, name: r.name, category: r.category, shortage, orders: shortage.map((q, at) => (at === BEFORE.length ? r.waiting : q === null ? null : q ? Math.max(1, Math.round((r.waiting || 3) * Math.min(1.4, q / of))) : 0)) };
  }).concat(gone()) : [];
  const [kept, days] = [few ? 1 : BEFORE.length + 1, [...BEFORE.map(([day]) => day), CUTOFF]];
  const rows = all.map((r) => ({ ...r, shortage: r.shortage.slice(-kept), orders: r.orders.slice(-kept) })).filter((r) => r.shortage.some((q) => q !== 0));
  const orders = plant.list(months, revision).rows;
  const short = orders.filter((r) => r.status === "short").length;
  return {
    revision, months,
    plans: days.slice(-kept).map((cutoff, at) => {
      const [here, last] = [rows.filter((r) => r.shortage[at]).length, rows.filter((r) => r.shortage.at(-1)).length];
      return { cutoff, publishedAt: `${cutoff}T06:05:00Z`, short: here, unknown: rows.filter((r) => r.shortage[at] === null).length, orders: Math.round((short * here) / (last || 1)), all: orders.length };
    }),
    rows,
  };
}
export function materialFrom(plans: Plans, stock: Stockroom, code: string, uom: string): MaterialPlans | null {
  const row = plans.rows.find((r) => r.code === code && r.uom === uom);
  const now = stock.shortages(plans.months).rows.find((r) => r.code === code && r.uom === uom);
  if (row && !now) return { revision: plans.revision, code, uom, name: row.name, plans: row.shortage.map((shortage, at) => (at > row.shortage.length - 2 ? { asked: false, opening: null, demand: null, incoming: null, shortage: null, orders: null, first: null } : { asked: true, opening: 40, demand: 40 + (shortage ?? 0), incoming: 0, shortage, orders: row.orders[at]!, first: shortage ? "2026-12-14" : null })) };
  if (!row || !now) return null;
  return {
    revision: plans.revision, code, uom, name: row.name,
    plans: row.shortage.map((shortage, at) => {
      if (at === row.shortage.length - 1) return { asked: true, opening: now.opening, demand: now.demand, incoming: now.incoming, shortage, orders: row.orders[at]!, first: now.first };
      const incoming = now.incoming === null ? null : round(now.incoming * 0.6);
      return { asked: true, opening: now.opening, demand: now.demand === null || shortage === null ? null : round((now.opening ?? 0) + (incoming ?? 0) + shortage), incoming, shortage, orders: row.orders[at]!, first: shortage ? now.first : null };
    }),
  };
}
