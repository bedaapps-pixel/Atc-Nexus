/**
 * The made-up plant speaks as the server does. `tsc` holds the types against the real answers of answers.ts; here the
 * plant is held against them: where the server says nothing (null, or an empty text) the plant says nothing too, and
 * the other way round, so that a page is built against everything that can come.
 */
import { describe, expect, it } from "vitest";
import type { Board } from "../api/board";
import { answers } from "./answers";
import { boardFrom, boardOf, weekOf, weeksIn } from "./board";
import { Boards } from "./dashboard";
import { excludedAnswers } from "./excluded";
import { found } from "./find";
import { foundAnswers } from "./found";
import { Hands } from "./hands";
import { materialAnswers } from "./materials";
import { handsAnswers } from "./moves";
import { dashboardAnswers } from "./shown";
import { MATERIALS, monthsFrom, Plant } from "./plant";
import { materialFrom, plansFrom } from "./plans";
import { pretend } from "./server";
import { LeftOut } from "./settings";
import { Stockroom } from "./stock";

/** What kind of thing a value is, as far as a page can tell. */
const sort = (v: unknown): string => {
  if (v === null) return "nothing";
  if (typeof v !== "string") return typeof v;
  return v === "" ? "empty" : /^\d{4}-\d\d-\d\d$/.test(v) ? "day" : /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) ? "moment" : "text";
};
/** Every field that is somewhere in it, with what can stand there. Rows of another kind are other rows: `held(buy).qty`. */
function told(value: unknown, at = "", all = new Map<string, Set<string>>()): Map<string, Set<string>> {
  if (Array.isArray(value)) {
    for (const v of value) told(v, v && typeof v === "object" && ("kind" in v || "who" in v) ? `${at}(${v.kind ?? v.who})` : at, all);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) told(v, `${at}.${k}`, all);
    all.set(at, (all.get(at) ?? new Set()).add("object"));
  } else all.set(at, (all.get(at) ?? new Set()).add(sort(value)));
  return all;
}
const lines = (value: unknown) => [...told(value)].flatMap(([at, sorts]) => [...sorts].map((s) => `${at}: ${s}`)).sort();

/** The names of the product groups are those of each plan. */
const byGroup = (of: Board) => ({ ...of, plans: of.plans.map((p) => ({ ...p, ready: Object.values(p.ready) })) });

const plant = new Plant();
const list = plant.list(6, 1);
const buying = plant.buying(6);
const toBuy = buying.actions.filter((r) => r.action === "purchase").map((r) => plant.bought(r.n!, 6)!);
const stock = new Stockroom(plant);
/** Without the material of which no line can be read: the plan of answers.ts has none. */
const one = plansFrom(plant, stock, 6, 1, true);
one.rows = one.rows.filter((r) => !r.orders.includes(null));
const pairs = {
  orders: [answers.orders, list],
  order: [answers.order, list.rows.map((r) => plant.one(r.n, 1))],
  arrivals: [answers.arrivals, { revision: 1, rows: plant.arrivals() }],
  map: [answers.map, list.rows.map((r) => (({ gives, ties }) => ({ gives, ties }))(plant.map(r.n, 1)!))],
  buying: [answers.buying, buying],
  supplier: [Object.values(answers.supplier), buying.calls.map((c) => plant.supplier(c.key, 6))],
  toBuy: [Object.values(answers.toBuy), toBuy],
  overview: [answers.overview, plant.overview(6, 1, 99)],
  board: [byGroup(answers.board), byGroup(boardOf(plant, 6, 0, 1))],
  weeks: [answers.weeks, weeksIn(stock, 6, 0, 1)],
  week: [answers.week, answers.weeks.weeks.map((_, i) => weekOf(stock, 6, 0, 1, i))],
  days: [answers.days, weeksIn(stock, 6, 0, 1, "2027-01", plant)],
  day: [answers.day, Array.from({ length: 32 }, (_, i) => weekOf(stock, 6, 0, 1, i, "2027-01"))],
  materials: [materialAnswers.list, { revision: 1, months: monthsFrom(6), rows: stock.list(6) }],
  material: [materialAnswers.detail, MATERIALS.map((m) => stock.detail(m.n, 6))],
  idle: [materialAnswers.idle, { revision: 1, ...stock.idle("") }],
  earlierPlans: [answers.earlierPlans, one],
  shortages: [materialAnswers.shortages, { revision: 1, months: monthsFrom(6), ...stock.shortages(6) }],
} as const;

