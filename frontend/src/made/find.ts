/** What Ctrl and K finds in the made-up plant (T066). answers.test.ts holds it against found.ts. */
import { fold } from "hadi-ui";
import type { Found, Named, Some, Source } from "../api/find";
import { wordsOf } from "../search";
import { HELD } from "../words/orders";
import { DELIVERIES, MATERIALS, monthsFrom, type Plant, SUPPLIERS } from "./plant";
import type { Stockroom } from "./stock";

export function found(plant: Plant, stock: Stockroom, text: string, revision: number): Found {
  const fits = wordsOf(text);
  const typed = fold(text);
  const rank = (name: string) => (fold(name) === typed ? 0 : fold(name).startsWith(typed) ? 1 : 2);
  const some = <T>(all: T[], name: (r: T) => string): Some<T> => {
    const rows = all.filter((r) => name(r) && fits(name(r))).sort((a, b) => rank(name(a)) - rank(name(b)) || name(a).localeCompare(name(b)));
    return { total: rows.length, rows: rows.slice(0, 8) };
  };
  const orders = plant.orders.map((o) => o.row);
  const monthOf = (start: string | null) => {
    const i = monthsFrom(13).findIndex((first) => (start ?? "") < first);
    return i < 0 ? null : Math.max(1, i);
  };
  const named = (of: "soLine" | "sec"): Named[] =>
    [...new Set(orders.map((o) => o[of]))].map((name) => {
      const months = orders.filter((o) => o[of] === name).map((o) => monthOf(o.start));
      const inside = months.filter((m) => m !== null);
      return { name, orders: inside.length, later: months.length - inside.length, months: inside.length ? Math.max(...inside) : null };
    });
  const calls = [3, 6, 9, 12].map((months) => ({ months, keys: new Set(plant.buying(months).calls.map((c) => c.key)) }));
  const source = (of: typeof DELIVERIES): Source => {
    const { material: m, po, transfer } = of[0]!;
    const name = SUPPLIERS[m.supplier]!.name;
    const key = name ? `supplier:${name}` : po ? `po:${po}` : `transfer:${transfer}`;
    const material = MATERIALS.includes(m) && plant.orders.length ? { code: m.code, uom: m.uom, asked: true } : null;
    return { key, supplier: name || HELD.unnamed, months: calls.find((c) => c.keys.has(key))?.months ?? null, material, materials: new Set(of.map((d) => d.material)).size };
  };
  const by = (of: (d: (typeof DELIVERIES)[number]) => string) => [...new Set(DELIVERIES.map(of))].filter(Boolean).map((x) => DELIVERIES.filter((d) => of(d) === x));
  const idle = stock.idle(text);
  return {
    revision,
    orders: some(orders.map(({ ref, sec, status }) => ({ ref, sec, status })), (r) => r.ref),
    salesLines: some(named("soLine"), (r) => r.name),
    secs: some(named("sec"), (r) => r.name),
    purchaseOrders: some(by((d) => d.po).map((of) => ({ po: of[0]!.po, ...source(of) })), (r) => r.po),
    suppliers: some(by((d) => SUPPLIERS[d.material.supplier]!.name).map(source), (r) => r.supplier),
    idle: { total: idle.total, rows: idle.rows.sort((a, b) => rank(a.code) - rank(b.code)).slice(0, 8) },
  };
}
