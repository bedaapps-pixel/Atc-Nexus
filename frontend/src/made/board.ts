/** What the two views of Overview get of the made-up plant (T129). Each figure is counted out of what its other pages say. */
import { addDays } from "hadi-ui";
import type { ActionRow } from "../api/buying";
import type { Board, OneWeek, Week, Weeks, Who } from "../api/board";
import type { OrderRow, State } from "../api/orders";
import type { Months } from "../range";
import { CUTOFF, DELIVERIES, lateBy, MATERIALS, monthsFrom, type Plant, round } from "./plant";
import { spansIn, type Stockroom } from "./stock";

const STATES: State[] = ["data", "short", "late", "covered", "ready", "none"];
/** Ready Now in the plans before, of every hundred of today. */
const BEFORE = [["2026-11-19", 67], ["2026-11-23", 71], ["2026-11-26", 70], ["2026-11-30", 77], ["2026-12-03", 83], ["2026-12-07", 80], ["2026-12-10", 86], ["2026-12-14", 92], ["2026-12-17", 95]] as const;
const SHOWN = 40;

/** The weeks of the book: 1 to 7, 8 to 14, 15 to 21, 22 to the end. The first one holds all that is older, but not where the months begin later. */
function weeksOf(months: Months, skip: number, cutoff = CUTOFF): Week[] {
  const every = monthsFrom(months).flatMap((m): Week[] => spansIn(m, "week"));
  if (skip) return every;
  const here = every.filter((w) => w.last >= cutoff);
  return [{ first: null, last: addDays(here[0]!.first!, -1) }, ...here];
}
/** One month by day, and before it one for all that is older. */
function daysOf(month: string, skip: number): Week[] {
  const days = spansIn(`${month}-01`, "day").filter((d) => skip || d.last >= CUTOFF);
  return [{ first: null, last: addDays(days[0]!.first, -1) }, ...days];
}
const weekIn = (weeks: Week[], day: string | null) => (day ? weeks.findIndex((w) => day <= w.last) : -1);

export const boardOf = (plant: Plant, months: Months, skip: number, revision: number) => boardFrom(plant.list(months, revision).rows, plant.buying(months).actions, CUTOFF, months, skip, revision);
/** Out of the rows of MO Readiness and Procurement alone: so it is held to what the server says of the same rows (answers.test.ts). */
export function boardFrom(rows: OrderRow[], actions: ActionRow[], cutoff: string, months: Months, skip: number, revision: number): Board {
  const weeks = weeksOf(months, skip, cutoff);
  const answers = new Map<string, Who>();
  for (const h of rows.flatMap((r) => r.held)) {
    if (h.kind === "check" || h.kind === "start") continue;
    const there = answers.get(h.key);
    if (there) there.kinds = [...new Set([...there.kinds, h.kind])].sort();
    else answers.set(h.key, { key: h.key, kinds: [h.kind], supplier: h.supplier, material: h.kind === "buy" ? { code: h.material, uom: h.uom, name: h.name, here: actions.some((a) => a.action === "purchase" && a.code === h.material && a.uom === h.uom) } : null });
  }
  const keys = [...answers.keys()].sort();
  const groups = [...new Set(rows.map((r) => r.group))].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b));
  const sets = [""];
  const orders: Board["orders"] = { n: [], week: [], ready: [], state: [], group: [], waits: [], fault: [], unconfirmed: [] };
  for (const r of rows) {
    const set = [...new Set(r.held.filter((h) => answers.has(h.key)).map((h) => keys.indexOf(h.key)))].sort((a, b) => a - b).join();
    if (!sets.includes(set)) sets.push(set);
    orders.n.push(r.n);
    orders.week.push(weekIn(weeks, r.start));
    orders.ready.push(r.ready && r.ready <= cutoff ? 0 : weekIn(weeks, r.ready));
    orders.state.push(STATES.indexOf(r.status));
    orders.group.push(groups.indexOf(r.group));
    orders.waits.push(sets.indexOf(set));
    orders.fault.push(Number(r.held.some((h) => !answers.has(h.key))));
    orders.unconfirmed.push(Number(r.unconfirmed));
  }
  const ready = Object.fromEntries(groups.map((g) => [g, rows.filter((r) => r.group === g && r.status === "ready").length]).filter(([, n]) => n)) as Record<string, number>;
  const less = (part: number) => Object.fromEntries(Object.entries(ready).map(([g, n]) => [g, Math.round((n * part) / 100)]));
  return {
    revision, cutoff, weeks, states: STATES, groups, answers: keys.map((k) => answers.get(k)!), sets: sets.map((s) => (s ? s.split(",").map(Number) : [])), orders,
    passed: rows.filter((r) => r.passed !== null).length, plans: skip ? [] : [...BEFORE.map(([cutoff, part]) => ({ cutoff, ready: less(part) })), { cutoff, ready }],
  };
}

