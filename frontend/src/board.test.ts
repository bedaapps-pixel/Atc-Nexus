/** What the two views of Overview count (T129): the rule of a set of answers (R024), the flow, and the weeks. */
import { describe, expect, it } from "vitest";
import type { Board } from "./api/board";
import { answersOf, chosen, flowOf, freedBy, gains, lacks, lanesOf, partIn, partOf, setOf } from "./board";
import { boardOf } from "./made/board";
import { Plant } from "./made/plant";

const plant = new Plant();
const made = boardOf(plant, 6, 0, 1);
const every = chosen(made, "");
const sum = (of: number[]) => of.reduce((a, b) => a + b, 0);

/** Five orders: one waits for A, one for A and B, one for A with a fault in the files, one is ready, and one asks for nothing. */
const small: Board = {
  revision: 1, cutoff: "2026-12-20", weeks: [{ first: null, last: "2026-12-14" }, { first: "2026-12-15", last: "2026-12-21" }, { first: "2026-12-22", last: "2026-12-31" }],
  states: ["data", "short", "late", "covered", "ready", "none"], groups: ["TX", ""], sets: [[], [0], [0, 1]], passed: 2, plans: [], pending: false,
  answers: [{ key: "supplier:A", kinds: ["confirm"], supplier: "A", material: null }, { key: "buy:M|KG", kinds: ["buy"], supplier: "", material: { code: "M", uom: "KG", name: "Wire", here: true } }],
  orders: { n: [1, 2, 3, 4, 5], week: [0, 1, 2, 2, -1], ready: [-1, -1, -1, 0, 0], state: [0, 1, 0, 4, 5], group: [0, 0, 1, 0, 0], waits: [1, 2, 1, 0, 0], fault: [0, 0, 1, 0, 0], unconfirmed: [1, 0, 0, 0, 0] },
};

describe("which orders a set of answers frees", () => {
  it("frees an order when all it waits for has come, and never one with a fault in the files (R024)", () => {
    const rows = chosen(small, "");
    expect(freedBy(small, rows, new Set())).toEqual([]);
    expect(freedBy(small, rows, new Set([0]))).toEqual([0]);
    expect(freedBy(small, rows, new Set([1]))).toEqual([]);
    expect(freedBy(small, rows, new Set([0, 1]))).toEqual([0, 1]);
    expect(Object.fromEntries(gains(small, rows, new Set()))).toEqual({ 0: 1 });
    expect(Object.fromEntries(gains(small, rows, new Set([0])))).toEqual({ 1: 1 });
  });
  it("says of one answer what MO Readiness says: the orders it holds, and those that nothing else holds", () => {
    const { rows } = plant.list(6, 1);
    for (const { who, holds, frees } of answersOf(made, every))
      expect([who.key, holds, frees]).toEqual([who.key, rows.filter((r) => r.held.some((h) => h.key === who.key)).length, rows.filter((r) => r.alone === who.key).length]);
  });
  it("counts what each other answer would add as if it were ticked too", () => {
    const found = answersOf(made, every);
    for (const ticked of [new Set<number>(), new Set([found[0]!.at]), new Set(found.slice(0, 5).map((a) => a.at))]) {
      const more = gains(made, every, ticked);
      const now = freedBy(made, every, ticked).length;
      for (const { at } of found) if (!ticked.has(at)) expect(more.get(at) ?? 0).toBe(freedBy(made, every, new Set([...ticked, at])).length - now);
    }
    // All of them free every order but those with a fault in the files.
    const all = freedBy(made, every, new Set(made.answers.keys()));
    expect(all).toEqual(every.filter((i) => setOf(made, i).length && !made.orders.fault[i]));
  });
});

