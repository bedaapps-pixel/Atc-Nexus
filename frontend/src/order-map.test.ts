/** The drawing of an order (T130), against the real answers of the server and the made-up plant: it says what they say, and nothing lies over anything. */
import { describe, expect, it } from "vitest";
import type { OrderLine, OrderMap } from "./api/orders";
import { answers } from "./made/answers";
import { Plant } from "./made/plant";
import { BUY, drawingOf, FEW, FIX, partOfLine, pathOf, placed, REST, thingsOf, todoOf, treeOf, unknownIn, wayOf, type Box, type Branch, type Drawing } from "./order-map";

const real = answers.order.map((o, i) => ({ ...o, ...answers.map[i]! }) as OrderMap);
const plant = new Plant();
const made = plant.list(24, 1).rows.map((r) => plant.map(r.n, 1)!);
const every = [...real, ...made];
const of = (ref: string) => every.find((d) => d.order.ref === ref)!;
const ids = (d: Drawing) => [...d.whos, ...d.things, ...(d.rest ? [d.rest] : []), ...d.orders].map((x) => x.id);
const sum = (all: (number | null)[]) => Math.round(all.reduce<number>((a, b) => a + (b ?? 0), 0) * 1000) / 1000;

describe("the drawing holds what the server says", () => {
  it("shows every line once, with its figures", () => {
    for (const d of every) for (const all of [false, true]) {
      const x = drawingOf(d, all);
      const lines = [...x.things, ...(x.rest?.things ?? [])].flatMap((t) => t.lines);
      expect(lines.map((l) => l.row).sort(), d.order.ref).toEqual(d.lines.map((l) => l.row).sort());
      for (const t of [...x.things, ...(x.rest?.things ?? [])]) for (const k of ["need", "stock", "overdue", "dated", "missing"] as const) expect(t[k], `${d.order.ref} ${t.id} ${k}`).toBe(t.lines.some((l) => l[k] === null) ? null : sum(t.lines.map((l) => l[k])));
    }
  });
  it("lights a material exactly when it holds the order, and hides none that does", () => {
    for (const d of every) {
      const x = drawingOf(d, false);
      const lit = new Set(x.things.filter((t) => t.holds).flatMap((t) => t.lines).filter((l) => l.holds).map((l) => l.row));
      expect(lit, d.order.ref).toEqual(new Set(d.lines.filter((l) => l.holds).map((l) => l.row)));
      expect(x.rest?.things.some((t) => t.holds) ?? false).toBe(false);
      for (const t of x.things.filter((t) => t.holds)) expect(x.ties.some((e) => e.to === t.id && e.holds), `${d.order.ref} ${t.id}: somebody has to answer for it`).toBe(true);
    }
  });
  it("draws a delivery from whoever gives it, and lights those that are waited for", () => {
    let [waited, came] = [0, 0];
    for (const d of every) {
      const x = drawingOf(d, true);
      for (const g of d.gives) {
        const w = x.whos.find((w) => w.id === `who:${g.key}`)!;
        expect(w.gives).toContain(g);
        const line = d.lines.find((l) => l.row === g.row)!;
        const tie = x.ties.find((e) => e.from === w.id && x.things.find((t) => t.id === e.to)?.lines.includes(line))!;
        expect(tie, `${d.order.ref} ${g.key}`).toBeTruthy();
        if (g.waits && !line.excluded) expect([tie.holds, tie.part], d.order.ref).toEqual([true, expect.stringMatching(/late|confirm/)]);
        // Also where nobody is asked for an earlier day: it is never said to come in time.
        if (g.late && !line.excluded) expect(tie.part, `${d.order.ref} ${g.key}`).toMatch(/late|confirm/);
        if (g.waits) waited++; else came++;
      }
    }
    expect([waited > 0, came > 0]).toEqual([true, true]);
  });
  it("says to buy what nothing covers, and to put right what the files say", () => {
    for (const d of every) {
      const x = drawingOf(d, false);
      const from = (id: string) => x.ties.filter((e) => e.from === id).map((e) => e.to).sort();
      expect(from(BUY), d.order.ref).toEqual([...new Set(d.todo.filter((t) => t.kind === "buy").map((t) => `material:${t.material}|${t.uom}`))].filter((id) => x.things.some((t) => t.id === id)).sort());
      expect(from(FIX), d.order.ref).toEqual(x.things.filter((t) => t.lines.some((l) => l.holds && l.check)).map((t) => t.id).sort());
    }
    expect(every.some((d) => drawingOf(d, false).whos.some((w) => w.id === BUY)) && every.some((d) => drawingOf(d, false).whos.some((w) => w.id === FIX))).toBe(true);
  });
  it("leads each part to what it is made for, and holds that too", () => {
    const deep = of("P/MO/00022"); // two parts below each other, held by one late delivery
    const x = drawingOf(deep, false);
    expect(x.orders.map((o) => [o.ref, o.depth, o.holds])).toEqual([["P/MO/00023", 1, true], ["P/MO/00024", 2, true], ["P/MO/00022", 0, true]]);
    expect(x.ties).toContainEqual(expect.objectContaining({ from: "order:P/MO/00024", to: "order:P/MO/00023", holds: true }));
    expect(x.ties).toContainEqual(expect.objectContaining({ from: "order:P/MO/00023", to: "order:P/MO/00022", holds: true }));
  });
  it("every line of the drawing joins two pieces that are there", () => {
    for (const d of every) for (const all of [false, true]) {
      const x = drawingOf(d, all);
      const there = new Set(ids(x));
      expect(there.size).toBe(ids(x).length);
      for (const e of x.ties) expect([there.has(e.from), there.has(e.to)], `${d.order.ref} ${e.from} ${e.to}`).toEqual([true, true]);
      for (const id of x.worst) expect(there.has(id), `${d.order.ref} ${id}`).toBe(true);
    }
  });
  it("lights the way of what is to be done first, from who answers to the order", () => {
    for (const d of every) {
      const x = drawingOf(d, false);
      const t = d.todo[0];
      if (!t) { expect(x.worst.size, d.order.ref).toBe(0); continue; }
      expect(x.worst.has(`order:${d.order.ref}`), d.order.ref).toBe(true);
      if (t.material && x.things.some((y) => y.id === `material:${t.material}|${t.uom}`)) expect(x.worst.has(`material:${t.material}|${t.uom}`), d.order.ref).toBe(true);
      if (t.supplier) expect(x.worst.has(`who:${t.key}`), d.order.ref).toBe(true);
    }
  });
  it("folds what is in stock only when there are many, and opens it", () => {
    const many = every.filter((d) => thingsOf(d.lines).length > FEW);
    expect(many.length).toBeGreaterThan(0);
    for (const d of every) {
      const x = drawingOf(d, false);
      if (x.rest) expect(x.rest.things.length, d.order.ref).toBeGreaterThan(1);
      if (thingsOf(d.lines).length <= FEW) expect(x.rest, d.order.ref).toBeNull();
      expect(drawingOf(d, true).rest).toBeNull();
    }
  });
});