/** The balance of each material that runs short at the end of each week, and the deliveries that have a day. */
function known(stock: Stockroom, months: Months, skip: number, near = "") {
  const weeks = near ? daysOf(near, skip) : weeksOf(months, skip);
  const reach = skip + monthsFrom(months).length;
  const all = MATERIALS.flatMap((m) => stock.detail(m.n, reach) ?? []);
  const comes = all.filter((m) => !m.excluded).flatMap((m) => m.receipts.filter((r) => r.usable && !r.overdue && r.qty && r.usable <= weeks.at(-1)!.last && (!weeks[0]!.first || r.usable >= weeks[0]!.first)).map((r) => ({ of: m, r })));
  const closing = (m: (typeof all)[number], last: string) =>
    round(m.opening! + m.receipts.filter((r) => r.counted && (r.overdue || r.usable! <= last)).reduce((sum, r) => sum + r.qty!, 0) - m.needs.filter((n) => n.start <= last).reduce((sum, n) => sum + n.qty!, 0));
  const below = weeks.map((w) => (w.first || (near && w.last.slice(0, 7) !== near) ? new Map(all.filter((m) => m.conditions.includes("short")).map((m) => [m, closing(m, w.last)] as const).filter(([, q]) => q < 0)) : null));
  const fresh = below.map((b, i) => (b && below[i - 1] ? [...b.keys()].filter((m) => !below[i - 1]!.has(m)) : null));
  // As Procurement has them: one whose quantity is not known is asked about too.
  const left = new Set(all.filter((m) => m.excluded).map((m) => m.code));
  return { weeks, comes, below, fresh, late: DELIVERIES.filter((d) => lateBy(d) && !left.has(d.material.code)).length };
}
export function weeksIn(stock: Stockroom, months: Months, skip: number, revision: number, near = "", plant?: Plant): Weeks {
  const { weeks, comes, below, fresh, late } = known(stock, months, skip, near);
  const rows = near && plant ? plant.list(months, revision).rows : null;
  const orders = rows && {
    week: rows.map((r) => (r.start && r.start > weeks.at(-1)!.last ? weeks.length : weekIn(weeks, r.start))),
    ready: rows.map((r) => (r.ready && r.ready <= CUTOFF ? 0 : weekIn(weeks, r.ready))),
  };
  return {
    ...(orders && { orders }), revision, weeks, deliveries: weeks.map((_, i) => comes.filter(({ r }) => weekIn(weeks, r.usable) === i).length), late, below: below.map((b) => b?.size ?? null), fresh: fresh.map((f) => f?.length ?? null) };
}
export function weekOf(stock: Stockroom, months: Months, skip: number, revision: number, at: number, near = ""): OneWeek {
  const { weeks, comes, below, fresh } = known(stock, months, skip, near);
  const here = comes.filter(({ r }) => weekIn(weeks, r.usable) === at).sort((a, b) => a.r.usable!.localeCompare(b.r.usable!) || a.of.code.localeCompare(b.of.code));
  const under = [...(below[at] ?? [])].map(([m, closing]) => ({ code: m.code, uom: m.uom, name: m.name, closing, fresh: !!fresh[at]?.includes(m) })).sort((a, b) => Number(b.fresh) - Number(a.fresh) || a.code.localeCompare(b.code));
  return {
    revision,
    deliveries: { count: here.length, rows: here.slice(0, SHOWN).map(({ of, r }) => ({ n: r.n, code: of.code, uom: of.uom, name: of.name, supplier: r.supplier, usable: r.usable!, qty: r.qty, asked: true })) },
    below: { count: under.length, rows: under.slice(0, SHOWN) },
  };
}