const shorts = plansFrom(plant, stock, 6, 1);

describe("the made-up answers are made as the real ones", () => {
  it.each(Object.keys(pairs) as (keyof typeof pairs)[])("%s", (name) => {
    const [real, made] = pairs[name];
    expect(lines(made)).toEqual(lines(real));
  });
  it("one material over the plans, also where a plan did not ask for it", () => {
    const [here, gone] = [shorts.rows.find((r) => r.shortage.every(Boolean))!, shorts.rows.find((r) => r.code === "CW-0315")!].map((r) => materialFrom(shorts, stock, r.code, r.uom)!);
    expect(lines(here)).toEqual(lines(answers.overPlans));
    expect(gone!.plans.at(-1)).toBeNull();
  });
});

/** These say less than the server can, and nothing that it never says; and every field is there. */
describe("the made-up answers of a move and of a search are made as the real ones", () => {
  const hands = new Hands(plant);
  const letGo = list.rows.flatMap((r) => hands.letGo(r.n, 1) ?? []);
  const first = letGo.flatMap((a) => a.takes).find((t) => t.givers.length)!;
  const pairs = {
    letGo: [Object.values(handsAnswers.letGo), letGo],
    from: [Object.values(handsAnswers.from), [hands.from(first.n, first.givers[0]!.n, `${first.code}|${first.uom}`, "", 1)[1]]],
    refused: [handsAnswers.refused, hands.from(first.n, first.givers[0]!.n, `${first.code}|${first.uom}`, "999999999", 1)[1]],
    found: [Object.values(foundAnswers), ["26", "a", "i", "p"].map((q) => found(plant, stock, q, 1))],
  } as const;
  /** Before or after, of whichever order: it is told in one way, and so is whether an order has a SEC item. */
  const stands = (said: string[]) => [...new Set(said.map((at) => at.replace(".takes.givers.sec", ".takes.sec").replace(/^\.(order|starts|others|receiver|giver)\b/, ".change").replace(/\.(before|after)\b/, ".stand")))].sort();
  const known = new Set(stands(lines([...Object.values(handsAnswers.letGo), ...Object.values(handsAnswers.from)])));
  const fields = (value: unknown) => stands([...told(value).keys()].map((at) => at.replace(/\(\w+\)/, "")));
  it.each(Object.keys(pairs) as (keyof typeof pairs)[])("%s", (name) => {
    const [real, made] = pairs[name];
    const can = new Set([...stands(lines(real)), ...known]);
    expect(stands(lines(made)).filter((x) => !can.has(x))).toEqual([]);
    expect(fields(made)).toEqual(fields(real));
  });
});