describe("what the files leave open", () => {
  const differ = every.find((d) => d.lines.some((l) => l.holds && l.missing && l.check?.cause === "incoming_differs") && !d.todo.some((t) => t.kind === "buy"))!;
  it("says nothing of buying where the files disagree (C43)", () => {
    expect(drawingOf(differ, true).whos.map((w) => w.id)).not.toContain(BUY);
    expect(drawingOf(differ, true).whos.map((w) => w.id)).toContain(FIX);
  });
  it("puts no excluded material that is missing among those in stock", () => {
    const d = every.find((d) => (drawingOf(d, false).rest?.things.length ?? 0) > 2)!;
    const row = d.lines.indexOf(drawingOf(d, false).rest!.things[0]!.lines[0]!);
    const lines = d.lines.map((l, i) => (i === row ? { ...l, excluded: true, status: "short" as const, stock: 0, missing: l.need } : l));
    const x = drawingOf({ ...d, lines }, false);
    expect(x.rest!.things.flatMap((t) => t.lines)).not.toContain(lines[row]);
    expect(x.things.find((t) => t.lines.includes(lines[row]!))!.part).toBe("none");
  });
  it("a supplier is said to be late only for what gives it its colour", () => {
    const d = every.find((d) => d.gives.some((g) => !g.usable && d.gives.some((h) => h.key === g.key && h.row !== g.row && h.usable)))!;
    const bad = d.gives.find((g) => !g.usable && d.gives.some((h) => h.key === g.key && h.row !== g.row && h.usable))!;
    const lines = d.lines.map((l) => (l.row === bad.row ? { ...l, excluded: true, holds: false } : l));
    const w = drawingOf({ ...d, lines }, true).whos.find((w) => w.id === `who:${bad.key}`)!;
    expect(w.gives).toContain(bad);
    expect(w.judged).not.toContain(bad);
    expect(w.judged.length).toBeGreaterThan(0);
  });
  it("says of a component without a code what to do about it, and nothing else", () => {
    const d = every.find((d) => d.lines.some((l) => !l.code && l.holds))!;
    const line = d.lines.find((l) => !l.code && l.holds)!;
    const x = drawingOf(d, true);
    const its = todoOf(`row:${line.row}`, x, d.todo);
    expect(its.length).toBeGreaterThan(0);
    for (const t of its) expect([t.check?.cause, t.check?.row]).toEqual([line.check!.cause, line.check!.row]);
    expect(todoOf(FIX, x, d.todo)).toEqual(expect.arrayContaining(its));
  });
  it("tells an order of which nothing is known from one that asks for nothing", () => {
    for (const d of every) expect(unknownIn(d) === "itself", d.order.ref).toBe(d.noStart.includes(d.order.ref) || d.todo.some((t) => t.check?.cause === "no_components" && t.check.ref === d.order.ref));
    expect(every.some((d) => unknownIn(d) === "itself") && every.some((d) => unknownIn(d) === "part")).toBe(true);
  });
});

