/**
 * The materials of the made-up plant, for Material Explorer, Material Plan and Shortage Analysis. Who asks for what and
 * where it comes from is what the made-up orders say; here it is only added up, so that a panel, a list and an order
 * say one figure. Like the plant it speaks as the server does: answers.test.ts holds it against materials.ts.
 */
import { addDays } from "hadi-ui";
import type { Action, By, Condition, ExcludedBy, IdleMaterials, MaterialDetail, MaterialHead, MaterialRow, MonthLine, NeedLine, ReceiptLine, Served, ShortageRow, Shortages } from "../api/materials";
import type { OrderRow } from "../api/orders";
import { monthsAfter } from "../range";
import { wordsOf } from "../search";
import { CUTOFF, DELIVERIES, differs, lastDay, lateBy, MATERIALS, MONTHS_FROM, monthsFrom, type Brought, type Material, type Plant, round, SUPPLIERS, TWO, usableOn } from "./plant";

const CATEGORY = ["Raw Material / Steel", "Raw Material / Insulation", "Consumables"];
export const IDLE = [
  { code: "BL-0009", uom: "PC", name: "Bushing, low voltage, 1 kV, 630 A, old pattern", onHand: 34, held: 0 },
  { code: "CW-0180", uom: "KG", name: "Round copper wire, enamelled, 1.80 mm, grade 2", onHand: 412.65, held: 12.5 },
  { code: "PT-0009", uom: "KG", name: "Paint, green, 20 kg", onHand: 0, held: 0 },
];
/** Asked for by an order without a Start alone, so that nobody knows what it needs. */
const BLIND = "PW-0001";
const month1 = (day: string) => `${day.slice(0, 7)}-01`;
/** The periods of a month as the book cuts it, and each day of it. */
export function spansIn(month: string, by: By): { first: string; last: string }[] {
  const end = addDays(monthsAfter(month)[1]!, -1);
  const day = (n: number) => `${month.slice(0, 8)}${String(n).padStart(2, "0")}`;
  const days = Number(end.slice(8));
  const begins = { month: [1], half: [1, 16], week: [1, 8, 15, 22], day: Array.from({ length: days }, (_, i) => i + 1) }[by];
  return begins.map((n, i) => ({ first: day(n), last: day((begins[i + 1] ?? days + 1) - 1) }));
}
const sum = (of: (number | null)[]) => (of.includes(null) ? null : round((of as number[]).reduce((a, b) => a + b, 0)));

interface Asked {
  row: OrderRow;
  line: Omit<NeedLine, "status" | "reason">;
  takes: { of: Brought; qty: number }[];
}

export class Stockroom {
  private readonly asked = new Map<Material, Asked[]>();

  /** `excluded`: who excluded each code, for its panel. */
  constructor(plant: Plant, private readonly excluded: ReadonlyMap<string, ExcludedBy> = new Map()) {
    if (!plant.orders.length) return;
    for (const m of MATERIALS) this.asked.set(m, []);
    for (const { row, waits, left } of plant.orders) {
      if (!row.start) continue; // it is not planned, so nothing is asked for
      plant.one(row.n, 1)!.lines.forEach((l, i) => {
        const m = MATERIALS.find((x) => x.code === l.code);
        if (!m || l.via || !l.need) return;
        const known = !m.fault || differs(m);
        const gapAtStart = !known || row.start! < CUTOFF ? null : round(l.need - l.stock! - (l.dated! - l.late!));
        this.asked.get(m)!.push({
          row,
          line: {
            n: row.n * 10 + i, order: row.ref, orderN: row.n, start: row.start!, sec: row.sec, product: row.product, qty: l.need,
            fromStock: known ? l.stock : null, fromOverdue: known ? l.overdue : null, fromDated: known ? l.dated : null, uncovered: known ? l.missing : null, gapAtStart, lastUsable: l.last,
          },
          takes: [...waits, ...left].filter((w) => w.delivery && w.material === m && w.via === row.ref).map((w) => ({ of: w.delivery!, qty: w.qty })),
        });
      });
    }
  }

  list = (months: number): MaterialRow[] => [...this.asked.keys()].map((m) => this.of(m, months).row).sort(inTurn);
  /** How many are below zero at the end of each month, for Overview. `skip`: so many months lie before the first. */
  below = (skip: number, count: number): number[] => {
    const short = this.list(skip + count).filter((r) => r.conditions.includes("short"));
    return Array.from({ length: count }, (_, i) => short.filter((r) => (r.balances[skip + i] ?? 0) < 0).length);
  };
  detail = (n: number, months: number): MaterialDetail | null => (this.asked.size && MATERIALS[n - 1] ? this.of(MATERIALS[n - 1]!, months).detail : null);

