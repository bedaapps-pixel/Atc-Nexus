/** How the shortages moved from plan to plan (R085), on rows as small as they get. */
import { describe, expect, it } from "vitest";
import type { KeptPlan, PlansRow } from "./api/plans";
import { lasts, moveOf, namesOf, stepsOf, type Move } from "./plans";

const row = (...shortage: (number | null)[]): PlansRow => ({ code: "A", uom: "KG", name: "", category: "", shortage, orders: shortage.map(() => 0) });
const plan = (day: string): KeptPlan => ({ cutoff: day, publishedAt: `${day}T06:00:00Z`, short: 0, unknown: 0, orders: null, pending: true });

describe("how a material stands against the plan before", () => {
  it.each<[string, number | null, number | null, Move | null]>([
    ["nothing was missing, and something is", 0, 5, "new"],
    ["more is missing", 5, 6, "worse"],
    ["as much", 5, 5, "same"],
    ["less", 5, 0.5, "better"],
    ["nothing any more", 5, 0, "solved"],
    ["nothing, and nothing was", 0, 0, null],
    ["how much was missing is not known", null, 5, "open"],
    ["nothing, and it was not known before", null, 0, null],
    ["how much is missing is not known", 5, null, "unknown"],
    ["neither is known", null, null, "unknown"],
  ])("%s", (_, before, now, move) => expect(moveOf(row(before, now), 1)).toBe(move));

  it("the first plan has none before it: what is short is only short", () => {
    expect(moveOf(row(5), 0)).toBe("open");
    expect(moveOf(row(0, 5), 0)).toBeNull();
  });
});

it("counts the plans in a row in which something is missing, and stops where nothing was or nobody knew", () => {
  expect(lasts(row(1, 0, 2, 3), 3)).toBe(2);
  expect(lasts(row(1, 0, 2, 3), 1)).toBe(0);
  expect(lasts(row(1, null, 2, 3), 3)).toBe(2);
  expect(lasts(row(1, 2, 3), 2)).toBe(3);
});

it("counts what each plan brought, and nothing of what is not known", () => {
  const rows = [row(1, 1, 0), row(0, 2, 2), row(3, 0, 0), row(null, 4, 0), row(0, 0, 0), row(1, null, 5)];
  expect(stepsOf({ plans: [plan("2026-12-01"), plan("2026-12-08"), plan("2026-12-15")], rows })).toEqual([
    { fresh: 0, solved: 0 },
    { fresh: 1, solved: 1 },
    { fresh: 0, solved: 2 },
  ]);
});

it("names each plan by the day of its files, and those of one day so that no two are alike", () => {
  const at = (cutoff: string, publishedAt: string): KeptPlan => ({ ...plan(cutoff), publishedAt });
  const plans = [at("1 Dec", "06:00"), at("2 Dec", "07:00"), at("2 Dec", "09:30"), at("2 Dec", "09:30")];
  expect(namesOf(plans, (d) => d, (t) => t)).toEqual(["1 Dec", "2 Dec, 07:00", "2 Dec, 09:30", "2 Dec, 09:30 (2)"]);
});
