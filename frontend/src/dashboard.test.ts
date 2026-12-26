import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { add, BESIDE_MOST, CARDS_MOST, cardsOf, change, HIGH, heighten, highOf, KINDS, LOW, move, NARROWEST, ROWS_MOST, SLICERS, step, takeOff, WIDE, widen, wider, type Kind, type Row } from "./dashboard";

const made = (...kinds: Kind[]) => kinds.reduce<Row[]>((rows, kind, i) => add(rows, { id: `c${i}`, of: "ready", kind, title: "" }), []);
const looks = (rows: Row[]) => rows.map((r) => r.cards.map((c) => `${c.id}:${c.span}`).join(" "));
const sound = (rows: Row[]) => {
  for (const r of rows) {
    expect(r.cards.reduce((n, c) => n + c.span, 0)).toBe(WIDE);
    expect(r.cards.length).toBeLessThanOrEqual(BESIDE_MOST);
    for (const c of r.cards) expect(c.span).toBeGreaterThanOrEqual(NARROWEST);
    if (r.cards.some((c) => c.kind === "list" || c.kind === "flow")) expect(r.cards).toHaveLength(1);
  }
  expect(new Set(cardsOf(rows).map((c) => c.id)).size).toBe(cardsOf(rows).length);
};

describe("a dashboard", () => {
  it("has an end, which is that of the server: nothing makes a row too many", () => {
    const full = made(...Array.from({ length: ROWS_MOST }, () => "list" as const));
    expect(full).toHaveLength(ROWS_MOST);
    expect(add(full, { id: "more", of: "ready", kind: "list", title: "" })).toBe(full);
    const two = made("figure", "figure", ...Array.from({ length: ROWS_MOST - 1 }, () => "list" as const));
    expect(two).toHaveLength(ROWS_MOST);
    expect(move(two, "c1", { row: 3, at: null, after: true })).toBe(two); // out of its row into one of its own
    expect(move(two, "c5", { row: 1, at: null, after: false })).toHaveLength(ROWS_MOST);
  });
  it("has the measures of the server", () => {
    const text = readFileSync("../backend/team/dashboards.py", "utf8");
    const said = (name: string) => new RegExp(`^${name} = ([^#]+?)(  #.*)?$`, "m").exec(text)![1];
    expect([said("WIDE"), said("NARROWEST"), said("LOW, HIGH")]).toEqual([`${WIDE}`, `${NARROWEST}`, `${LOW}, ${HIGH}`]);
    expect(said("ROWS_MOST, BESIDE_MOST, CARDS_MOST")).toBe(`${ROWS_MOST}, ${BESIDE_MOST}, ${CARDS_MOST}`);
    expect([...text.matchAll(/"(\w+)": (\d{3})[,}]/g)].map(([, k, n]) => [k, Number(n)])).toEqual(Object.entries(KINDS));
    expect(/^SLICERS = \((.+)\)$/m.exec(text)![1]!.replaceAll('"', "").split(", ")).toEqual([...SLICERS]);
  });
  it("finds a place for a new card as the server does", () => {
    expect(looks(made("figure", "figure", "stacked", "figure", "figure", "figure", "list", "ring"))).toEqual(["c0:3 c1:3 c3:3 c4:3", "c2:6 c7:6", "c5:12", "c6:12"]);
  });
  it("stays full when a card goes, and its row goes with the last one", () => {
    const rows = made("figure", "figure", "figure", "list");
    expect(looks(takeOff(rows, "c1"))).toEqual(["c0:6 c2:6", "c3:12"]);
    expect(looks(takeOff(rows, "c3"))).toEqual(["c0:4 c1:4 c2:4"]);
    expect(takeOff(rows, "none")).toBe(rows);
    // A half goes up, as on the server (test_a_half_goes_up_as_it_does_on_the_page in backend/tests/test_dashboards.py).
    const spans = (...of: number[]) => takeOff([{ high: 300, cards: of.map((span, i) => ({ id: `s${i}`, of: "late", kind: "bars", title: "", span })) }], "s0")[0]!.cards.map((c) => c.span);
    expect([spans(4, 3, 5), spans(4, 3, 3, 2), spans(2, 5, 5)]).toEqual([[5, 7], [5, 5, 2], [6, 6]]);
    expect(looks(rows)).toEqual(["c0:4 c1:4 c2:4", "c3:12"]); // the one before is as it was
  });
  it("moves a card beside another, into a row of its own, and never beside a list", () => {
    const rows = made("figure", "figure", "bars", "ring", "list");
    expect(looks(move(rows, "c0", { row: 1, at: 0, after: true }))).toEqual(["c1:12", "c2:4 c0:4 c3:4", "c4:12"]);
    expect(looks(move(rows, "c0", { row: 0, at: 1, after: true }))).toEqual(["c1:6 c0:6", "c2:6 c3:6", "c4:12"]);
    expect(looks(move(rows, "c3", { row: 0, at: null, after: false }))).toEqual(["c3:12", "c0:6 c1:6", "c2:12", "c4:12"]);
    expect(looks(move(rows, "c4", { row: 0, at: null, after: false }))).toEqual(["c4:12", "c0:6 c1:6", "c2:6 c3:6"]);
    expect(move(rows, "c0", { row: 2, at: 0, after: true })).toBe(rows);
    expect(move(rows, "c4", { row: 0, at: 0, after: true })).toBe(rows);
    expect(move(rows, "c4", { row: 2, at: null, after: true })).toBe(rows);
  });
  it("goes step by step through the whole page and back, and is sound at each", () => {
    let rows = made("figure", "figure", "figure", "figure", "bars", "ring", "list", "line");
    const seen = new Set([looks(rows).join()]);
    for (const by of [1, -1] as const)
      for (let i = 0; i < 14; i++) {
        rows = step(rows, "c0", by);
        sound(rows);
        seen.add(looks(rows).join());
      }
    expect(cardsOf(rows)).toHaveLength(8);
    expect(cardsOf(rows)[0]!.id).toBe("c0");
    expect(seen.size).toBeGreaterThan(8);
  });
  it("shares a width between two neighbours, and keeps both wide enough", () => {
    const rows = made("bars", "ring");
    expect(looks(widen(rows, 0, 0, 8))).toEqual(["c0:8 c1:4"]);
    expect(looks(widen(rows, 0, 0, 40))).toEqual(["c0:10 c1:2"]);
    expect(looks(wider(rows, "c0", 1))).toEqual(["c0:7 c1:5"]);
    expect(looks(wider(rows, "c1", 1))).toEqual(["c0:5 c1:7"]);
    expect(wider(made("list"), "c0", 1)).toHaveLength(1);
    expect([heighten(rows, 0, 5)[0]!.high, heighten(rows, 0, 9999)[0]!.high, heighten(rows, 0, 333)[0]!.high]).toEqual([200, HIGH, 330]);
    const figures = made("figure", "figure");
    expect(heighten(figures, 0, 5)[0]!.high).toBe(LOW);
    // Kept lower than a drawing can be read at, by an older version: it is drawn at that, and pulled on from there.
    const old = [{ ...rows[0]!, high: LOW }, { ...figures[0]!, high: LOW }];
    expect(old.map(highOf)).toEqual([200, LOW]);
    expect(heighten(rows, 9, 300)).toBe(rows);
  });
  it("is sound whatever is done to it", () => {
    let seed = 7;
    const any = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let rows: Row[] = [];
    for (let i = 0; i < 3000; i++) {
      const all = cardsOf(rows);
      const id = all.length ? all[any(all.length)]!.id : "";
      const what = all.length < 3 ? 0 : any(7);
      if (what === 0 && all.length < 20) rows = add(rows, { id: `n${i}`, of: "ready", kind: Object.keys(KINDS)[any(10)] as Kind, title: "" });
      else if (what === 1) rows = takeOff(rows, id);
      else if (what === 2) { const row = any(rows.length); rows = move(rows, id, { row, at: any(2) ? null : any(rows[row]!.cards.length), after: !any(2) }); }
      else if (what === 3) rows = step(rows, id, any(2) ? 1 : -1);
      else if (what === 4) rows = wider(rows, id, any(2) ? 1 : -1);
      else if (what === 5) rows = widen(rows, any(rows.length), any(4), any(14));
      else rows = change(rows, id, { title: `t${i}` });
      sound(rows);
    }
  });
});