  /** One material in a finer cut, from a month on: each figure is counted out of its orders and deliveries. */
  near(n: number, first: string, months: number, by: By): MonthLine[] | null {
    const all = this.detail(n, 12);
    if (!all) return null;
    const known = all.months[0]!.closing !== null;
    const until = (day: string, credited: boolean) =>
      round((all.opening ?? 0) + sum(all.receipts.filter((r) => r.counted && (r.overdue ? credited : r.usable! <= day)).map((r) => r.qty))! - sum(all.needs.filter((x) => x.start <= day).map((x) => x.qty))!);
    let before: number | null = null;
    return monthsAfter(first).slice(0, months).flatMap((month): { first: string; last: string | null }[] => [...spansIn(month, by), ...(month === MONTHS_FROM ? [{ first: month, last: null }] : [])]).map(({ first: from, last }): MonthLine => {
      const older = from === MONTHS_FROM && last !== null;
      const end = last ?? addDays(monthsAfter(from)[1]!, -1);
      const credited = last === null || month1(from) !== MONTHS_FROM;
      const needs = last === null ? [] : all.needs.filter((x) => (older || x.start >= from) && x.start <= last);
      const comes = last === null ? [] : all.receipts.filter((r) => r.counted && !r.overdue && r.usable! >= from && r.usable! <= last);
      const [demand, dated, credit] = [sum(needs.map((x) => x.qty))!, sum(comes.map((r) => r.qty))!, last === null ? sum(all.receipts.filter((r) => r.counted && r.overdue).map((r) => r.qty))! : 0];
      const closing = known ? until(end, credited) : null;
      const opening = known ? (before ?? round(closing! + demand - dated - credit)) : null;
      before = closing;
      const hangs = closing !== null && credited && closing >= 0 && closing < (sum(all.receipts.filter((r) => r.counted && r.overdue).map((r) => r.qty)) ?? 0);
      return { first: from, opening, demand: known ? demand : null, backlog: older ? sum(needs.filter((x) => x.start < from).map((x) => x.qty))! : 0, fromStock: known ? sum(needs.map((x) => x.fromStock)) : null, incoming: round(dated + credit), dated, credit, nextMonth: 0, gap: known ? sum(needs.map((x) => x.uncovered)) : null, closing, hangs, last, missed: null };
    });
  }

  idle(text: string): Omit<IdleMaterials, "revision"> {
    const rows = IDLE.filter((m) => wordsOf(text)(m.code, m.name)).map((m) => ({ ...m, excluded: this.excluded.has(m.code) }));
    return { total: rows.length, rows };
  }

  shortages(months: number): Omit<Shortages, "revision" | "months"> {
    const pair = (a: Asked) => JSON.stringify([a.row.group, a.row.sec]);
    const of = [...this.asked.keys()].map((m) => this.of(m, months));
    const pairs = [...new Set(of.flatMap((x) => x.needs.map(pair)))].sort();
    const lates = new Set(DELIVERIES.filter((d) => lateBy(d) && !this.excluded.has(d.material.code) && d.material.fault !== "unit").map((d) => d.material.n));
    const rows = of.map(({ row, needs }): ShortageRow => {
      const { n, code, uom, name, conditions, shortFrom, waiting, onHand, held, opening, older, first, category, credit } = row;
      const actions = toDo(row, MATERIALS[n - 1]!, lates.has(n));
      const said = { n, code, uom, name, conditions, actions, fault: differs(MATERIALS[n - 1]!) ? "" : MATERIALS[n - 1]!.fault, shortFrom, waiting, onHand, held, opening, older, first, category, credit };
      return { ...said, demand: sum(row.demand), incoming: sum(row.incoming), shortage: sum(row.gaps), closing: row.balances.at(-1)!, asks: [...new Set(needs.map(pair))].map((p) => pairs.indexOf(p)).sort((a, b) => a - b) };
    });
    return { asks: pairs.map((p) => JSON.parse(p) as [string, string]).map(([group, sec]) => ({ group, sec })), lateUnasked: 0, rows: rows.sort((a, b) => (b.waiting ?? 0) - (a.waiting ?? 0) || (a.first ?? "9999").localeCompare(b.first ?? "9999") || a.code.localeCompare(b.code)) };
  }

