/**
 * The drawing of one order: who gives what, for which material, for which order. Nothing is judged here: what holds the
 * order and what each delivery gives is as the server says it, and is only joined and put into places.
 */
import type { Give, OrderDetail, OrderLine, OrderMap, State, Todo } from "./api/orders";
import { OF_MATERIAL } from "./addresses";
import { keyOf } from "./api/materials";
import { partIn, type Part } from "./board";
import { sumOf } from "./quantity";

/** Who gives it: one that has to answer, and what stands in for a supplier where none can. */
export type Whose = "supplier" | "buy" | "fix";
export interface Who {
  id: string;
  is: Whose;
  /** The key of the supplier, for the way to it. */
  key: string;
  supplier: string;
  part: Part;
  gives: Give[];
  /** Those of them that give it its colour: not for what is excluded, unless there is nothing else. */
  judged: Give[];
}
/** One code in one unit, whichever orders of the drawing ask for it. */
export interface Thing {
  id: string;
  part: Part;
  code: string;
  uom: string;
  name: string;
  holds: boolean;
  /** Its material is excluded: it raises no alert. */
  excluded: boolean;
  lines: OrderLine[];
  /** All its lines together. None: not known for one of them. */
  need: number | null;
  stock: number | null;
  overdue: number | null;
  dated: number | null;
  missing: number | null;
}
/** The materials that ask nothing of anybody, as one: they are opened on a press. */
export interface Rest {
  id: "rest";
  part: "ready";
  things: Thing[];
}
export interface Made {
  id: string;
  ref: string;
  sec: string;
  part: Part;
  /** How many orders lie between it and the one that is drawn: that one is 0. */
  depth: number;
  holds: boolean;
  noStart: boolean;
}
export interface Tie {
  from: string;
  to: string;
  part: Part;
  /** The order waits for what goes along it. */
  holds: boolean;
}
export interface Drawing {
  whos: Who[];
  things: Thing[];
  rest: Rest | null;
  orders: Made[];
  ties: Tie[];
  /** What holds the order most, from who answers to the order: these are lit the brightest. */
  worst: ReadonlySet<string>;
}

/** The colour of a material: its own state (p12). What holds the order for a reason of its files is told from what has no day. */
export function partOfLine(l: Pick<OrderLine, "check" | "excluded" | "holds" | "status">): Part {
  if (l.excluded) return "none";
  // Figures that differ can stand at a line that is in time, and at one that is short: nothing is to be bought until they agree (C43).
  if (l.holds && l.check && (l.status !== "short" || l.check.cause === "incoming_differs")) return "fix";
  return l.status === "data" ? "confirm" : l.status;
}
/** What is worse stands first and gives the colour, as at the state of an order. */
const WORST: Part[] = ["fix", "short", "confirm", "late", "covered", "ready", "none"];
const worse = (parts: Part[]): Part => WORST.find((p) => parts.includes(p)) ?? "none";
const partOfGive = (g: Give): Part => (!g.late ? "covered" : g.usable ? "late" : "confirm");

export const orderId = (ref: string) => `order:${ref}`;
export const whoId = (key: string) => `who:${key}`;
const thingId = (l: Pick<OrderLine, "code" | "uom" | "row">) => (l.code ? OF_MATERIAL + keyOf(l) : `row:${l.row}`);
/** The material that something is to be done about. Empty: it is about an order. A component without a code is found by its row. */
const thingOfTodo = (t: Todo, lines: OrderLine[]) => {
  if (t.material) return OF_MATERIAL + keyOf({ code: t.material, uom: t.uom });
  const line = t.check && lines.find((l) => l.check?.row === t.check!.row && l.check.cause === t.check!.cause);
  return line ? thingId(line) : "";
};
/** An order without a Start or without components: what it asks for is not known, so nothing of it may be counted as none. `itself`: the order, not only a part of it. */
export function unknownIn({ order: { ref }, noStart, todo }: Pick<OrderDetail, "order" | "noStart" | "todo">): "itself" | "part" | null {
  const refs = [...noStart, ...todo.filter((t) => t.check?.cause === "no_components").map((t) => t.check!.ref)];
  return refs.includes(ref) ? "itself" : refs.length ? "part" : null;
}
/** By a key, in the order they came in. */
function grouped<T, K>(all: T[], by: (one: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const one of all) {
    const there = out.get(by(one));
    if (there) there.push(one);
    else out.set(by(one), [one]);
  }
  return out;
}
export const [BUY, FIX, REST] = ["buy", "fix", "rest"] as const;

