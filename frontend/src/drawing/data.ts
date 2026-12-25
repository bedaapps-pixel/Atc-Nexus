/** What the drawing counts, out of the made-up plant. Nothing here is a new calculation of an order: each figure counts rows by what Nexus says of them already. */
import { addDays, type Format } from "hadi-ui";
import type { Overview } from "../api/overview";
import type { Buying } from "../api/buying";
import type { Held, OrderRow } from "../api/orders";
import { DELIVERIES, lateBy, MATERIALS, SUPPLIERS, usableOn } from "../made/plant";
import { monthsAfter } from "../range";

/** The states of page 12. Data Issue is in two: who waits for a date, and what the files have to say first. */
export type Part = "ready" | "covered" | "late" | "confirm" | "fix" | "short" | "none";
export const PARTS: Record<Part, { label: string; short: string; means: string }> = {
  ready: { label: "Ready Now", short: "Ready Now", means: "Stock covers what it asks for." },
  covered: { label: "Covered by Incoming", short: "Covered", means: "What is not in stock arrives in time." },
  late: { label: "Late Material", short: "Late", means: "Everything has a date, some of it after the start." },
  confirm: { label: "Data Issue: date unconfirmed", short: "No date", means: "It counts on a late delivery without a new date." },
  fix: { label: "Data Issue: files to put right", short: "Files", means: "Something in the files is missing or does not agree." },
  short: { label: "Uncovered Shortage", short: "Shortage", means: "Something is covered by neither stock nor an open delivery." },
  none: { label: "No material lines", short: "No lines", means: "It waits for no material." },
};
export const ORDER: Part[] = ["ready", "covered", "late", "confirm", "short", "fix", "none"];
export const partOf = (r: OrderRow): Part => (r.status === "data" ? (r.unconfirmed ? "confirm" : "fix") : r.status);

export const keysOf = (r: OrderRow) => [...new Set(r.held.map((h) => h.key))];
/** A fault frees nothing: what comes after it is not known (R024). */
export const isFault = (h: Held) => h.kind === "check" || h.kind === "start";
const freeable = (r: OrderRow) => r.held.length > 0 && !r.held.some(isFault);

export interface Answer {
  key: string;
  name: string;
  /** What is asked of them. */
  ask: string;
  kind: "call" | "buy";
  holds: number;
  frees: number;
  first: string | null;
}
export function answers(rows: OrderRow[]): Answer[] {
  const by = new Map<string, Answer>();
  for (const r of rows)
    for (const key of keysOf(r)) {
      const h = r.held.find((x) => x.key === key)!;
      if (isFault(h)) continue;
      const buy = h.kind === "buy";
      const a = by.get(key) ?? { key, name: buy ? h.material : h.supplier || `Supplier not named, ${key.slice(key.indexOf(":") + 1)}`, ask: buy ? h.name : "", kind: buy ? ("buy" as const) : ("call" as const), holds: 0, frees: 0, first: null };
      a.holds++;
      if (r.alone === key) a.frees++;
      if (r.start && (!a.first || r.start < a.first)) a.first = r.start;
      by.set(key, a);
    }
  for (const a of by.values())
    if (a.kind === "call") {
      const of = rows.flatMap((r) => r.held.filter((h) => h.key === a.key));
      a.ask = of.some((h) => h.kind === "confirm") ? "Give a new date" : "Deliver earlier";
    }
  return [...by.values()].sort((a, b) => b.frees - a.frees || b.holds - a.holds || a.name.localeCompare(b.name));
}
/** The orders that nothing holds once all of these have answered. */
export const freed = (rows: OrderRow[], ticked: ReadonlySet<string>) => rows.filter((r) => freeable(r) && keysOf(r).every((k) => ticked.has(k)));

// ------------------------------------------------------------------ the flow

