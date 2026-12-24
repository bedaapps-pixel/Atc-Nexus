/**
 * The made-up plant speaks as the server does. `tsc` holds the types against the real answers of answers.ts; here the
 * plant is held against them: where the server says nothing (null, or an empty text) the plant says nothing too, and
 * the other way round, so that a page is built against everything that can come.
 */
import { describe, expect, it } from "vitest";
import { answers } from "./answers";
import { found } from "./find";
import { foundAnswers } from "./found";
import { Hands } from "./hands";
import { materialAnswers } from "./materials";
import { handsAnswers } from "./moves";
import { MATERIALS, monthsFrom, Plant } from "./plant";
import { pretend } from "./server";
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

const plant = new Plant();
const list = plant.list(6, 1);
const buying = plant.buying(6);
const toBuy = buying.actions.filter((r) => r.action === "purchase").map((r) => plant.bought(r.n!, 6)!);
const stock = new Stockroom(plant);
const pairs = {
  orders: [answers.orders, list],
  order: [answers.order, list.rows.map((r) => plant.one(r.n, 1))],
  buying: [answers.buying, buying],
  supplier: [Object.values(answers.supplier), buying.calls.map((c) => plant.supplier(c.key, 6))],
  toBuy: [Object.values(answers.toBuy), toBuy],
  overview: [answers.overview, plant.overview(6, 1, 99)],
  materials: [materialAnswers.list, { revision: 1, months: monthsFrom(6), rows: stock.list(6) }],
  material: [materialAnswers.detail, MATERIALS.map((m) => stock.detail(m.n, 6))],
  idle: [materialAnswers.idle, { revision: 1, ...stock.idle("") }],
  shortages: [materialAnswers.shortages, { revision: 1, months: monthsFrom(6), ...stock.shortages(6) }],
} as const;

describe("the made-up answers are made as the real ones", () => {
  it.each(Object.keys(pairs) as (keyof typeof pairs)[])("%s", (name) => {
    const [real, made] = pairs[name];
    expect(lines(made)).toEqual(lines(real));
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
  /** Before or after, of whichever order: it is told in one way. */
  const stands = (said: string[]) => [...new Set(said.map((at) => at.replace(/^\.(order|starts|others|receiver|giver)\b/, ".change").replace(/\.(before|after)\b/, ".stand")))].sort();
  const known = new Set(stands(lines([...Object.values(handsAnswers.letGo), ...Object.values(handsAnswers.from)])));
  const fields = (value: unknown) => stands([...told(value).keys()].map((at) => at.replace(/\(\w+\)/, "")));
  it.each(Object.keys(pairs) as (keyof typeof pairs)[])("%s", (name) => {
    const [real, made] = pairs[name];
    const can = new Set([...stands(lines(real)), ...known]);
    expect(stands(lines(made)).filter((x) => !can.has(x))).toEqual([]);
    expect(fields(made)).toEqual(fields(real));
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