  private of(m: Material, months: number) {
    const firsts = monthsFrom(months);
    const until = monthsFrom(months + 1).at(-1)!;
    const all = this.asked.get(m)!;
    const needs = all.filter((a) => a.row.start! < until).sort((a, b) => a.row.start!.localeCompare(b.row.start!) || a.row.n - b.row.n);
    const blind = m.code === BLIND;
    const known = !m.fault || differs(m);
    const monthOf = (day: string) => `${day.slice(0, 7)}-01`;
    const counted = (day: string) => (day < MONTHS_FROM ? MONTHS_FROM : monthOf(day));
    /** What is still missing at the end of a month: what nothing covers, and what comes on a known day after it. */
    const missing = (a: Asked, first: string) =>
      round(a.line.uncovered! + a.takes.filter((t) => !lateBy(t.of) && usableOn(t.of.due) >= monthsFrom(13)[monthsFrom(13).indexOf(first) + 1]!).reduce((s, t) => s + t.qty, 0));
    const total = (of: Asked[], what: (a: Asked) => number) => round(of.reduce((s, a) => s + what(a), 0));

    const short = all.some((a) => a.line.uncovered);
    /** Whoever has to buy has nothing to spare. */
    const lots = DELIVERIES.filter((d) => d.material === m).map((d) => ({ d, open: round((short ? 0 : d.extra) + all.flatMap((a) => a.takes.filter((t) => t.of === d)).reduce((s, t) => s + t.qty, 0)) })).filter((l) => l.open);
    const opening = known ? round(total(all, (a) => a.line.fromStock!) + (short ? 0 : 40)) : null;
    const late = m.fault === "unit" ? null : round(lots.filter((l) => lateBy(l.d)).reduce((s, l) => s + l.open, 0));
    let before = opening;
    const lines = firsts.map((first, i) => {
      const of = needs.filter((a) => counted(a.row.start!) === first);
      const demand = total(of, (a) => a.line.qty);
      const comes = (day: (d: Brought) => string) => (late === null ? null : round(lots.filter((l) => !lateBy(l.d) && day(l.d).slice(0, 7) === first.slice(0, 7)).reduce((s, l) => s + l.open, 0)));
      const dated = comes((d) => usableOn(d.due));
      const credit = late === null ? null : i ? 0 : late;
      const incoming = dated === null ? null : round(dated + credit!);
      const line = {
        first, opening: before, demand, backlog: total(of.filter((a) => a.row.start! < MONTHS_FROM), (a) => a.line.qty), fromStock: known ? total(of, (a) => a.line.fromStock!) : null, incoming, dated, credit,
        nextMonth: late === null ? null : round(lots.filter((l) => !lateBy(l.d) && monthOf(l.d.due) === first && monthOf(usableOn(l.d.due)) !== first).reduce((s, l) => s + l.open, 0)),
        gap: known ? total(of, (a) => missing(a, first)) : null, closing: before === null ? null : round(before + incoming! - demand), hangs: false,
      };
      line.hangs = line.closing !== null && line.closing >= 0 && line.closing < (late ?? 0);
      before = line.closing;
      return line;
    });
    const closing = lines.map((l) => l.closing);
    const lowest = known ? Math.min(...(closing as number[])) : null;
    const used = known ? total(needs, (a) => a.line.fromOverdue!) : 0;
    const slow = known && !differs(m) ? total(needs, (a) => a.line.fromDated! - (a.row.start! < CUTOFF ? 0 : a.line.qty - a.line.fromStock! - a.line.gapAtStart!)) : 0;
    const buy = known && !differs(m) ? total(needs, (a) => a.line.uncovered!) : 0;
    const conditions: Condition[] = !known ? ["check"] : lowest! < 0 ? ["short"] : late && lowest! < late ? ["risk"] : used || slow ? ["wait"] : [];
    if (differs(m) || blind) conditions.push("check");
    const by = this.excluded.get(m.code) ?? null;
    const actions: Action[] = by ? [] : [
      ...(m.fault || blind ? [{ kind: "check" as const, qty: null }] : []),
      ...(known && late ? [{ kind: "confirm" as const, qty: used }] : []),
      ...(slow ? [{ kind: "advance" as const, qty: slow }] : []),
      ...(buy ? [{ kind: "buy" as const, qty: buy }] : []),
      ...(known && m.held && (buy || slow || used) ? [{ kind: "hold" as const, qty: Math.min(m.held, Math.max(0, -lowest!)) }] : []),
    ];
    const said = blind ? lines.map((l) => ({ ...l, opening: l === lines[0] ? opening : null, demand: null, fromStock: null, gap: null, closing: null, hangs: false })) : lines;
    const lined = needs.map(({ line }): NeedLine => {
      const [status, reason] = !known
        ? (["data", m.fault] as const)
        : differs(m) ? (["data", "incoming_differs"] as const)
        : line.uncovered ? (["short", "uncovered"] as const)
        : line.fromOverdue ? (["data", "date_unconfirmed"] as const)
        : line.lastUsable && line.lastUsable > line.start ? (["late", "late"] as const)
        : line.fromDated ? (["covered", "covered"] as const)
        : (["ready", "stock"] as const);
      return { ...line, status, reason };
    });
    const affected = by ? [] : lined.filter((n) => ["data", "short", "late"].includes(n.status));
    const head: MaterialHead = {
      n: m.n, code: m.code, uom: m.uom, name: m.name, conditions: by ? ["excluded"] : conditions.length ? conditions : ["enough"], actions, shortFrom: by ? null : (said.find((l) => (l.closing ?? 0) < 0)?.first ?? null), waiting: blind && !by ? null : affected.length,
      onHand: opening === null ? null : round(opening + m.held), held: opening === null ? null : m.held, opening, older: blind ? null : lines[0]!.backlog, first: affected[0]?.start ?? null,
    };
    const row: MaterialRow = {
      ...head, category: CATEGORY[m.n % 3]!, disputed: differs(m), demand: said.map((l) => l.demand), incoming: said.map((l) => l.incoming), dated: said.map((l) => l.dated), balances: said.map((l) => l.closing), fromStock: said.map((l) => l.fromStock), gaps: said.map((l) => l.gap),
      hangs: said.map((l) => l.hangs), credit: late,
    };
    const receipts = lots.map(({ d, open }): ReceiptLine => {
      const counts = m.fault !== "unit";
      const has = (of: Asked[]) => of.flatMap((a) => a.takes.filter((t) => t.of === d).map((t): Served => ({ n: a.row.n, ref: a.row.ref, sec: a.row.sec, start: a.row.start!, qty: t.qty, waits: lateBy(d) > 0 || usableOn(d.due) > a.row.start! })));
      const orders = has(needs);
      const given = round(orders.reduce((s, o) => s + o.qty, 0));
      const later = round(has(all).reduce((s, o) => s + o.qty, 0) - given);
      const waits = lateBy(d) ? [] : orders.filter((o) => o.waits);
      const lateFor = waits[0]?.start ?? null;
      return {
        n: d.row, ref: d.transfer, po: d.po, supplier: SUPPLIERS[m.supplier]!.name, scheduled: d.due, usable: lateBy(d) || !counts ? null : usableOn(d.due), overdue: counts && lateBy(d) > 0, daysOverdue: counts ? lateBy(d) || null : null,
        counted: counts, whyNot: counts ? "" : "unit", qty: open, uom: counts ? m.uom : "PC", spare: counts ? round(open - given - later) : null, serves: orders.length, orders, used: given, later: known ? later : null,
        late: round(waits.reduce((s, o) => s + o.qty, 0)), lateFor, askFor: lastDay(lateFor),
      };
    });
    const old = needs.filter((a) => a.row.start! < MONTHS_FROM);
    const detail: MaterialDetail = {
      ...head, excluded: by, fault: differs(m) ? "" : m.fault, unread: blind ? 1 : 0, disputed: differs(m), control: differs(m) ? TWO.stockReport : opening === null ? null : round(receipts.reduce((s, r) => s + r.qty!, 0)),
      received: round(receipts.filter((r) => r.counted).reduce((s, r) => s + r.qty!, 0)), lowest: blind ? null : lowest, months: said,
      olderDemand: [...new Set(old.map((a) => monthOf(a.row.start!)))].map((month) => {
        const of = old.filter((a) => monthOf(a.row.start!) === month);
        return { month, demand: total(of, (a) => a.line.qty), left: firsts.map((first) => (known ? total(of, (a) => missing(a, first)) : null)) };
      }),
      needs: lined, laterNeeds: all.length - needs.length, receipts,
    };
    return { row, detail, needs };
  }
}
/** The same actions as Procurement names them, in the order of page 14. */
function toDo(row: MaterialRow, m: Material, late: boolean): ShortageRow["actions"] {
  const qty = (kind: Action["kind"]) => row.actions.find((a) => a.kind === kind)?.qty;
  if (row.conditions.includes("excluded")) return [];
  const fault = m.fault && !differs(m);
  const all = { purchase: qty("buy"), expedite: qty("advance"), late: qty("confirm") ?? (late ? (fault ? null : 0) : undefined), hold: qty("hold") };
  return [
    ...(["purchase", "expedite", "late", "hold"] as const).flatMap((kind) => ((q) => (q === undefined ? [] : [{ kind, qty: q }]))(all[kind])),
    ...(differs(m) ? [{ kind: "verify" as const, qty: null }] : []),
    ...(qty("check") !== undefined && !differs(m) ? [{ kind: "data" as const, qty: null }] : []),
  ];
}
/** What runs short first, then what holds back the most orders. */
const inTurn = (a: MaterialHead, b: MaterialHead) => (a.shortFrom ?? "9999").localeCompare(b.shortFrom ?? "9999") || (b.waiting ?? 0) - (a.waiting ?? 0) || a.code.localeCompare(b.code);
