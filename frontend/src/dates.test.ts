/** Where things stand over the dates (T140, T141): by hand, on the real answers of the server, and on the made-up plant. */
import { createFormat } from "hadi-ui";
import { describe, expect, it } from "vitest";
import type { Mark } from "./api/arrivals";
import type { OrderRow } from "./api/orders";
import { axisOf, daysOf, evenly, levelsOf, shareOf, stripOf, undated } from "./dates";
import { answers } from "./made/answers";
import { materialAnswers } from "./made/materials";

const format = createFormat("en-GB", "latn");
const MONTHS = ["2026-12-01", "2027-01-01", "2027-02-01"];
const days = daysOf(MONTHS);
const mark = (day: string | null, more: Partial<Mark> = {}): Mark => ({ kind: "advance", code: "RM-01", name: "", uom: "KG", qty: 1, day, late: !!day && day > "2027-01-10", due: day, supplier: "", ...more });
const at = (day: string) => shareOf(day, days);

describe("the axis", () => {
  it("runs from the first of a month to the end of another, a leap year too", () => {
    expect(days).toEqual({ first: "2026-12-01", until: "2027-03-01", many: 90 });
    expect(daysOf(["2028-02-01"]).many).toBe(29);
    expect(shareOf("2026-12-01", days)).toBe(0);
    expect(shareOf("2027-03-01", days)).toBe(1);
  });
  it("cuts a month where the ledger cuts it (R040), and leaves no day out", () => {
    const labels = (by: "month" | "half" | "week" | "day") => axisOf(["2027-02-01"], by, format).cuts.map((c) => c.label);
    expect(labels("half")).toEqual(["1–15", "16–28"]);
    expect(labels("week")).toEqual(["1–7", "8–14", "15–21", "22–28"]);
    expect(labels("day")).toEqual(Array.from({ length: 28 }, (_, i) => String(i + 1)));
    for (const by of ["month", "half", "week", "day"] as const) {
      const { months, cuts } = axisOf(MONTHS, by, format);
      for (const cells of [months, cuts]) {
        cells.forEach((c, i) => expect(c.at).toBeCloseTo(i ? cells[i - 1]!.at + cells[i - 1]!.size : 0, 9));
        expect(cells.at(-1)!.at + cells.at(-1)!.size).toBeCloseTo(1, 9);
      }
    }
  });
  it("names the year at the first month and at each January", () => {
    expect(axisOf(["2026-11-01", ...MONTHS], "month", format).months.map((m) => m.year)).toEqual(["2026", undefined, "2027", undefined]);
  });
  it("gives every period of the map the same width, and the one without a day its place in its month", () => {
    const { months, cuts } = evenly([{ first: "2026-12-01", last: "2026-12-15" }, { first: "2026-12-16", last: "2026-12-31" }, { first: "2026-12-31", last: null }, { first: "2027-01-01", last: "2027-01-15" }] as never, format);
    expect(cuts.map((c) => [c.key, c.label, c.short])).toEqual([["2026-12-01", "1–15", "1"], ["2026-12-16", "16–31", "16"], ["late", "No day", "?"], ["2027-01-01", "1–15", "1"]]);
    expect(new Set(cuts.map((c) => c.size))).toEqual(new Set([0.25]));
    expect(months.map((m) => [m.key, m.at, m.size])).toEqual([["2026-12-01", 0, 0.75], ["2027-01-01", 0.75, 0.25]]);
  });
});

describe("the strip of an order", () => {
  const files = "2026-12-20";
  const of = (r: Partial<OrderRow>, marks: Mark[] = [], room = 900) => stripOf({ start: "2027-01-10", status: "ready", ready: null, ...r }, marks, days, files, room);

  it("is green up to the Start when all is in stock, and from the Start on when that has passed", () => {
    expect(of({}).bar).toMatchObject({ look: "good", open: false, at: at(files) });
    expect(of({}).start).toBe(at("2027-01-10"));
    const passed = of({ start: "2026-12-05" }).bar!;
    expect([passed.at, passed.at + passed.size]).toEqual([at("2026-12-05"), expect.closeTo(at(files), 9)]);
  });
  it("runs from the last delivery to the Start when it can wait, and from the Start to it when it is late", () => {
    const ahead = of({ status: "covered", ready: "2027-01-04" }, [mark("2027-01-04", { kind: "comes" })]).bar!;
    expect([ahead.look, ahead.at, ahead.at + ahead.size]).toEqual(["ahead", at("2027-01-04"), expect.closeTo(at("2027-01-10"), 9)]);
    const late = of({ status: "late", ready: "2027-01-19" }, [mark("2027-01-19")]).bar!;
    expect([late.look, late.at, Math.round(late.size * days.many)]).toEqual(["unsure", at("2027-01-10"), 9]);
  });
  it("is late up to its Start where only a part of it is late (R022): there is no day to count, and it is not in time", () => {
    const { bar, dots } = of({ status: "late", ready: "2027-01-05", lateDays: 0 }, [mark("2027-01-05", { late: true })]);
    expect([bar!.look, bar!.at, bar!.at + bar!.size]).toEqual(["unsure", at("2027-01-05"), expect.closeTo(at("2027-01-10"), 9)]);
    expect(dots[0]!.late).toBe(true);
  });
  it("has no end where nobody knows one", () => {
    for (const [status, look] of [["short", "less"], ["data", "check"]] as const) {
      const { bar } = of({ status }, [mark(null, { kind: "buy" })]);
      expect(bar).toMatchObject({ look, open: true, at: at("2027-01-10") });
      expect(bar!.at + bar!.size).toBeCloseTo(1, 9);
    }
  });
  it("draws nothing over the days for an order without a Start or without material lines, but its deliveries", () => {
    expect(of({ start: null, status: "data" }, [mark("2027-01-04")])).toMatchObject({ runs: null, bar: null, start: null, dots: [{ late: false }] });
    expect(of({ status: "none" }).bar).toBeNull();
  });
  it("puts deliveries that would lie on each other into one mark, and one in time with a late one only where one of them could not be seen", () => {
    const marks = [mark("2027-01-08"), mark("2027-01-09"), mark("2027-01-11"), mark("2027-02-20")];
    expect(of({}, marks).dots.map((d) => [d.marks.length, d.late])).toEqual([[2, false], [1, true], [1, true]]);
    expect(of({}, marks, 9000).dots.map((d) => d.marks.length)).toEqual([1, 1, 1, 1]);
    expect(of({}, marks, 10).dots.map((d) => [d.marks.length, d.late])).toEqual([[4, true]]);
    // A part starts before its order: on one day one of them is late and the other is not.
    expect(of({}, [mark("2027-01-08", { late: true }), mark("2027-01-08")], 9000).dots).toMatchObject([{ late: true, marks: [{ late: true }, { late: false }] }]);
  });
  it("counts a delivery on the day of the Start as in time", () => {
    expect(of({}, [mark("2027-01-10")]).dots[0]!.late).toBe(false);
  });
  it("says what lies outside of these days, and loses none", () => {
    const s = of({ start: "2026-11-20", status: "late", ready: "2027-03-01" }, [mark("2026-11-30"), mark("2026-12-01"), mark("2027-02-28"), mark("2027-03-01"), mark(null)]);
    expect(s.before).toMatchObject({ start: "2026-11-20", ready: null, marks: [{ day: "2026-11-30" }] });
    expect(s.after).toMatchObject({ start: null, ready: "2027-03-01", marks: [{ day: "2027-03-01" }] });
    expect(s.dots.flatMap((d) => d.marks).map((m) => m.day)).toEqual(["2026-12-01", "2027-02-28"]);
    expect(s.start).toBeNull();
  });
});