/** My dashboard (T132): the figures of every ready card, with slicers and without. */
describe("the made-up answers of a dashboard are made as the real ones", () => {
  const boards = new Boards();
  const made = (path: string, body = {}) => boards.answer(`/api/dashboard${path}`, body, plant, 6, 1);
  const kinds = { ready: "figure", short: "figure", late_lines: "figure", starts: "stacked", late: "lying", groups: "ring", waits: "list", buy: "list", flow: "bars", answers: "bars", todo: "bars", below: "bars", critical: "bars", unheard_of: "bars" };
  const cards = Object.entries(kinds).map(([of, kind]) => ({ of, kind }));
  const look = (slicers: object) => made("/look", { cards, slicers })[1] as typeof dashboardAnswers.look;
  /** What a list or a supplier has none of can stand in every row, or in none; and with many suppliers late only the first are drawn. */
  const each = (of: { cards: object[] }) => of.cards.map((c) => [...told(c).keys()].filter((at) => !at.startsWith(".trend")).map((at) => at.replace(".chart.cut", ".chart.whole")).sort());
  const { theirs, look: real, sliced, nothing } = dashboardAnswers;
  it("of each card without a slicer", () => {
    expect(each(look({}))).toEqual(each(real));
    const heads = (of: object[]) => of.map((c) => ("columns" in c ? c.columns : "figure" in c ? (c.figure as { beside: { head: string }[] }).beside.map((b) => b.head) : "noun" in c ? c.noun : null));
    expect(heads(look({}).cards)).toEqual(heads(real.cards));
  });
  it("of each card under slicers", () => {
    expect(each(look({ supplier: ["Norrvik Steel"], month: ["2026-12"] }))).toEqual(each(sliced));
    const none = look({ state: ["Ready Now"], supplier: ["Norrvik Steel"] });
    expect(none.cards.map((c) => ("notBy" in c ? c.notBy : null))).toEqual(nothing.cards.map((c) => ("notBy" in c ? c.notBy : null)));
    expect(each(none)).toEqual(each(nothing));
  });
  it("kept, refused and shown", () => {
    const [status, body] = made("", { rows: dashboardAnswers.mine.rows, slicers: ["month"], version: 7 });
    expect([status, body]).toMatchObject([409, { code: "changed", message: dashboardAnswers.changed.body.message }]);
    expect(Object.keys((body as { dashboard: object }).dashboard)).toEqual(Object.keys(dashboardAnswers.mine));
    expect(made("/99")).toEqual([404, dashboardAnswers.gone.body]);
    expect(Object.keys(made("/2")[1] as object).sort()).toEqual(Object.keys(theirs).sort());
  });
});

/** The list of excluded materials, and what a list and a panel say then (T083, T084). */
describe("the made-up answers with excluded materials are made as the real ones", () => {
  const list = new LeftOut({});
  const why = { why: "Bought by the workshop itself", by: "Omar Planner", at: "2026-12-21T08:00:00Z" };
  list.byAnother({ code: "ZZ-0001", uom: "PC", ...why });
  list.byAnother({ code: "BL-0009", uom: "PC", ...why });
  list.byAnother({ code: "FB-1660", uom: "PC", ...why });
  const plant = new Plant({ excluded: list.codes() });
  const stock = new Stockroom(plant);
  const bolt = MATERIALS.find((m) => m.code === "FB-1660")!;
  const orders = plant.list(6, 1);
  const pairs = {
    empty: [excludedAnswers.empty, new LeftOut({ only: "none" }).list()],
    list: [excludedAnswers.list, list.list()],
    find: [excludedAnswers.find, list.find("b", "")[1]],
    look: [excludedAnswers.look, list.look([{ code: "TC-0007", uom: "PC" }])[1]],
    changed: [excludedAnswers.refusals.changed, { status: 409, body: list.exclude([{ code: "GL-0100", uom: "PC" }], "x", 0, "x")[1] }],
    gone: [excludedAnswers.refusals.gone, { status: 404, body: list.back([{ code: "GL-0100", uom: "PC" }], 3)[1] }],
    orders: [[excludedAnswers.orders, answers.orders], orders],
    order: [[excludedAnswers.order, answers.order], orders.rows.filter((r) => r.leftOut).map((r) => plant.one(r.n, 1))],
  } as const;
  it.each(Object.keys(pairs) as (keyof typeof pairs)[])("%s", (name) => {
    const [real, made] = pairs[name];
    const can = new Set(lines(real));
    expect(lines(made).filter((x) => !can.has(x))).toEqual([]);
    expect([...told(made).keys()].sort().filter((at) => ![...told(real).keys()].includes(at))).toEqual([]);
  });
  it("is in no list, holds no order and asks for nothing", () => {
    expect(stock.detail(bolt.n, 6)).toBeNull();
    expect(new Stockroom(new Plant()).detail(bolt.n, 6)).not.toBeNull();
    const all = [stock.list(6), stock.idle(""), stock.shortages(6), orders, orders.rows.map((r) => plant.one(r.n, 1)), plant.buying(6), plant.overview(6, 1)];
    expect(all.filter((said) => JSON.stringify(said).includes(bolt.code))).toEqual([]);
  });
});