export interface Node { id: string; label: string; under?: string; part?: Part; rows: OrderRow[]; quiet?: boolean }
export interface Ribbon { from: string; to: string; part: Part; rows: OrderRow[] }
export interface FlowData { columns: { title: string; nodes: Node[] }[]; ribbons: Ribbon[] }
const NAMED = 7;

export function flowOf(rows: OrderRow[], cutoff: string, format: Format): FlowData {
  const found = answers(rows);
  const alone = found.filter((a) => a.frees > 0);
  const named = new Map(alone.slice(0, NAMED).map((a) => [a.key, a]));
  const when = (r: OrderRow) => (!r.start ? "never" : r.start <= cutoff ? "passed" : r.start.slice(0, 7));
  const who = (r: OrderRow): string => {
    const part = partOf(r);
    if (part === "ready" || part === "covered" || part === "none") return part;
    if (r.held.some(isFault)) return "files";
    if (r.alone) return named.has(r.alone) ? r.alone : "others";
    return keysOf(r).length === 2 ? "two" : "more";
  };
  const months = [...new Set(rows.map(when))].filter((m) => m !== "passed" && m !== "never").sort();
  const left: Node[] = [
    { id: "passed", label: "Start has passed", rows: [] },
    ...months.map((m, i) => ({ id: m, label: i === 0 && m === cutoff.slice(0, 7) ? `Rest of ${format.month(`${m}-01`).split(" ")[0]}` : format.month(`${m}-01`), rows: [] })),
    { id: "never", label: "No Start", rows: [] },
  ];
  const middle: Node[] = ORDER.map((p) => ({ id: `s:${p}`, label: PARTS[p].label, part: p, rows: [] }));
  const right: Node[] = [
    { id: "ready", label: "Can start now", under: "Planning", part: "ready", rows: [] },
    { id: "covered", label: "Arrives in time", under: "Nobody has to act", part: "covered", rows: [] },
    ...[...named.values()].map((a) => ({ id: a.key, label: a.kind === "buy" ? `Buy ${a.name}` : a.name, under: a.ask, rows: [] })),
    { id: "others", label: `${alone.length - named.size} other single answers`, under: "One answer frees each", rows: [] },
    { id: "two", label: "Two answers", under: "Both have to come", quiet: true, rows: [] },
    { id: "more", label: "Three or more", under: "All have to come", quiet: true, rows: [] },
    { id: "files", label: "The files first", under: "Put right in Odoo", part: "fix", rows: [] },
    { id: "none", label: "No material lines", under: "Waits for no material", part: "none", rows: [] },
  ];
  const all = [left, middle, right];
  const ribbons = new Map<string, Ribbon>();
  const add = (from: string, to: string, part: Part, r: OrderRow) => {
    const at = `${from}>${to}>${part}`;
    const it = ribbons.get(at) ?? { from, to, part, rows: [] };
    it.rows.push(r);
    ribbons.set(at, it);
  };
  for (const r of rows) {
    const [a, part, c] = [when(r), partOf(r), who(r)];
    left.find((n) => n.id === a)!.rows.push(r);
    middle.find((n) => n.part === part)!.rows.push(r);
    right.find((n) => n.id === c)!.rows.push(r);
    add(a, `s:${part}`, part, r);
    add(`s:${part}`, c, part, r);
  }
  return {
    columns: ["When they start", "Where they stand", "Whose answer they wait for"].map((title, i) => ({ title, nodes: all[i]!.filter((n) => n.rows.length) })),
    ribbons: [...ribbons.values()],
  };
}

// ------------------------------------------------------------------ the weeks