describe("the parts of the orders", () => {
  it("are those of the list, with Data Issue in two", () => {
    const { rows } = plant.list(6, 1);
    expect(every.map((i) => partOf(made, i))).toEqual(rows.map(partIn));
    expect(every.filter((i) => lacks(made, i)).length).toBe(rows.filter((r) => ["data", "short", "late"].includes(r.status)).length);
  });
  it("a product group chooses its orders, and - those without one", () => {
    const { rows } = plant.list(6, 1);
    for (const group of made.groups) expect(chosen(made, group || "-").map((i) => made.orders.n[i])).toEqual(rows.filter((r) => r.group === group).map((r) => r.n));
    expect(chosen(made, "Nobody")).toEqual([]);
  });
});

describe("the flow", () => {
  it.each(["", "Power transformers", "-"])("has every order once in each column, and once on its way between two: %s", (group) => {
    const rows = chosen(made, group);
    const { columns, ribbons } = flowOf(made, rows, answersOf(made, rows));
    for (const nodes of columns) expect(nodes.flatMap((n) => n.rows).sort((a, b) => a - b)).toEqual(rows);
    for (const n of columns.flat()) {
      const [out, into] = (["from", "to"] as const).map((way) => ribbons.filter((r) => r[way] === n.id).flatMap((r) => r.rows).sort((a, b) => a - b));
      if (columns[2].includes(n)) expect(into).toEqual(n.rows);
      else expect(out).toEqual(n.rows);
      if (columns[1].includes(n)) expect(into).toEqual(n.rows);
    }
  });
  it("names the seven answers that free the most, and puts the others together", () => {
    const found = answersOf(made, every);
    const { columns } = flowOf(made, every, found);
    const named = columns[2].filter((n) => n.who);
    expect(named.map((n) => [n.who!.key, n.rows.length])).toEqual(found.slice(0, 7).map((a) => [a.who.key, a.frees]));
    const single = every.filter((i) => setOf(made, i).length === 1 && !made.orders.fault[i]).length;
    expect(sum(named.map((n) => n.rows.length)) + (columns[2].find((n) => n.id === "other")?.rows.length ?? 0)).toBe(single);
  });
  it("puts an order with a fault under the files, whatever else it waits for", () => {
    const { columns } = flowOf(small, chosen(small, ""), answersOf(small, chosen(small, "")));
    expect(columns[2].map((n) => [n.id, n.rows])).toEqual([["free", [3]], ["who:supplier:A", [0]], ["two", [1]], ["files", [2]], ["nothing", [4]]]);
    expect(columns[0].map((n) => [n.id, n.rows])).toEqual([["when:passed", [0, 1]], ["when:2026-12", [2, 3]], ["when:never", [4]]]);
  });
});

describe("the weeks", () => {
  const { due, able, starts, never, groups } = lanesOf(made, every);
  const { rows } = plant.list(6, 1);
  it("count the orders whose Start has come by the end of a week, and those of them that can start by then", () => {
    made.weeks.forEach(({ last }, i) => {
      const come = rows.filter((r) => r.start && r.start <= last && r.status !== "none");
      expect([last, due[i]]).toEqual([last, come.length]);
      // Before the day of the files nothing is known, so what is there on it counts for the weeks before.
      const day = last < made.cutoff ? made.cutoff : last;
      expect([last, able[i]]).toEqual([last, come.filter((r) => r.ready && r.ready <= day).length]);
    });
  });
  it("have every order with a Start once, and each product group its own", () => {
    expect([...starts.flat(), ...never].sort((a, b) => a - b)).toEqual(every);
    for (const { group, lack, weeks } of groups) {
      expect(weeks.flatMap((w) => w.rows).map((i) => made.orders.n[i])).toEqual(rows.filter((r) => r.start && r.group === group).map((r) => r.n));
      expect(lack).toBe(rows.filter((r) => r.start && r.group === group && ["data", "short", "late"].includes(r.status)).length);
    }
  });
  it("leave the orders without material lines out of due and able alike", () => {
    expect(rows.some((r) => r.start && r.status === "none")).toBe(true);
    expect(due.at(-1)).toBe(rows.filter((r) => r.start && r.status !== "none").length);
  });
});