/** The words around the codes and figures: “- X: Y, was due D”. */
const around = (message: string) =>
  message
    .replace(/^Dear .+,$/m, "Dear X,")
    .replace(/^- .+?: .+ [<\d.,]+ \S+, (was due|due) (.+)$/gm, (_, how: string, rest: string) => `- X, ${how} ${rest.replace(/\d+ \w{3} \d{4}/g, "D").replace(/[\d.,]+ \S+ of it/, "Q of it").replace(/(by D|as soon as possible)$/, "WHEN")}`)
    .replace(/^Quantity: .+$/m, "Quantity: Q")
    .replace(/^Deliver (by .+|as soon as possible)$/m, "Deliver WHEN")
    .split("\n");
describe("the made-up server speaks as the real one", () => {
  it("in what is sent to a supplier and to purchasing", () => {
    const real = new Set(Object.values(answers.supplier).flatMap((s) => around(s.message)));
    const made = new Set(buying.calls.flatMap((c) => around(plant.supplier(c.key, 6)!.message)));
    expect([...made].filter((line) => !real.has(line))).toEqual([]);
    const request = (text: string) => around(text).slice(1).join("\n");
    const asked = new Set(Object.values(answers.toBuy).map((m) => request(m.request)));
    expect(toBuy.map((m) => request(m.request)).filter((text) => !asked.has(text))).toEqual([]);
  });

  const ask = async (url: string, body?: object, server = pretend()) => {
    const r = await server(url, body && { method: "POST", body: JSON.stringify(body) });
    return { status: r.status, body: (await r.json()) as { code?: string; notes?: object[] } };
  };
  const first = list.rows[0]!.ref;
  it.each([
    ["changed", "/api/notes/reasons", { orders: [{ ref: first, version: 9 }], choice: "waits" }],
    ["changedMark", "/api/notes/messages", { supplier: buying.calls[0]!.key, version: 9 }],
    ["goneReason", "/api/notes/reasons", { orders: [{ ref: "P/MO/0", version: 0 }], choice: "waits" }],
    ["goneMark", "/api/notes/messages", { supplier: "supplier:Nobody", version: 0 }],
  ] as const)("when it refuses: %s", async (what, url, body) => {
    const real = answers.refusals[what];
    const said = await ask(url, body);
    expect([said.status, said.body.code, lines(said.body.notes?.map((n) => Object.keys(n)))]).toEqual([real.status, real.body.code, lines("notes" in real.body ? real.body.notes.map((n) => Object.keys(n)) : undefined)]);
    expect(Object.keys(said.body).sort()).toEqual(Object.keys(real.body).sort());
  });
  it("when a reason is written", async () => {
    const said = await ask("/api/notes/reasons", { orders: [{ ref: first, version: 0 }], choice: "not_needed" });
    expect(told(said.body.notes)).toEqual(told(answers.reasons.not_needed));
  });
});

it("the made-up board says of the rows of a real plan what the server says of them", () => {
  const { plans, ...real } = answers.board;
  const { plans: made, ...rest } = boardFrom(answers.orders.rows, answers.buying.actions, real.cutoff, 6, 0, real.revision);
  expect(rest).toEqual(real);
  expect(made.at(-1)).toEqual(plans.at(-1));
});