/** The lines of an order by what they ask for, each code in its unit once. */
export function thingsOf(lines: OrderLine[]): Thing[] {
  return [...grouped(lines, thingId)].map(([id, of]) => ({
    id, lines: of, part: worse(of.map(partOfLine)), code: of[0]!.code, uom: of[0]!.uom, name: of[0]!.name,
    holds: of.some((l) => l.holds), excluded: of.every((l) => l.excluded),
    need: sumOf(of.map((l) => l.need)), stock: sumOf(of.map((l) => l.stock)), overdue: sumOf(of.map((l) => l.overdue)), dated: sumOf(of.map((l) => l.dated)), missing: sumOf(of.map((l) => l.missing)),
  }));
}

/** So many materials stand there one by one, whatever they are: that is a drawing that is seen at once. */
export const FEW = 7;

/** `all`: also what is in stock stands there one by one, however many they are. */
export function drawingOf(d: OrderMap, all: boolean): Drawing {
  const { order: o, lines, gives, parts, ties: above, noStart, todo } = d;
  const root = orderId(o.ref);

  const every = thingsOf(lines);
  const still = every.filter((t) => !t.holds && t.lines.every((l) => l.status === "ready"));
  const toBuy = new Set(todo.filter((t) => t.kind === "buy").map((t) => thingOfTodo(t, lines)));
  const folded = !all && still.length > 1 && every.length > FEW ? still : [];
  const seen = every.filter((t) => !folded.includes(t));

  // Who gives, in the order of what is to be done: what holds it most stands first.
  const whos = new Map<string, Who>();
  const ties: Tie[] = [];
  const who = (id: string, is: Whose, part: Part, key = "", supplier = "") => {
    const there = whos.get(id) ?? { id, is, key, supplier, part, gives: [], judged: [] };
    whos.set(id, { ...there, part: worse([there.part, part]) });
    return whos.get(id)!;
  };
  const given = grouped(gives, (g) => g.row);
  for (const t of seen) {
    for (const [key, of] of grouped(t.lines.flatMap((l) => given.get(l.row) ?? []), (g) => g.key)) {
      const part = t.excluded ? "none" : worse(of.map(partOfGive));
      const giver = who(whoId(key), "supplier", part, key, of[0]!.supplier);
      giver.gives.push(...of);
      if (!t.excluded) giver.judged.push(...of);
      ties.push({ from: whoId(key), to: t.id, part, holds: !t.excluded && of.some((g) => g.waits) });
    }
    if (t.lines.some((l) => l.holds && l.check)) {
      who(FIX, "fix", "fix");
      ties.push({ from: FIX, to: t.id, part: "fix", holds: true });
    }
    if (toBuy.has(t.id)) {
      who(BUY, "buy", "short");
      ties.push({ from: BUY, to: t.id, part: "short", holds: true });
    }
  }

  // Which order asks: a part, and what it is made for. A file can tie orders in a ring, so none is walked twice.
  const up = new Map(above.map((t) => [t.ref, t.to]));
  const depthOf = (ref: string) => {
    const been = new Set<string>();
    let at: string | undefined = ref;
    while (at && at !== o.ref && !been.has(at)) {
      been.add(at);
      at = up.get(at);
    }
    return Math.max(1, been.size);
  };
  const stuck = new Set(lines.filter((l) => l.holds && l.via).map((l) => l.via));
  for (const t of todo) if (t.check?.ref && t.check.ref !== o.ref) stuck.add(t.check.ref);
  // What holds a part holds what it is made for.
  for (const ref of [...stuck]) for (let at = up.get(ref), n = 0; at && at !== o.ref && n < up.size; at = up.get(at), n++) stuck.add(at);
  const partOfOrder = (ref: string, status: State): Part => {
    if (status !== "data") return status;
    return noStart.includes(ref) || lines.some((l) => l.via === ref && l.check) || !lines.some((l) => l.via === ref && l.holds) ? "fix" : "confirm";
  };
  const orders: Made[] = [
    ...parts.map((p): Made => ({ id: orderId(p.ref), ref: p.ref, sec: p.sec, part: partOfOrder(p.ref, p.status), depth: depthOf(p.ref), holds: stuck.has(p.ref), noStart: noStart.includes(p.ref) })),
    { id: root, ref: o.ref, sec: o.sec, part: partIn(o), depth: 0, holds: todo.length > 0, noStart: noStart.includes(o.ref) },
  ];
  const there = new Set(orders.map((x) => x.ref));
  const asks = (of: Thing[], id: string) => {
    for (const [ref, its] of grouped(of.flatMap((t) => t.lines), (l) => (l.via && there.has(l.via) ? l.via : o.ref))) ties.push({ from: id, to: orderId(ref), part: worse(its.map(partOfLine)), holds: its.some((l) => l.holds) });
  };
  for (const t of seen) asks([t], t.id);
  if (folded.length) asks(folded, REST);
  for (const p of orders) {
    if (p.depth === 0) continue;
    const to = up.get(p.ref);
    ties.push({ from: p.id, to: to && there.has(to) && to !== p.ref ? orderId(to) : root, part: p.part, holds: p.holds });
  }

  // What holds it most first, then what else holds it, then what comes in time; whoever gives several has them together.
  const rank = new Map(todo.map((t, i) => [thingOfTodo(t, lines), i] as const).reverse()); // the first of a material counts
  const into = grouped(ties, (e) => e.to);
  const turns = new Map(seen.map((t) => {
    const from = into.get(t.id) ?? [];
    return [t, { at: t.holds ? (rank.get(t.id) ?? todo.length) : todo.length + 1 + WORST.indexOf(t.part), giver: (from.find((e) => e.holds) ?? from[0])?.from ?? "" }];
  }));
  const first = new Map([...grouped([...turns.values()], (t) => t.giver)].map(([giver, its]) => [giver, Math.min(...its.map((t) => t.at))]));
  const things = seen.toSorted((a, b) => {
    const [x, y] = [turns.get(a)!, turns.get(b)!];
    const apart = x.giver && x.giver === y.giver ? 0 : first.get(x.giver)! - first.get(y.giver)!;
    return Number(b.holds) - Number(a.holds) || apart || x.giver.localeCompare(y.giver) || x.at - y.at;
  });
  const place = new Map(things.map((t, i) => [t.id, i]));
  const out = grouped(ties, (e) => e.from);
  const middle = new Map([...whos.keys()].map((id) => {
    const its = out.get(id)!.map((e) => place.get(e.to)!);
    return [id, its.reduce((a, b) => a + b, 0) / its.length];
  }));
  return {
    whos: [...whos.values()].toSorted((a, b) => middle.get(a.id)! - middle.get(b.id)!),
    things, rest: folded.length ? { id: REST, part: "ready", things: folded } : null, orders, ties,
    worst: worstOf(todo[0], ties, root, lines),
  };
}

