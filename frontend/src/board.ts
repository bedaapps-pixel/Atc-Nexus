/**
 * What the two views of Overview count (T129). Nothing is judged here: each order is as the server says it is, and is
 * only counted by where it stands. An order is its place in the columns of `Board`, and a list of orders their places.
 */
import type { Thing } from "./addresses";
import type { Board, Weeks, Who } from "./api/board";
import { keyOf } from "./api/materials";
import type { OrderRow, State } from "./api/orders";
import type { Overview } from "./api/overview";
import { among } from "./several";
import { NONE } from "./words";
import { HELD } from "./words/orders";

/** The states of page 12, with Data Issue in two: what waits for a date, and what the files have to say first. */
export type Part = Exclude<State, "data"> | "confirm" | "fix";
/** From the best to the worst, as the bars stand on each other. */
export const PARTS: Part[] = ["ready", "covered", "late", "confirm", "short", "fix", "none"];
/** All of its material is there, or comes in time. */
const FINE: ReadonlySet<Part> = new Set(["ready", "covered", "none"]);

export function partOf({ states, orders }: Board, i: number): Part {
  const state = states[orders.state[i]!]!;
  return state === "data" ? (orders.unconfirmed[i] ? "confirm" : "fix") : state;
}
/** How many of these orders stand where. */
export const partsOf = (b: Board, rows: number[]) => PARTS.map((part) => ({ part, n: count(rows, (i) => partOf(b, i) === part) }));
/** The same of an order as MO Readiness lists it. */
export const partIn = (r: Pick<OrderRow, "status" | "unconfirmed">): Part => (r.status === "data" ? (r.unconfirmed ? "confirm" : "fix") : r.status);
export const lacks = (b: Board, i: number) => !FINE.has(partOf(b, i));
export const setOf = ({ sets, orders }: Board, i: number) => sets[orders.waits[i]!]!;
/** A product group as the server names it: the orders without one have a sign of their own in the address. */
export const groupOf = (group: string) => (group === NONE ? "" : group);
/** Ready Now in each plan that is kept, of these product groups or of all. */
export function readyOver(b: Board | null, group: string) {
  const inGroup = among(group);
  return (b?.plans ?? []).map((p) => ({ day: p.cutoff, n: Object.entries(p.ready).reduce((sum, [g, n]) => (inGroup(g || NONE) ? sum + n : sum), 0) }));
}
/** Each product group with its orders by where they stand. */
export function groupsOf(rows: Overview["readiness"]) {
  return [...new Set(rows.map((x) => x.group))].map((name) => {
    const mine = rows.filter((x) => x.group === name);
    const of = (state?: State) => mine.reduce((sum, x) => sum + (!state || x.state === state ? x.orders : 0), 0);
    const waits = mine.reduce((sum, x) => sum + x.unconfirmed, 0);
    const parts: Record<Part, number> = { ready: of("ready"), covered: of("covered"), late: of("late"), confirm: waits, short: of("short"), fix: of("data") - waits, none: of("none") };
    return { name, all: of(), parts };
  });
}
/** The orders of these product groups, or all of them. */
export function chosen(b: Board, group: string): number[] {
  const inGroup = among(group);
  const of = b.groups.map((g) => inGroup(g || NONE));
  return b.orders.n.flatMap((_, i) => (of[b.orders.group[i]!] ? [i] : []));
}
/** Whose answers an order waits for, where these alone free it (R024). None where nobody can: nothing holds it, or the files have to be put right first. */
const freeing = (b: Board, i: number): number[] => (b.orders.fault[i] ? [] : setOf(b, i));
export const count = (rows: number[], is: (i: number) => boolean) => rows.reduce((sum, i) => sum + Number(is(i)), 0);

// ------------------------------------------------------------------ the answers

