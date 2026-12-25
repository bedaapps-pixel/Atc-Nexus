/**
 * Two of a kind held against each other. Every figure is the one that the page of its kind shows: here is only said
 * which of the two is the better one, what both have in common, and which other one is worth a look.
 */
import type { Call, SupplierDetail, Waiting } from "./api/buying";
import { keyOf, type MaterialDetail, type MaterialHead, type NeedLine } from "./api/materials";
import type { OrderDetail, OrderRow } from "./api/orders";
import { nameOf } from "./board";
import { thingsOf, type Thing } from "./order-map";

export type Side = "a" | "b";
/** What one of the two says of a thing. `n`: the figure behind the words, where there is one to be held against the other. */
export interface Said {
  text: string;
  n?: number | null;
}
export interface Fact {
  id: string;
  a: Said;
  b: Said;
  /** Neither where they are the same, or where no figure is the better one. */
  better: Side | null;
  /** Both of them have a figure in one unit and on one side of zero, so bars can be drawn. */
  bars: boolean;
}
/** `less`: the smaller figure is the better one. None: neither is. `one`: whether both are counted in the same unit. */
export function fact(id: string, a: Said, b: Said, way?: "less" | "more", one = true): Fact {
  const both = typeof a.n === "number" && typeof b.n === "number";
  const better = !way || !one || !both || a.n === b.n ? null : a.n! < b.n! === (way === "less") ? "a" : "b";
  return { id, a, b, better, bars: one && both && (a.n !== 0 || b.n !== 0) && a.n! * b.n! >= 0 };
}
/** How long a bar is, in hundredths of its room. */
export const share = (f: Fact, side: Side) => (!f.bars ? 0 : (100 * Math.abs(f[side].n!)) / Math.max(Math.abs(f.a.n!), Math.abs(f.b.n!)));

// ------------------------------------------------------------------ what both have

/** The answers that both orders wait for. */
export function bothWaitFor(a: OrderDetail, b: OrderDetail): string[] {
  const its = new Set(b.todo.map((t) => t.key));
  return [...new Set(a.todo.map((t) => t.key))].filter((k) => its.has(k));
}
/** The materials that both orders ask for: what holds one of them stands first. */
export function bothAskFor(a: OrderDetail, b: OrderDetail): { a: Thing; b: Thing }[] {
  const its = new Map(thingsOf(b.lines).map((t) => [t.id, t]));
  return thingsOf(a.lines).flatMap((t) => (t.code && its.has(t.id) ? [{ a: t, b: its.get(t.id)! }] : [])).toSorted((x, y) => Number(y.a.holds) + Number(y.b.holds) - Number(x.a.holds) - Number(x.b.holds));
}
/** The orders that need both materials, the earliest start first. An order can ask for one of them in several lines. */
export function needBoth(a: MaterialDetail, b: MaterialDetail): { a: NeedLine[]; b: NeedLine[] }[] {
  const by = (needs: NeedLine[]) => {
    const orders = new Map<number, NeedLine[]>();
    for (const n of needs) orders.set(n.orderN, [...(orders.get(n.orderN) ?? []), n]);
    return orders;
  };
  const its = by(b.needs);
  return [...by(a.needs)].flatMap(([n, of]) => (its.has(n) ? [{ a: of, b: its.get(n)! }] : [])).toSorted((x, y) => x.a[0]!.start.localeCompare(y.a[0]!.start) || x.a[0]!.orderN - y.a[0]!.orderN);
}

export interface Frees {
  /** The orders that one answer lets start, and those that start only when both have answered. */
  a: number[];
  b: number[];
  both: number[];
  /** Those that wait for both, whatever else holds them. */
  wait: Waiting[];
}
/** What the answers of two suppliers free, alone and together: from what else holds each order that waits (R024). */
export function freedBy(ofA: SupplierDetail, b: Pick<Call, "key">, ofB: SupplierDetail): Frees {
  const only = (of: SupplierDetail, key?: string) => of.orders.filter((o) => (key ? o.also.length > 0 && o.also.every((x) => x.key === key) : !o.also.length)).map((o) => o.n);
  return { a: only(ofA), b: only(ofB), both: only(ofA, b.key), wait: ofA.orders.filter((o) => o.also.some((x) => x.key === b.key)) };
}

// ------------------------------------------------------------------ what is worth a look beside it

export type Because = "answer" | "sec" | "group" | "category" | "material" | "late" | "near";
export interface Hint {
  key: string;
  name: string;
  /** What tells it from another one of the same name. */
  under?: string;
  because: Because;
}
const MOST = 3;
/** Those with the best reason first, and inside a reason the order they came in. */
const best = (all: (Hint | null)[], turn: Because[]) => all.filter((h) => h !== null).toSorted((x, y) => turn.indexOf(x.because) - turn.indexOf(y.because)).slice(0, MOST);

export function likeOrder(a: OrderRow, rows: OrderRow[]): Hint[] {
  const keys = new Set(a.held.map((h) => h.key));
  const from = a.start ? Date.parse(a.start) : 0;
  const near = rows.filter((r) => r.ref !== a.ref).map((r) => ({ r, far: r.start ? Math.abs(Date.parse(r.start) - from) : Infinity })).sort((x, y) => (x.far === y.far ? 0 : x.far - y.far)).map(({ r }) => r);
  return best(near.map((r) => ({ key: r.ref, name: r.sec || r.ref, under: r.sec && r.ref, because: r.held.some((h) => keys.has(h.key)) ? "answer" : a.sec && r.sec === a.sec ? "sec" : r.group && r.group === a.group ? "group" : "near" })), ["answer", "sec", "group", "near"]);
}
type Listed = Pick<MaterialHead, "code" | "uom" | "shortFrom"> & { category: string };
export function likeMaterial(a: Listed, rows: Listed[]): Hint[] {
  const others = rows.filter((r) => r.code !== a.code || r.uom !== a.uom).toSorted((x, y) => Number(!!y.shortFrom) - Number(!!x.shortFrom));
  return best(others.map((r) => ({ key: keyOf(r), name: r.code, because: r.category === a.category ? "category" : "near" })), ["category", "near"]);
}
export function likeSupplier(a: Call, calls: Call[]): Hint[] {
  const its = new Set(a.materials.map(keyOf));
  return best(calls.filter((c) => c.key !== a.key).map((c) => ({ key: c.key, name: nameOf(c), because: c.materials.some((m) => its.has(keyOf(m))) ? "material" : c.dates ? "late" : "near" })), ["material", "late", "near"]);
}