describe("the colour of a material", () => {
  const line = (status: OrderLine["status"], of: Partial<OrderLine> = {}) => partOfLine({ check: null, excluded: false, holds: false, status, ...of });
  const check = {} as OrderLine["check"];
  it("is its own state, as the server says it", () => {
    expect([line("ready"), line("covered"), line("late", { holds: true }), line("data", { holds: true }), line("short", { holds: true }), line("data", { holds: true, check }), line("covered", { holds: true, check }), line("short", { holds: true, check }), line("short", { holds: true, check: { cause: "incoming_differs" } as OrderLine["check"] }), line("short", { excluded: true })])
      .toEqual(["ready", "covered", "late", "confirm", "short", "fix", "fix", "short", "fix", "none"]);
  });
});

describe("what is joined, and what is to be done about it", () => {
  it("follows a piece to both sides and stops there", () => {
    const x = drawingOf(of("P/MO/00022"), false);
    const who = x.whos[0]!;
    const way = pathOf(who.id, x.ties);
    expect(way.has("order:P/MO/00022")).toBe(true);
    for (const w of x.whos.slice(1)) expect(way.has(w.id)).toBe(false);
  });
  it("shares all that is to be done among whoever has to do it", () => {
    for (const d of every) {
      const x = drawingOf(d, true);
      const said = new Set(x.whos.flatMap((w) => todoOf(w.id, x, d.todo)));
      if (d.lines.length) expect(d.todo.filter((t) => !said.has(t) && t.material), d.order.ref).toEqual([]);
      expect(todoOf(`order:${d.order.ref}`, x, d.todo)).toEqual(d.todo);
    }
  });
});