export interface Answer {
  /** Its place in `answers`. */
  at: number;
  who: Who;
  /** The orders that wait for it, and those of them that nothing else holds (R024). */
  holds: number;
  frees: number;
}
/** What frees the most orders first, then what holds the most. */
export function answersOf(b: Board, rows: number[]): Answer[] {
  const [holds, frees] = [b.answers.map(() => 0), b.answers.map(() => 0)];
  for (const i of rows) {
    const set = setOf(b, i);
    for (const a of set) holds[a]!++;
    if (freeing(b, i).length === 1) frees[set[0]!]!++;
  }
  return b.answers
    .map((who, at) => ({ at, who, holds: holds[at]!, frees: frees[at]! }))
    .filter((a) => a.holds)
    .sort((x, y) => y.frees - x.frees || y.holds - x.holds || nameOf(x.who).localeCompare(nameOf(y.who)) || x.at - y.at);
}
/** What its name leads to. */
export const thingOf = ({ key, material }: Who): Thing => (material ? { kind: "material", key: keyOf(material) } : { kind: "supplier", key });
/** Where the file names no supplier, each purchase order or transfer is a call of its own: its number tells them apart. */
export const nameOf = ({ key, supplier, material }: Pick<Who, "key" | "supplier"> & Partial<Who>) => (material ? material.code : key.startsWith("supplier:") ? supplier : `${supplier || HELD.unnamed}, ${key.slice(key.indexOf(":") + 1)}`);

/**
 * R024 for a set of answers: the orders that nothing holds any more when all of these have come. A fault in the files
 * is freed by none. When such an order can start follows from the date that is given.
 */
export const freedBy = (b: Board, rows: number[], ticked: ReadonlySet<number>): number[] =>
  rows.filter((i) => {
    const all = freeing(b, i);
    return all.length > 0 && all.every((a) => ticked.has(a));
  });
/** For each answer that is not ticked: how many orders more it would free beside those that are. */
export function gains(b: Board, rows: number[], ticked: ReadonlySet<number>): Map<number, number> {
  const out = new Map<number, number>();
  for (const i of rows) {
    const missing = freeing(b, i).filter((a) => !ticked.has(a));
    if (missing.length === 1) out.set(missing[0]!, (out.get(missing[0]!) ?? 0) + 1);
  }
  return out;
}

// ------------------------------------------------------------------ the flow: when they start, where they stand, whom they wait for

/** What a node is: a Start (`passed`, a month, `never`), a state, one answer by its key, or what several answers have in common. It stands in the address of the page. */
export type NodeId = `when:${string}` | `state:${Part}` | `who:${string}` | "other" | "two" | "more" | "files" | "free" | "coming" | "nothing";
export interface FlowNode {
  id: NodeId;
  part?: Part;
  /** One answer, with a name of its own. */
  who?: Who;
  rows: number[];
}
export interface Ribbon {
  from: NodeId;
  to: NodeId;
  part: Part;
  rows: number[];
}
export interface Flow {
  /** Empty nodes are left out. Every order stands once in each column. */
  columns: [when: FlowNode[], state: FlowNode[], who: FlowNode[]];
  ribbons: Ribbon[];
}
/** So many answers have a node of their own; the others stand together. */
export const NAMED = 7;

/** The month of its Start as `2026-12`, `passed` when that was by the day of the files, `never` without one. */
function whenOf(b: Board, i: number): string {
  const week = b.orders.week[i]!;
  return week < 0 ? "never" : i < b.passed ? "passed" : b.weeks[week]!.last.slice(0, 7);
}
export function flowOf(b: Board, rows: number[], found: Answer[]): Flow {
  const named = new Map(found.filter((a) => a.frees).slice(0, NAMED).map((a) => [a.at, a.who]));
  const who = (i: number, part: Part): NodeId => {
    if (part === "ready") return "free";
    if (part === "covered") return "coming";
    if (part === "none") return "nothing";
    if (b.orders.fault[i]) return "files";
    const set = setOf(b, i);
    return set.length === 1 ? (named.has(set[0]!) ? `who:${named.get(set[0]!)!.key}` : "other") : set.length === 2 ? "two" : "more";
  };
  const months = [...new Set(b.weeks.map((w) => w.last.slice(0, 7)))];
  const turn: [NodeId[], NodeId[], NodeId[]] = [
    ["when:passed", ...months.map((m): NodeId => `when:${m}`), "when:never"],
    PARTS.map((p): NodeId => `state:${p}`),
    ["free", "coming", ...[...named.values()].map((a): NodeId => `who:${a.key}`), "other", "two", "more", "files", "nothing"],
  ];
  const nodes = new Map<NodeId, FlowNode>(turn.flat().map((id) => [id, { id, rows: [] }]));
  for (const p of PARTS) nodes.get(`state:${p}`)!.part = p;
  for (const [id, part] of [["free", "ready"], ["coming", "covered"], ["files", "fix"], ["nothing", "none"]] as const) nodes.get(id)!.part = part;
  for (const a of named.values()) nodes.get(`who:${a.key}`)!.who = a;
  const ribbons = new Map<string, Ribbon>();
  const flows = (from: NodeId, to: NodeId, part: Part, i: number) => {
    const key = `${from}>${to}`;
    const there = ribbons.get(key) ?? { from, to, part, rows: [] };
    there.rows.push(i);
    ribbons.set(key, there);
  };
  for (const i of rows) {
    const part = partOf(b, i);
    const [from, state, to]: [NodeId, NodeId, NodeId] = [`when:${whenOf(b, i)}`, `state:${part}`, who(i, part)];
    for (const id of [from, state, to]) nodes.get(id)!.rows.push(i);
    flows(from, state, part, i);
    flows(state, to, part, i);
  }
  return { columns: turn.map((ids) => ids.map((id) => nodes.get(id)!).filter((n) => n.rows.length)) as Flow["columns"], ribbons: [...ribbons.values()] };
}