/** From whoever has to answer first, over the material, to the order. */
function worstOf(t: Todo | undefined, ties: Tie[], root: string, lines: OrderLine[]): ReadonlySet<string> {
  if (!t) return new Set();
  const lit = new Set<string>([root]);
  const thing = thingOfTodo(t, lines);
  const start = thing || (t.check?.ref ? orderId(t.check.ref) : root);
  for (const id of downFrom(start, ties.filter((e) => e.holds))) lit.add(id);
  const from = t.kind === "buy" ? BUY : t.check ? FIX : whoId(t.key);
  if (thing && ties.some((e) => e.from === from && e.to === thing)) lit.add(from);
  return lit;
}
/** A piece and all that hangs on it, towards the order. */
function downFrom(id: string, ties: Tie[]): Set<string> {
  const seen = new Set([id]);
  for (const at of seen) for (const e of ties) if (e.from === at) seen.add(e.to);
  return seen;
}
/** All that is joined to a piece, on both sides of it. */
export function pathOf(id: string, ties: Tie[]): ReadonlySet<string> {
  const seen = downFrom(id, ties);
  const back = new Set([id]);
  for (const at of back) for (const e of ties) if (e.to === at) back.add(e.from);
  return new Set([...seen, ...back]);
}

/** A piece on a phone, and under it what goes into it. */
export interface Branch {
  id: string;
  is: "who" | "thing" | "rest" | "part" | "root";
  part?: Part;
  holds: boolean;
  /** What is asked for twice stands twice, and says what to do at the first of them. */
  first: boolean;
  below: Branch[];
}
/** The drawing from the order down, what holds it first. */
export function treeOf(d: Drawing): Branch {
  const kinds: [Branch["is"], { id: string; part: Part }[]][] = [["part", d.orders.filter((o) => o.depth)], ["thing", d.things], ["rest", d.rest ? [d.rest] : []], ["who", d.whos], ["root", d.orders.filter((o) => !o.depth)]];
  const of = new Map(kinds.flatMap(([is, all]) => all.map((x) => ({ is, id: x.id, part: x.part }))).map((x, turn) => [x.id, { ...x, turn }]));
  const under = grouped(d.ties, (e) => e.to);
  const holding = new Set(d.ties.filter((e) => e.holds).map((e) => e.from));
  const said = new Set<string>();
  const branch = (id: string, been: string[]): Branch => {
    const first = !said.has(id);
    said.add(id);
    // A file can tie orders in a ring.
    const into = been.includes(id) ? [] : (under.get(id) ?? []).toSorted((a, b) => Number(b.holds) - Number(a.holds) || of.get(a.from)!.turn - of.get(b.from)!.turn);
    const { is, part } = of.get(id)!;
    return { id, is, part, first, holds: holding.has(id), below: into.map((e) => branch(e.from, [...been, id])) };
  };
  return branch(d.orders.find((o) => !o.depth)!.id, []);
}