const over = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** The points of a line, as a browser draws it. */
const points = (way: string): [number, number][] => {
  const out: [number, number][] = [];
  let at: [number, number] = [0, 0];
  for (const [, how, rest] of way.matchAll(/([MCH])([^MCH]*)/g)) {
    const n = rest!.trim().split(/\s+/).map(Number);
    if (how === "M") at = [n[0]!, n[1]!];
    else if (how === "H") { for (let i = 0; i <= 10; i++) out.push([at[0] + ((n[0]! - at[0]) * i) / 10, at[1]]); at = [n[0]!, at[1]]; } else {
      const p = [at, [n[0]!, n[1]!], [n[2]!, n[3]!], [n[4]!, n[5]!]] as const;
      for (let i = 0; i <= 20; i++) { const t = i / 20; const w = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3]; out.push([0, 1].map((k) => p.reduce((s, q, j) => s + w[j]! * q[k as 0 | 1], 0)) as [number, number]); }
      at = [n[4]!, n[5]!];
    }
  }
  return out;
};
describe("where the pieces stand", () => {
  it.each([[600, 300], [1040, 700], [1800, 900]])("nothing lies over anything in a room of %i by %i, and all of it is inside", (w, h) => {
    for (const d of every) for (const all of [false, true]) {
      const x = drawingOf(d, all);
      const p = placed(x, { w, h });
      const boxes = [...p.boxes.values()];
      expect(boxes.map((b) => b.id).sort()).toEqual(ids(x).sort());
      expect(p.w).toBeGreaterThanOrEqual(w);
      boxes.forEach((b, i) => {
        expect([b.x >= 0, b.y >= 0, b.x + b.w <= p.w + 0.01, b.y + b.h <= p.h + 0.01], `${d.order.ref} ${b.id}`).toEqual([true, true, true, true]);
        for (const c of boxes.slice(i + 1)) expect(over(b, c), `${d.order.ref}: ${b.id} and ${c.id}`).toBe(false);
      });
    }
  });
  it("no line goes behind a piece that it does not join", () => {
    let past = 0;
    for (const d of every) {
      const x = drawingOf(d, false);
      const p = placed(x, { w: 1040, h: 700 });
      for (const e of x.ties) {
        const [a, b] = [p.boxes.get(e.from)!, p.boxes.get(e.to)!];
        const others = [...p.boxes.values()].filter((o) => o !== a && o !== b);
        const way = points(wayOf(a, b, 0.5, p.boxes.values()));
        if (others.some((o) => o.x > a.x + a.w && o.x < b.x)) past++;
        for (const o of others) expect(way.some(([px, py]) => px > o.x && px < o.x + o.w && py > o.y && py < o.y + o.h), `${d.order.ref}: ${e.from} to ${e.to} behind ${o.id}`).toBe(false);
      }
    }
    expect(past).toBeGreaterThan(5);
  });
});

describe("the same on a phone", () => {
  const all = (b: Branch): Branch[] => [b, ...b.below.flatMap(all)];
  it("has every piece, what holds it first, and says once what to do", () => {
    for (const d of every) {
      const x = drawingOf(d, false);
      const tree = treeOf(x);
      expect([tree.id, tree.is]).toEqual([`order:${d.order.ref}`, "root"]);
      expect(new Set(all(tree).map((b) => b.id)), d.order.ref).toEqual(new Set(ids(x)));
      expect(all(tree).filter((b) => b.first).length).toBe(ids(x).length);
      const holds = tree.below.map((b) => x.ties.find((e) => e.from === b.id && e.to === tree.id)!.holds);
      expect(holds).toEqual(holds.toSorted((a, b) => Number(b) - Number(a)));
    }
  });
  it("ends where a file ties orders in a ring", () => {
    const d = of("P/MO/00022");
    const ring = { ...d, ties: [{ ref: "P/MO/00024", to: "P/MO/00023" }, { ref: "P/MO/00023", to: "P/MO/00024" }] };
    const x = drawingOf(ring, false);
    expect(placed(x, { w: 900, h: 600 }).boxes.size).toBe(ids(x).length);
    expect(() => treeOf(x)).not.toThrow();
    expect(REST).toBe("rest");
  });
});