// ------------------------------------------------------------------ the weeks

export interface Lanes {
  /** By the end of each week: the orders whose Start has come by then, and those of them whose material is there. Without the orders that ask for no material. */
  due: number[];
  able: number[];
  /** The orders that start in each week. */
  starts: number[][];
  never: number[];
  /** Each product group: its orders in each week, and how many of them lack something. */
  groups: { group: string; lack: number; weeks: { rows: number[]; lack: number }[] }[];
}
export function lanesOf(b: Board, rows: number[]): Lanes {
  const starts = b.weeks.map((): number[] => []);
  const never: number[] = [];
  const [due, able] = [b.weeks.map(() => 0), b.weeks.map(() => 0)];
  for (const i of rows) {
    const [week, ready] = [b.orders.week[i]!, b.orders.ready[i]!];
    (starts[week] ?? never).push(i);
    if (week < 0 || partOf(b, i) === "none") continue;
    due[week]!++;
    if (ready >= 0) able[Math.max(week, ready)]!++;
  }
  const summed = (each: number[]) => {
    let sum = 0;
    return each.map((n) => (sum += n));
  };
  const groups = b.groups.flatMap((group, g) => {
    const weeks = starts.map((of) => {
      const mine = of.filter((i) => b.orders.group[i] === g);
      return { rows: mine, lack: count(mine, (i) => lacks(b, i)) };
    });
    return weeks.some((w) => w.rows.length) ? [{ group, lack: weeks.reduce((sum, w) => sum + w.lack, 0), weeks }] : [];
  });
  return { due: summed(due), able: summed(able), starts, never, groups };
}

/** What the drawing of the weeks shows: all months by week, or one of them by day. */
export interface Shown {
  board: Board;
  lanes: Lanes;
  come: Weeks | null;
  /** So many periods of the server stand before the first of them. */
  from: number;
  /** The orders that were due before the first of them, and that nothing says will have their material by the last one. Then those without material lines. */
  before: number;
  left: number;
}
export function shownOf(all: Board, rows: number[], whole: Lanes, come: Weeks | null): Shown {
  const beside = ({ weeks, orders }: Board, rows: number[]) => ({
    before: weeks[0]!.first ? 0 : count(rows, (i) => orders.week[i] === 0 && orders.ready[i]! < 0 && partOf(all, i) !== "none"),
    left: count(rows, (i) => orders.week[i]! >= 0 && partOf(all, i) === "none"),
  });
  if (!come?.orders) return { board: all, lanes: whole, come, from: 0, ...beside(all, rows) };
  const board = { ...all, weeks: come.weeks, orders: { ...all.orders, ...come.orders } };
  const inside = rows.filter((i) => board.orders.week[i]! < board.weeks.length);
  const lanes = lanesOf(board, inside);
  // The two lines go on from what was before the month; that itself has no place among its days. And a product group
  // without an order in it keeps its row, so that no step moves the drawing.
  const days = lanes.starts.slice(1);
  const groups = whole.groups.map(({ group }) => {
    const weeks = lanes.groups.find((g) => g.group === group)?.weeks.slice(1) ?? days.map(() => ({ rows: [], lack: 0 }));
    return { group, weeks, lack: weeks.reduce((sum, w) => sum + w.lack, 0) };
  });
  return {
    ...beside(board, inside),
    from: 1,
    board: { ...board, weeks: board.weeks.slice(1) },
    lanes: { due: lanes.due.slice(1), able: lanes.able.slice(1), starts: days, never: lanes.never, groups },
    come: { ...come, weeks: come.weeks.slice(1), deliveries: come.deliveries.slice(1), below: come.below.slice(1), fresh: come.fresh.slice(1) },
  };
}
