/** What the cards of a dashboard make of the server's answers (T132), and that a way is there only where its page lists the very rows that were counted. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createFormat } from "hadi-ui";
import { describe, expect, it } from "vitest";
import type { Look, Shown } from "./api/dashboard";
import { belowOf, kindsOf, opens, ordersBy, pieceOf, shares, startsFrom, sums, type Known } from "./cards";
import { boardOf, weeksIn } from "./made/board";
import { CUTOFF, Plant } from "./made/plant";
import { dashboardAnswers } from "./made/shown";
import { Stockroom } from "./made/stock";
import { answersOf } from "./board";
import { READY } from "./words/dashboard";

interface Cases {
  charts: { says: string; chart: { labels: string[]; labelKind: string; whole?: boolean; parts?: boolean; series: { values: (number | null)[] }[] }; kinds: string[] }[];
  drawnThere: Record<string, string[]>;
}
const plant = new Plant();
const NOT_READ = { read: () => Promise.reject(new Error("not asked")), of: "", waits: false };
const known = (picked: Known["picked"] = {}): Known => ({
  months: 6, materials: 6, cutoff: CUTOFF, picked, format: createFormat("en-GB", "latn"), overview: plant.overview(6, 1), board: { data: boardOf(plant, 6, 0, 1) }, weeks: { data: weeksIn(new Stockroom(plant), 6, 0, 1) }, again: () => undefined, near: { starts: NOT_READ, below: NOT_READ }, onStop: () => undefined,
});
const NAMES = ["ready", "short", "late_lines", "starts", "late", "groups", "waits", "buy", "flow", "answers", "todo", "below", "critical", "unheard_of"];
const piece = (of: string, k = known(), from: Look = dashboardAnswers.look) => pieceOf({ of, title: "" }, from.cards[NAMES.indexOf(of)], k);

describe("a chart over dates can be gone into (A146)", () => {
  const format = createFormat("en-GB", "latn");
  const labels = ["Before Dec 2026", "2026-12-01", "2027-01-01", "Not known"];
  const from = (chart: object): Look => ({ ...dashboardAnswers.look, cards: dashboardAnswers.look.cards.map((c, i) => (i === NAMES.indexOf("starts") ? { ...c, chart: { ...(c as { chart: object }).chart, ...chart } } : c)) }) as Look;
  it("knows the first day of each month; what is older leads into the first, and an order without a Start nowhere", () => {
    expect(piece("starts").chart!.time).toMatchObject({ of: "starts", by: "month", days: ["2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01", "2027-04-01", "2027-05-01"] });
    expect(piece("starts", known(), from({ labels })).chart!.time!.days).toEqual(["2026-12-01", "2026-12-01", "2027-01-01", ""]);
  });
  it("is left as it is where a slicer chose months that do not follow each other, or none", () => {
    expect(piece("starts", known(), from({ labels: ["2026-12-01", "2027-02-01"] })).chart!.time).toBeUndefined();
    expect(piece("starts", known(), from({ labels: ["Not known"] })).chart!.time).toBeUndefined();
    expect(piece("groups").chart!.time).toBeUndefined();
  });
  it("the server's weeks are those of the months, in the same states and colours", () => {
    const [weeks, months] = [startsFrom(dashboardAnswers.near.cards[0], { first: "2026-12-01", months: 2, by: "week" }, format)!, piece("starts").chart!];
    expect(weeks.labels).toEqual(["1–7 Dec", "8–14 Dec", "15–21 Dec", "22–31 Dec", "1–7 Jan", "8–14 Jan", "15–21 Jan", "22–31 Jan"]);
    expect(weeks.series.map((s) => [s.name, s.look])).toEqual(months.series.map((s) => [s.name, s.look]));
    const sum = (v: (number | null)[]) => v.reduce((a: number, b) => a + (b ?? 0), 0);
    weeks.series.forEach((s, i) => expect([sum(s.values.slice(0, 4)), sum(s.values.slice(4))]).toEqual(months.series[i]!.values.slice(0, 2)));
    expect(weeks.hrefs).toBeUndefined();
    expect(startsFrom({ refused: "Another one" }, { first: "2026-12-01", months: 2, by: "week" }, format)).toBeNull();
  });
  it("by day the materials below zero are those of Week by week, and end the month as the week does", () => {
    const stock = new Stockroom(plant);
    const [weeks, days] = [belowOf(weeksIn(stock, 6, 0, 1), "week", format), belowOf(weeksIn(stock, 6, 0, 1, "2027-02"), "day", format)];
    expect(days.labels).toHaveLength(28);
    expect(days.series[0]!.values.at(-1)).toBe(weeks.series[0]!.values[weeks.time!.days.indexOf("2027-02-22")]);
  });
});

describe("what the server said becomes a card", () => {
  it("each ready one, and one that this version does not know", () => {
    expect(piece("ready")).toMatchObject({ title: "Ready Now", part: "ready", figure: { value: 1, of: 4, noun: "orders" } });
    expect(piece("late_lines").figure!.beside).toEqual([{ head: "Suppliers", value: 1, kind: "number" }]);
    expect(piece("starts").chart).toMatchObject({ names: false, noun: "orders", parts: true, labels: ["Dec", "Jan", "Feb", "Mar", "Apr", "May"] });
    expect(piece("starts").all).toEqual({ href: "/orders?view=all&months=6", says: "See 4 orders" });
    expect(piece("waits").list).toMatchObject({ total: 4, noun: { one: "line", other: "lines" } });
    expect(piece("unheard_of").refused).toMatch(/not in this version/);
    expect(pieceOf({ of: "ready", title: "Mine" }, undefined, known())).toEqual({ title: "Mine", about: READY.ready!.about, part: "ready", notBy: [] });
  });
  it("those that the page draws itself say the figures of Overview", () => {
    const { overview, board, weeks } = known();
    expect(piece("todo").chart!.series[0]!.values).toEqual(["purchase", "late", "expedite", "hold"].map((a) => overview.pairs[a as "late"]));
    expect(piece("critical").chart!.series[0]!.values).toEqual(overview.critical.rows.map((m) => m.orders));
    expect(piece("below").chart!.series[0]!.values.at(-1)).toBe(weeks.data!.below.at(-1));
    const all = board.data!.orders.n.map((_, i) => i);
    expect(sums(piece("answers").chart!)).toEqual(answersOf(board.data!, all).filter((a) => a.frees).map((a) => a.frees));
    const none = { orders: [] } as Shown;
    expect(pieceOf({ of: "flow", title: "" }, none, known())).toMatchObject({ empty: true });
    expect(pieceOf({ of: "answers", title: "" }, none, known())).toMatchObject({ empty: true });
  });
  it("the critical materials lead to the months they were counted in", () => {
    const all = (materials: Known["materials"]) => piece("critical", { ...known(), materials }).all!.href;
    expect(all(12)).toBe("/shortages?months=12");
    // Shortage Analysis begins with the month of the files, so it shows as many as reach the end of the range.
    expect(all("2027-02.2")).toBe("/shortages?months=4");
  });
  it("what is only refused for the moment can be asked again", () => {
    const again = () => undefined;
    const now = pieceOf({ of: "waits", title: "" }, { refused: "Wait a moment.", again: true }, { ...known(), again });
    expect(now).toMatchObject({ failed: { words: "Wait a moment.", again } });
    expect(pieceOf({ of: "waits", title: "" }, { refused: "Too much." }, known())).toMatchObject({ refused: "Too much." });
  });
  it("a slicer that knows nothing of it is named, and nothing left is said", () => {
    expect(piece("late", known(), dashboardAnswers.sliced).notBy).toEqual(["month"]);
    expect(piece("starts", known(), dashboardAnswers.nothing).empty).toBe(true);
    // One state is left, and its colour still has a name.
    expect(piece("starts", known(), dashboardAnswers.sliced).chart).toMatchObject({ parts: true, series: [{ name: "Data Issue", look: "check" }] });
  });
  it("a ring stands only where each thing counts once and none is left out", () => {
    // One supplier is late here, so none of them is left out. Of the first eight it is another thing.
    expect(NAMES.filter((n) => piece(n).chart?.whole)).toEqual(["late", "groups", "answers"]);
    const { chart, ...late } = dashboardAnswers.look.cards[NAMES.indexOf("late")] as Extract<Shown, { chart: unknown }>;
    const cut = pieceOf({ of: "late", title: "" }, { ...late, chart: { ...chart, whole: undefined, cut: 12 } }, known());
    expect(kindsOf(cut.chart!)).not.toContain("ring");
    expect(cut.about).toBe(`1 of 12. ${READY.late!.about}`);
  });
  it("the ten critical materials are ten, also when another view has read all of them", () => {
    const k = known();
    const many = Array.from({ length: 14 }, () => k.overview.critical.rows[0]!);
    const { chart } = piece("critical", { ...k, overview: { ...k.overview, critical: { ...k.overview.critical, rows: many } } });
    expect(chart!.labels).toHaveLength(10);
  });
});

describe("where it leads", () => {
  it("materials lead to the months they cover, three where one was asked for", () => {
    const k = { ...known(), months: 1, materials: 3 };
    expect(piece("todo", k).all!.href).toContain("months=3");
    expect(piece("late_lines", k).figure!.href).toContain("months=3");
    expect(piece("ready", k).figure!.href).toContain("months=1");
  });
  it("the slicers go along where MO Readiness has a filter for them, and there is no way where it has none", () => {
    expect(ordersBy({}, CUTOFF)).toEqual({});
    expect(ordersBy({ group: ["No product group"], state: ["Ready Now"] }, CUTOFF)).toEqual({ group: "-", view: "ready" });
    expect(ordersBy({ month: ["2027-02"] }, CUTOFF)).toEqual({ start: "2027-02" });
    expect(ordersBy({ month: ["none"] }, CUTOFF)).toEqual({ start: "none" });
    expect(ordersBy({ month: [CUTOFF.slice(0, 7)] }, CUTOFF)).toBeNull(); // begins with the day of the files there
    expect(ordersBy({ group: ["A", "B"] }, CUTOFF)).toBeNull();
    expect(ordersBy({ supplier: ["A"] }, CUTOFF)).toBeNull();
    expect(piece("ready", known({ supplier: ["Vendor A"] })).figure!.href).toBeNull();
    expect(piece("ready", known({ state: ["Data Issue"] })).figure!.href).toBeNull();
    expect(piece("late_lines", known({ supplier: ["Vendor A"] })).figure!.href).toContain("supplier");
  });
  it("a cell opens its order, its material in its unit and its supplier, and what names nobody opens nothing", () => {
    const { columns, rows } = dashboardAnswers.look.cards[6] as { columns: Parameters<typeof opens>[3]; rows: (string | null)[][] };
    const at = (row: number, id: string) => opens(columns.find((c) => c.id === id)!, rows[row]![columns.findIndex((c) => c.id === id)]!, rows[row]!, columns, { months: 6, materials: 6 });
    expect(at(0, "ref")).toContain("MO%2F2");
    expect(at(0, "supplier")).toMatch(/Vendor/);
    expect(at(2, "supplier")).toBeNull();
    expect(at(0, "state")).toBeNull();
  });
});

it("the ways to draw it fit what it holds", () => {
  const chart = (labels: string[], values: (number | null)[], names = true) => ({ labels, names, unit: "", noun: "", series: [{ name: "a", values, look: "good" as const, as: "bar" as const }] });
  const whole = { ...chart(["a", "b"], [1, 2]), whole: true };
  expect(kindsOf(whole)).toEqual(["bars", "lying", "ring", "table"]);
  expect(kindsOf(chart(["a", "b"], [1, 2]))).toEqual(["bars", "lying", "table"]); // they do not add up to anything
  expect(kindsOf({ ...chart(["a", "b"], [1, -2]), whole: true })).toEqual(["bars", "lying", "table"]);
  expect(kindsOf({ ...whole, series: [whole.series[0]!, whole.series[0]!] })).toEqual(["bars", "line", "table"]); // two that are no parts
  expect(kindsOf(chart(["a", "b"], [1, 2], false))).toContain("area");
  expect(kindsOf({ ...chart(["a"], [1]), parts: true })).toEqual(["stacked", "line", "table"]);
  // The same cases as at the server (test_ai_boards.py), which says what a card can be drawn as before Ask AI puts it here.
  const cases = JSON.parse(readFileSync(join(import.meta.dirname, "../../backend/tests/drawn_as.json"), "utf8")) as Cases;
  for (const { says, chart: { labels, labelKind, series, ...of }, kinds } of cases.charts)
    expect(kindsOf({ labels, names: labelKind === "text", unit: "", noun: "", series: series.map((s) => ({ name: "a", values: s.values, look: "good", as: "bar" })), ...of }), says).toEqual(kinds);
  for (const [name, kinds] of Object.entries(cases.drawnThere)) expect(kindsOf(piece(name).chart!), name).toEqual(expect.arrayContaining(kinds));
  expect(shares([1, 3])).toEqual([[0, 0.25], [0.25, 1]]);
  expect(shares([0, 0])).toEqual([[0, 0], [0, 0]]);
});