export interface Week { first: string; last: string; name: string; month: string; before?: boolean }
/** The weeks of the book: 1 to 7, 8 to 14, 15 to 21, 22 to the end. The first one holds all that is older. */
export function weeksOf(cutoff: string, months: number, format: Format): Week[] {
  const out: Week[] = [];
  for (const m of monthsAfter(cutoff).slice(0, months)) {
    const end = addDays(addDays(`${m.slice(0, 7)}-28`, 4).slice(0, 8) + "01", -1);
    for (const [a, b] of [["01", "07"], ["08", "14"], ["15", "21"], ["22", end.slice(8)]] as const) {
      const [first, last] = [`${m.slice(0, 7)}-${a}`, `${m.slice(0, 7)}-${b}`];
      if (last < cutoff) continue;
      out.push({ first, last, month: m, name: `${Number(a)} to ${Number(b)} ${format.monthShort(m)}` });
    }
  }
  return [{ first: "0000", last: addDays(out[0]!.first, -1), name: `Before ${format.date(out[0]!.first)}`, month: "", before: true }, ...out];
}
export interface Lanes {
  weeks: Week[];
  /** Of the orders with a Start: due by the end of the week, and of those the ones whose material is there by then. */
  due: number[];
  able: number[];
  starts: OrderRow[][];
  arrives: { code: string; name: string; from: string }[][];
  undated: number;
  /** Materials that no delivery covers from this week on: first missing in it, and all up to it. */
  falls: { code: string; uom: string; name: string }[][];
  below: number[];
  groups: { name: string; total: number; open: number; cells: { n: number; open: number; rows: OrderRow[] }[] }[];
}
export function lanesOf(rows: OrderRow[], cutoff: string, months: number, format: Format): Lanes {
  const weeks = weeksOf(cutoff, months, format);
  const dated = rows.filter((r) => r.start);
  const at = (day: string) => Math.max(0, weeks.findIndex((w) => day <= w.last));
  const starts = weeks.map((): OrderRow[] => []);
  for (const r of dated) starts[at(r.start!)]!.push(r);
  const due = weeks.map((w) => dated.filter((r) => r.start! <= w.last).length);
  // On the day of the files at the earliest: nothing can be there before it is known.
  const able = weeks.map((w) => { const day = w.last < cutoff ? cutoff : w.last; return dated.filter((r) => r.start! <= w.last && r.ready && r.ready <= day).length; });
  const arrives = weeks.map((): Lanes["arrives"][number] => []);
  for (const d of DELIVERIES) if (!lateBy(d)) { const day = usableOn(d.due); if (day <= weeks.at(-1)!.last) arrives[at(day)]!.push({ code: d.material.code, name: d.material.name, from: SUPPLIERS[d.material.supplier]!.name || "Supplier not named" }); }
  const falls = weeks.map((): Lanes["falls"][number] => []);
  for (const m of MATERIALS) {
    const first = dated.filter((r) => r.held.some((h) => h.kind === "buy" && h.material === m.code)).map((r) => r.start!).sort()[0];
    if (first) falls[at(first)]!.push({ code: m.code, uom: m.uom, name: m.name });
  }
  let sum = 0;
  const below = falls.map((f) => (sum += f.length));
  const names = [...new Set(dated.map((r) => r.group))].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b));
  const open = (of: OrderRow[]) => of.filter((r) => !["ready", "covered", "none"].includes(partOf(r))).length;
  const groups = names.map((g) => {
    const mine = dated.filter((r) => r.group === g);
    return { name: g || "No product group", total: mine.length, open: open(mine), cells: starts.map((s) => { const rows = s.filter((r) => r.group === g); return { n: rows.length, open: open(rows), rows }; }) };
  });
  return { weeks, due, able, starts, arrives, undated: DELIVERIES.filter((d) => lateBy(d)).length, falls, below, groups };
}

/** The plans that Nexus keeps, the oldest first: Ready Now in each. Made up, as everything here. */
export const PLANS = [
  ["2026-11-19", 58], ["2026-11-23", 61], ["2026-11-26", 60], ["2026-11-30", 66], ["2026-12-03", 71],
  ["2026-12-07", 69], ["2026-12-10", 74], ["2026-12-14", 79], ["2026-12-17", 82],
] as const;
export interface All { overview: Overview; buying: Buying; rows: OrderRow[] }
