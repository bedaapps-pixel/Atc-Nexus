/** Two held against each other (T130), against the real answers of the server: nothing is said that they do not hold. */
import { describe, expect, it } from "vitest";
import type { OrderDetail } from "./api/orders";
import type { SupplierDetail } from "./api/buying";
import { answers } from "./made/answers";
import { materialAnswers } from "./made/materials";
import { Plant } from "./made/plant";
import { bothAskFor, bothWaitFor, fact, freedBy, likeMaterial, likeOrder, likeSupplier, needBoth, share } from "./side-by-side";

const details = answers.order as OrderDetail[];
const plant = new Plant();
const calls = plant.buying(6).calls;
const suppliers = new Map(calls.map((c) => [c.key, plant.supplier(c.key, 6)!]));

describe("a fact of the two", () => {
  const said = (n: number | null) => ({ text: String(n), n });
  it("marks the better figure, and neither where they are the same, not known, or in two units", () => {
    expect(fact("x", said(2), said(5), "less").better).toBe("a");
    expect(fact("x", said(2), said(5), "more").better).toBe("b");
    expect(fact("x", said(-4), said(-9), "more").better).toBe("a");
    for (const f of [fact("x", said(2), said(2), "less"), fact("x", said(null), said(2), "less"), fact("x", said(2), said(5)), fact("x", said(2), said(5), "less", false)]) expect(f.better).toBeNull();
  });
  it("draws bars only of what can be held against each other", () => {
    const f = fact("x", said(2), said(8), "less");
    expect([share(f, "a"), share(f, "b")]).toEqual([25, 100]);
    expect([share(fact("x", said(0), said(0)), "a"), share(fact("x", said(-1), said(4)), "b"), share(fact("x", said(2), said(5), "less", false), "a"), share(fact("x", { text: "words" }, said(3)), "b")]).toEqual([0, 0, 0, 0]);
    expect(share(fact("x", said(-2), said(-8)), "b")).toBe(100);
  });
});

describe("what both have", () => {
  it("is the same from both sides", () => {
    let [answersOf, asks] = [0, 0];
    for (const a of details) for (const b of details) {
      if (a === b) continue;
      const wait = bothWaitFor(a, b);
      expect(new Set(wait)).toEqual(new Set(bothWaitFor(b, a)));
      for (const key of wait) expect([a, b].every((d) => d.todo.some((t) => t.key === key))).toBe(true);
      const ask = bothAskFor(a, b);
      expect(ask.length).toBe(bothAskFor(b, a).length);
      for (const { a: t, b: u } of ask) expect([t.code, t.uom]).toEqual([u.code, u.uom]);
      answersOf += wait.length;
      asks += ask.length;
    }
    expect([answersOf > 0, asks > 0]).toEqual([true, true]);
  });
  it("names the orders that need both materials, each once and in the order of their start", () => {
    const all = materialAnswers.detail;
    for (const a of all) for (const b of all) {
      const both = needBoth(a, b).map((o) => o.a[0]!);
      const wanted = new Set(a.needs.map((n) => n.orderN).filter((n) => b.needs.some((m) => m.orderN === n)));
      expect(new Set(both.map((o) => o.orderN))).toEqual(wanted);
      expect(both.length).toBe(wanted.size);
      expect(both.map((o) => o.start)).toEqual(both.map((o) => o.start).toSorted());
    }
  });
});

describe("what the answers of two suppliers free", () => {
  it("counts each alone as the server does, and together those that wait for these two and nobody else", () => {
    let together = 0;
    for (const a of calls) for (const b of calls) {
      if (a === b) continue;
      const [of, beside] = [suppliers.get(a.key)!, suppliers.get(b.key)!] as [SupplierDetail, SupplierDetail];
      const free = freedBy(of, b, beside);
      expect([free.a.length, free.b.length], `${a.key} ${b.key}`).toEqual([a.frees, b.frees]);
      const turned = freedBy(beside, a, of);
      expect(new Set(free.both)).toEqual(new Set(turned.both));
      expect(new Set(free.wait.map((o) => o.n))).toEqual(new Set(turned.wait.map((o) => o.n)));
      expect(new Set([...free.a, ...free.b, ...free.both]).size).toBe(free.a.length + free.b.length + free.both.length);
      together += free.both.length;
    }
    expect(together).toBeGreaterThan(0);
  });
});

describe("what is worth a look beside it", () => {
  it("never the same one, three at most, with the best reason first", () => {
    const rows = plant.list(6, 1).rows;
    const order = rows.find((r) => r.held.length)!;
    const near = likeOrder(order, rows);
    expect(near.length).toBe(3);
    expect(near.map((h) => h.key)).not.toContain(order.ref);
    if (near[0]!.because === "answer") expect(rows.find((r) => r.ref === near[0]!.key)!.held.some((h) => order.held.some((x) => x.key === h.key))).toBe(true);
    const list = materialAnswers.list.rows;
    for (const m of list) expect(likeMaterial(m, list).map((h) => h.key)).not.toContain(`${m.code}|${m.uom}`);
    for (const c of calls) {
      const like = likeSupplier(c, calls);
      expect(like.map((h) => h.key)).not.toContain(c.key);
      expect(like.map((h) => ["material", "late", "near"].indexOf(h.because))).toEqual(like.map((h) => ["material", "late", "near"].indexOf(h.because)).toSorted());
    }
    expect(likeOrder(order, [order])).toEqual([]);
  });
});