describe("the orders that the server really answers", () => {
  const rows = answers.orders.rows as OrderRow[];
  const by = new Map((answers.arrivals.rows as { n: number; marks: Mark[] }[]).map((a) => [a.n, a.marks]));
  const whole = daysOf(Array.from({ length: 30 }, (_, i) => `${2026 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`));

  it("can start when the last delivery is there, and the strip is as many days late as the list says", () => {
    const seen = new Set<string>();
    for (const r of rows) {
      const marks = by.get(r.n) ?? [];
      if (r.status !== "late" && r.status !== "covered") continue;
      seen.add(r.status);
      expect(marks.findLast((m) => m.day)?.day, r.ref).toBe(r.ready);
      const { bar, dots } = stripOf(r, marks, whole, "2026-12-01", 1e6);
      if (r.status === "late") expect(Math.round(bar!.size * whole.many), r.ref).toBe(r.lateDays);
      expect(dots.some((d) => d.late), r.ref).toBe(r.status === "late");
    }
    expect(seen).toEqual(new Set(["late", "covered"]));
  });
  it("have a mark for whatever has no day, by its kind", () => {
    for (const r of rows) {
      const none = (by.get(r.n) ?? []).filter((m) => !m.day);
      for (const { kind, many } of undated(r.held)) expect(none.filter((m) => m.kind === kind).length, `${r.ref} ${kind}`).toBe(many);
    }
  });
});

describe("a square of the map", () => {
  const level = (balances: (number | null)[], demand: number[], more: object = {}, conditions: string[] = ["short"], before?: number) =>
    levelsOf({ balances, demand, hangs: balances.map(() => false), ...more }, conditions as never, before);
  it("is redder the more of the need is missing: a third, two thirds, more", () => {
    expect([-1, -30, -31, -60, -61, -90].map((b) => level([b], [90])[0])).toEqual(["less1", "less1", "less2", "less2", "less3", "less3"]);
  });
  it("measures by all that was asked for until then, also before these periods", () => {
    expect(level([-30, -30], [30, 60])).toEqual(["less3", "less1"]);
    expect(level([-30], [30], {}, ["short"], 60)).toEqual(["less1"]);
    expect(level([-30], [30], { carried: -60 })).toEqual(["less1"]);
  });
  it("says a day below zero in a period that ends well, a balance that hangs on a late delivery, and what nobody knows", () => {
    expect(level([5], [1], { missed: [{ day: "2027-01-04", qty: -2 }] })).toEqual(["dip"]);
    expect(level([5], [1], { hangs: [true] })).toEqual(["hangs"]);
    expect(level([0, null], [1, 1])).toEqual(["enough", "unknown"]);
  });
  it("is not red for a week below zero in a month that ends with enough: such a material does not run short (R070)", () => {
    expect(level([-4, 3], [5, 0], {}, ["enough"])).toEqual(["dip", "enough"]);
  });
  it("raises no alert for a material that is left out (R042)", () => {
    expect(level([-5], [5], {}, ["excluded"])).toEqual(["out"]);
  });
  it("is red in as many materials as the first page counts, week by week (R070)", () => {
    const list = new Map(materialAnswers.list.rows.map((r) => [r.n as number, r]));
    const weeks = materialAnswers.cut.week.list;
    let red = 0;
    weeks.rows.forEach((r) => {
      const { conditions } = list.get(r.n)!;
      levelsOf(r as never, conditions as never).forEach((l, i) => {
        const counts = (conditions as readonly string[]).includes("short") && r.balances[i] !== null && r.balances[i]! < 0;
        expect(l.startsWith("less"), `${r.code} ${i}`).toBe(counts);
        if (counts) red++;
      });
    });
    expect(red).toBeGreaterThan(0);
  });
});