/** What is to be done about a piece of the drawing. */
export function todoOf(id: string, d: Drawing, todo: Todo[]): Todo[] {
  const lines = d.things.flatMap((t) => t.lines);
  if (id === BUY) return todo.filter((t) => t.kind === "buy");
  if (id === FIX) return todo.filter((t) => t.check && thingOfTodo(t, lines));
  if (id.startsWith("who:")) return todo.filter((t) => whoId(t.key) === id);
  if (d.things.some((t) => t.id === id)) return todo.filter((t) => thingOfTodo(t, lines) === id);
  const made = d.orders.find((x) => x.id === id);
  if (!made || made.depth === 0) return todo;
  // Of a part: what is asked for it, and for what is made for it.
  const its = new Set(d.ties.filter((e) => e.to === id && !e.from.startsWith("order:")).map((e) => e.from));
  return todo.filter((t) => t.check?.ref === made.ref || its.has(thingOfTodo(t, lines)));
}

// ------------------------------------------------------------------ where each piece stands

export interface Box {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The height of each piece, what stands between two, the head over the columns, and the least room between them. */
const HIGH = { who: 58, thing: 74, rest: 44, part: 62, root: 158 };
const [GAP, HEAD, ACROSS] = [12, 30, 32];
const grown = (of: typeof HIGH, by: number) => Object.fromEntries(Object.entries(of).map(([k, h]) => [k, h * by])) as typeof HIGH;
/** What is lit shines over its edge. */
const EDGE = 8;
/** The least widths, from who gives to the order. */
const WIDE = { who: 152, thing: 196, part: 126, root: 184 };

/** What stands in a column: its name comes from here. */
export type Column = "who" | "thing" | "part" | "root";
export interface Placed {
  boxes: Map<string, Box>;
  columns: { is: Column; x: number; w: number }[];
  w: number;
  h: number;
}
/** A column for each kind that is there, and one for each step of parts. It is as wide as its room, and wider only where that is too narrow to be read. `wider`: by how much the letters are larger than at first. */
export function placed(d: Drawing, room: { w: number; h: number }, wider = 1): Placed {
  const size = grown(HIGH, wider);
  const deep = Math.max(0, ...d.orders.map((o) => o.depth));
  const kinds: Column[] = [...(d.whos.length ? (["who"] as const) : []), ...(d.things.length || d.rest ? (["thing"] as const) : []), ...Array.from({ length: deep }, () => "part" as const), "root"];
  const least = kinds.map((k) => WIDE[k] * wider);
  const pieces = least.reduce((a, b) => a + b, 0);
  const w = Math.max(room.w, pieces + ACROSS * (least.length - 1) + 2 * EDGE);
  // Half of what is left makes the pieces wider, half the way between them.
  const more = w - pieces - ACROSS * (least.length - 1) - 2 * EDGE;
  const widths = least.map((one) => Math.min(one * 1.5, one + (more * 0.5 * one) / pieces));
  const between = least.length > 1 ? (w - 2 * EDGE - widths.reduce((a, b) => a + b, 0)) / (least.length - 1) : 0;
  const columns = widths.map((wide, i) => ({ is: kinds[i]!, x: EDGE + widths.slice(0, i).reduce((a, b) => a + b, 0) + between * i, w: wide }));
  const of = (is: Column) => columns.findIndex((c) => c.is === is);

  const column = [...d.things.map((t) => ({ id: t.id, h: size.thing })), ...(d.rest ? [{ id: REST, h: size.rest }] : [])];
  const levels = Array.from({ length: deep }, (_, i) => d.orders.filter((o) => o.depth === deep - i));
  const tall = (of: number[]) => of.reduce((a, b) => a + b + GAP, -GAP);
  const need = Math.max(tall(column.map((c) => c.h)), tall(d.whos.map(() => size.who)), size.root, ...levels.map((l) => tall(l.map(() => size.part))));
  const h = Math.max(room.h, need + HEAD + EDGE);
  const boxes = new Map<string, Box>();

  const free = h - HEAD - EDGE - tall(column.map((c) => c.h));
  const step = Math.min(34, free / (column.length + 1));
  let y = HEAD + (free - step * (column.length - 1)) / 2;
  for (const c of column) {
    boxes.set(c.id, { id: c.id, x: columns[of("thing")]!.x, y, w: columns[of("thing")]!.w, h: c.h });
    y += c.h + GAP + step;
  }
  const mid = (id: string) => ((b) => (b ? b.y + b.h / 2 : null))(boxes.get(id));
  const middle = (ids: string[]) => {
    const all = ids.map(mid).filter((m) => m !== null);
    return all.length ? all.reduce((a, b) => a + b, 0) / all.length : HEAD + (h - HEAD) / 2;
  };
  /** As near as can be to where each wants to stand, and never one over another. */
  const settle = (of: { id: string; at: number }[], high: number, i: number) => {
    const sorted = of.toSorted((a, b) => a.at - b.at);
    const [top, end] = [HEAD, h - EDGE];
    const ys = sorted.map((o) => o.at - high / 2);
    for (let k = 0; k < ys.length; k++) ys[k] = Math.max(ys[k]!, k ? ys[k - 1]! + high + GAP : top);
    for (let k = ys.length - 1; k >= 0; k--) ys[k] = Math.min(ys[k]!, k === ys.length - 1 ? end - high : ys[k + 1]! - high - GAP);
    sorted.forEach((o, k) => boxes.set(o.id, { id: o.id, x: columns[i]!.x, y: ys[k]!, w: columns[i]!.w, h: high }));
  };
  const giving = (id: string) => d.ties.filter((e) => e.to === id).map((e) => e.from);
  settle(d.whos.map((o) => ({ id: o.id, at: middle(d.ties.filter((e) => e.from === o.id).map((e) => e.to)) })), size.who, 0);
  levels.forEach((level, i) => settle(level.map((o) => ({ id: o.id, at: middle(giving(o.id)) })), size.part, of("part") + i));
  const root = d.orders.find((o) => o.depth === 0)!;
  // Of a drawing that is longer than the window it stands where the first ones are, so that it is seen at once.
  const holding = d.ties.filter((e) => e.to === root.id && e.holds).map((e) => e.from);
  settle([{ id: root.id, at: Math.min(middle(holding.length ? holding : giving(root.id)), Math.max(room.h, 400) / 2 + HEAD) }], size.root, least.length - 1);
  return { boxes, columns, w, h };
}
const curve = (x0: number, y0: number, x1: number, y1: number) => `C${(x0 + x1) / 2} ${y0} ${(x0 + x1) / 2} ${y1} ${x1} ${y1}`;
/** Where such a curve is at some of its way. */
const onCurve = (x0: number, y0: number, x1: number, y1: number, t: number): [number, number] => {
  const [a, b] = [(1 - t) ** 3 + 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t ** 2 + t ** 3];
  return [(1 - t) ** 3 * x0 + 3 * (1 - t) * t * ((x0 + x1) / 2) + t ** 3 * x1, a * y0 + b * y1];
};
/** How far a line stays from a piece it goes past. */
const PAST = 7;
/** From the right edge of one to the left edge of the other, and past what stands between them. `at`: where on the edge it ends, from 0 to 1. */
export function wayOf(a: Box, b: Box, at = 0.5, others: Iterable<Box> = []): string {
  const [x0, y0, x1, y1] = [a.x + a.w, a.y + a.h / 2, b.x, b.y + b.h * at];
  const between = [...others].filter((o) => o.x > x0 && o.x + o.w < x1);
  const hit = between.filter((o) => STEPS.some((t) => ((p) => p[0] >= o.x - 2 && p[0] <= o.x + o.w + 2 && p[1] > o.y - 4 && p[1] < o.y + o.h + 4)(onCurve(x0, y0, x1, y1, t))));
  let way = `M${x0} ${y0}`;
  let [x, y] = [x0, y0];
  const past = PAST + at * 34; // those that go past the same piece lie beside each other
  for (const o of hit.sort((p, q) => p.x - q.x).filter((o, i, all) => all.findIndex((p) => p.x === o.x) === i)) {
    // The nearest free height in this column, over a piece or under it.
    const column = between.filter((p) => p.x === o.x);
    const wanted = y + ((y1 - y) * (o.x - x)) / (x1 - x);
    const free = column.flatMap((p) => [p.y - past, p.y + p.h + past]).filter((l) => !column.some((p) => l > p.y - 4 && l < p.y + p.h + 4));
    const lane = free.sort((p, q) => Math.abs(p - wanted) - Math.abs(q - wanted))[0] ?? wanted;
    way += `${curve(x, y, o.x, lane)}H${o.x + o.w}`;
    [x, y] = [o.x + o.w, lane];
  }
  return way + curve(x, y, x1, y1);
}
const STEPS = Array.from({ length: 25 }, (_, i) => i / 24);
