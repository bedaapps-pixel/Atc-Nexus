/** The steps into the time of a chart: what each shows, that the way back is the way in, and what an address may say. */
import { describe, expect, it } from "vitest";
import type { By } from "./api/materials";
import { monthsAfter } from "./range";
import { beside, into, monthsOf, pathOf, sightAt, sightOf, written, type Sight } from "./sight";

const whole = (months: number, by: By = "month"): Sight => ({ first: "2026-12-01", months, by });
const CUTS = [undefined, ["half", "week"], ["day"]] as const;
/** Every way in from a whole, by every month there is. */
function* ways(from: Sight, cuts?: readonly By[], path: Sight[] = [from]): Generator<Sight[]> {
  yield path;
  for (const m of monthsOf(from)) {
    const next = into(from, m, cuts);
    if (next) yield* ways(next, cuts, [...path, next]);
  }
}

describe("into the time", () => {
  it("goes from months to half months, weeks and days, with fewer months at each step", () => {
    const steps = [whole(12)];
    for (let next = into(steps[0]!, "2027-06-01"); next; next = into(next, "2027-06-01")) steps.push(next);
    expect(steps.map(written)).toEqual(["2026-12.12.month", "2027-04.4.half", "2027-05.2.week", "2027-06.1.day"]);
  });
  it("leaves out a step that would show two or three bars", () => {
    expect(written(into(whole(2), "2027-01-01")!)).toBe("2026-12.2.week");
    expect(written(into(whole(1), "2026-12-01")!)).toBe("2026-12.1.day");
  });
  it("always shows the month that was gone into, stays inside the whole, and cuts finer each time", () => {
    let tried = 0;
    for (const cuts of CUTS)
      for (const by of ["month", "half", "week"] as const)
        for (const months of [1, 2, 3, 6, 12])
          for (const m of monthsOf(whole(months, by)))
            for (let [now, next] = [whole(months, by), into(whole(months, by), m, cuts)]; next; [now, next] = [next, into(next, m, cuts)]) {
              tried++;
              expect(monthsOf(next)).toContain(m);
              expect(monthsOf(now)).toEqual(expect.arrayContaining(monthsOf(next)));
              expect(["month", "half", "week", "day"].indexOf(next.by)).toBeGreaterThan(["month", "half", "week", "day"].indexOf(now.by));
            }
    expect(tried).toBeGreaterThan(200);
  });
  it("has one way back from everywhere: each step of it shows what follows, and it ends at the whole", () => {
    for (const cuts of CUTS)
      for (const months of [1, 3, 6, 12])
        for (const way of ways(whole(months), cuts)) {
          const now = way.at(-1)!;
          const path = pathOf(way[0]!, now, cuts);
          expect(path.map((s) => s.by)).toEqual(way.map((s) => s.by));
          expect(path[0]).toEqual(way[0]);
          path.slice(1).forEach((s, i) => expect(monthsOf(path[i]!)).toEqual(expect.arrayContaining(monthsOf(s))));
          // An address says it, and it is found again.
          expect(sightOf(written(now), way[0]!, cuts)).toEqual(now);
        }
  });
  it("goes to the time beside it as far as there is any", () => {
    const all = whole(6);
    const [half, day] = [sightOf("2026-12.4.half", all), sightOf("2027-02.1.day", all)];
    expect(beside(all, half, -1)).toBeNull();
    expect(written(beside(all, half, 1)!)).toBe("2027-02.4.half");
    expect(written(beside(all, day, 1)!)).toBe("2027-03.1.day");
    expect(beside(all, all, 1)).toBeNull();
  });
  it("takes nothing from an address that the chart does not have", () => {
    const all = whole(3);
    for (const said of ["", "nonsense", "2027-02.1", "2027-13.1.day", "2027-06.1.day", "2027-02.2.day", "2027-02.4.half", "2026-11.1.day", "2027-02.1.year", "2027-02.0.day", "2026-12.3.month"]) expect(sightOf(said, all)).toBe(all);
    expect(sightOf("2027-01.1.day", whole(3, "week"), ["half", "week"])).toEqual(whole(3, "week"));
    expect(sightOf("2027-01.2.half", whole(3, "week"))).toEqual(whole(3, "week"));
  });
  it("finds the step of a link to one period", () => {
    expect(written(sightAt(whole(12), "2027-06-17", "week"))).toMatch(/\.2\.week$/);
    expect(monthsOf(sightAt(whole(12), "2027-06-17", "week"))).toContain("2027-06-01");
    expect(sightAt(whole(3), "2028-01-01", "day")).toEqual(whole(3));
    expect(monthsAfter("2026-12-01")).toContain("2027-06-01");
  });
});
