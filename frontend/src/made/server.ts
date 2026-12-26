/**
 * Answers in place of the server, for a page that is built or tested before its answers are there. Never in a release:
 * the build stops when something of this folder gets into it (vite.config.ts).
 */
import { likely } from "./likely";
import { rescue } from "./rescue";
import { OddFiles } from "./odd";
import { Replies } from "./replies";
import { addDays } from "hadi-ui";
import type { Batch, Data } from "../api/data";
import type { Key } from "../api/excluded";
import { keyOf, type By } from "../api/materials";
import type { Reason, There } from "../api/orders";
import type { Packed } from "../api/reports";
import type { Ring } from "../api/ring";
import type { Right } from "../api/session";
import { answers } from "./answers";
import { Assistant } from "./assistant";
import { boardOf, weekOf, weeksIn } from "./board";
import { Boards } from "./dashboard";
import { found } from "./find";
import { Hands } from "./hands";
import { MyReportsMade } from "./my-reports";
import { Marks } from "./marks";
import { part } from "./parts";
import { materialAnswers } from "./materials";
import { materialFrom, plansFrom } from "./plans";
import { LeftOut } from "./settings";
import { CUTOFF, MATERIALS, Plant, TODAY, monthsFrom } from "./plant";
import type { Own } from "../own";
import { monthsAfter, rangeOf, type Months } from "../range";
import { Team } from "./room";
import { Stockroom } from "./stock";
import { Twice } from "./twice";
import { Shelf } from "./views";

/** What a page can meet, one or several at once: `?made=slow,reads` in the browser, `pretend("slow", "reads")` in a test. */
export const SCENES = {
  one: "One order that waits, so one row on every list",
  calm: "Every order is ready: nobody to call, nothing to buy",
  empty: "A plan without an open order",
  noplan: "No plan yet",
  old: "The files are nine days old",
  reads: "Whoever is signed in only reads",
  nofiles: "With reads: and takes no Excel files either, as a Viewer who was not given them",
  pending: "The steps are still worked out: 409 steps_pending, for ten seconds",
  never: "The steps of this plan cannot be worked out: 409 steps_never",
  stale: "Somebody publishes another plan after the first answers: 409 stale",
  changed: "Somebody else wrote a reason just before: 409 changed, once",
  failed: "The server fails at every list and panel",
  parts: "Requirements comes in parts of ten rows",
  slow: "Every answer takes two seconds",
  excluded: "Two materials are excluded, one of them in no file of this plan any more",
  another: "Somebody else excludes a material just before: 409 changed, once",
  twice: "One small plan with orders that are written twice, and nothing decided",
  confirm: "The same after new files: a deduction of before asks to be confirmed",
  stays: "With twice: the plan cannot be worked out again, so what was decided is taken back",
  theirs: "Somebody else's upload is worked out and waits for them to publish it",
  files: "New files of your own wait to be published, and four things in them look odd",
  talks: "There are chats with the assistant from before, and an answer that a colleague shared",
  ai_off: "The assistant has no key: it says that it is not there",
  ai_day: "The limit of the day is reached",
  ai_fails: "The provider does not answer",
  mine: "My upload is worked out and waits for me to publish it",
  nobefore: "There is no plan before this one, and nobody follows or wrote anything",
  between: "The plan before is still worked out, so nobody knows yet what changed",
  voice: "Questions to the assistant can be spoken",
  learning: "Nexus has read one plan, and no delivery has come yet",
  board: "My dashboard has cards already, and all slicers",
  nocopy: "The browser refuses to copy",
  alone: "The plan in use is the first one: there is none before it",
  long: "A plant with thousands of orders and long names",
  first: "Whoever is signed in was never here: the tour begins",
  news: "Whoever is signed in was here before the last release",
} as const;
export type Scene = keyof typeof SCENES;

/** What the real server said of these periods, whichever are asked for. Null: whole months from that of the files on. */
export const cutOf = (ask: URLSearchParams) => (ask.has("by") || ask.has("from") ? materialAnswers.cut[(ask.get("by") ?? "month") as keyof typeof materialAnswers.cut] : null);

/** A `fetch` that answers from a made-up plant. Each one has its own, and remembers what was written. */
export function pretend(...scenes: Scene[]): typeof fetch {
  const is = (s: Scene) => scenes.includes(s);
  const size = { only: is("one") ? "one" : is("empty") ? "none" : is("calm") ? "ready" : undefined } as const;
  const leftOut = new LeftOut(size);
  const team = new Team({ none: is("calm"), another: is("another"), me: is("reads") ? 3 : 1, all: !is("reads") });
  const twice = is("twice") || is("confirm") ? new Twice({ again: is("confirm"), fails: is("stays"), reads: is("reads"), another: is("another") }) : null;
  if (is("excluded")) {
    leftOut.byAnother({ code: "ZZ-0001", uom: "PC", why: "Left over from an old job", by: "Ann Planner", at: "2026-11-03T08:00:00Z" });
    leftOut.byAnother({ code: "FB-1660", uom: "PC", why: "Bought by the workshop itself", by: "Omar Planner", at: "2026-12-21T08:00:00Z" });
  }
  /** The plant as it is judged with the list. */
  const judge = (notes?: Plant["notes"]) => {
    const out = leftOut.codes();
    const plant = new Plant({ ...size, excluded: out });
    for (const [about, note] of notes ?? []) plant.notes.set(about, note);
    return { plant, stock: new Stockroom(plant), hands: new Hands(plant), excluded: [...out].filter((code) => MATERIALS.some((m) => m.code === code)).length };
  };
  const setUps = new MyReportsMade();
  const assistant = new Assistant(is("ai_off") ? "off" : is("ai_day") ? "day" : is("ai_fails") ? "fails" : "", is("another"), is("voice"), is("talks"), () => revision, () => boards.asked());
  let { plant, stock, hands, excluded } = judge();
  const marks = new Marks({ none: is("nobefore") || is("calm"), reads: is("reads"), pending: is("between") }, plant.list(12, 7).rows, stock.list(6));
  const replies = new Replies(() => plant, is("ai_fails"));
  /** Which writing of the plan it is, and when the next one is there: the worker needs a moment. */
  let written = 1;
  let judgedWith = leftOut.list().version;
  let due: number | null = null;
  const work = () => {
    if (due === null || Date.now() < due) return;
    ({ plant, stock, hands, excluded } = judge(plant.notes));
    due = null;
    judgedWith = leftOut.list().version;
    written++;
  };
  const user = { id: is("reads") ? 3 : 1, fullName: is("reads") ? "Rana Reader" : "Ann Planner", mustChange: false, mayPublish: !is("reads") };
  const rights: Right[] = is("reads") ? ["read", "tasks", ...(is("nofiles") ? [] : ["export" as const])] : ["read", "tasks", "export", "assistant", "reasons", "publish", "leave_out", "deduct", "tasks_all", "restore", "accounts", "activity"];
  const today = is("old") ? addDays(CUTOFF, 9) : TODAY;
  const began = Date.now();
  const shelf = new Shelf();
  const large = <T,>(said: T): T =>
    is("long") ? (JSON.parse(JSON.stringify(said), (k, v: unknown) => (k === "name" && typeof v === "string" ? `${v}, galvanised, with washer and spring ring to the drawing of the customer` : k === "orders" && typeof v === "number" ? v * 137 : v)) as T) : said;
  const own: Own = is("first") ? {} : is("news") ? { tour: 1 } : { tour: 1, news: "9999" }; // later than every release
  const boards = new Boards(is("board"), is("calm"));
  let ring: Ring = { places: [], macros: [], version: 0 };
  let signedIn = true;
  let revision = 7;
  let lists = 0;
  let refused = false;

  const batch: Batch = {
    id: 3, state: "published", cutoff: CUTOFF, uploadedBy: "Ann Planner", uploadedAt: `${CUTOFF}T06:00:00Z`, publishedBy: "Ann Planner", publishedAt: `${CUTOFF}T06:05:00Z`, until: null, inUse: true, problems: [],
    summary: { orders: plant.orders.length, materials: MATERIALS.length, conditions: { short: 9, risk: 4, wait: 3, check: 3, enough: 6 }, findings: { incoming_differs: 1, no_components: 3, no_start: 1 }, against: null },
  };
  /** All that the server says of an upload to whoever did not make it. */
  const theirs: Batch = { id: 4, state: "ready", cutoff: CUTOFF, uploadedBy: "Omar Planner", uploadedAt: `${TODAY}T07:00:00Z`, publishedBy: null, publishedAt: null, until: `${TODAY}T08:00:00Z`, inUse: false, problems: [], summary: {} as Batch["summary"], mine: false };
  const mine: Batch = {
    ...batch, id: 5, state: "ready", cutoff: TODAY, uploadedAt: `${TODAY}T07:00:00Z`, publishedBy: null, publishedAt: null, until: `${TODAY}T08:00:00Z`, inUse: false,
    summary: { ...batch.summary, conditions: { short: 11, risk: 3, wait: 3, check: 2, enough: 6 }, against: { conditions: batch.summary.conditions, newlyShort: 3, noLongerShort: 1 } as Batch["summary"]["against"] },
    files: ["orders", "stock", "hold", "receipts", "reference"].map((role, i) => ({ role, name: `${role}.xlsx`, rows: i === 4 ? null : 120 * (i + 1), kept: i === 4 })),
  };
  const oddFiles = new OddFiles();
  const data = (): Data => ({ revision, today, staleAfter: 4, defaultMonths: 6, upload: is("theirs") ? theirs : is("mine") || is("files") ? { ...mine, mine: true } : null, published: is("noplan") ? [] : [{ ...batch, summary: { ...batch.summary, materials: MATERIALS.length - excluded } }], working: true, written, judging: due === null ? "ready" : "pending", judgedWith, excluded });

  const who = () => ({ csrf: "made", rights: signedIn ? rights : [], own: signedIn ? own : null, user: signedIn ? user : null });

  /** What was asked, and the answer: a status with a body. */
  const answer = (path: string, ask: URLSearchParams, body: Record<string, unknown>, seen?: string): [number, unknown] => {
    work();
    const say = (status: number, code: string, message: string, more = {}): [number, unknown] => [status, { code, message, ...more }];
    /** In the words of the server. */
    const refuse = (what: keyof typeof answers.refusals): [number, unknown] => [answers.refusals[what].status, answers.refusals[what].body];
    const count = Number(ask.get("months") ?? 6);
    const months: Months = ask.has("from") ? rangeOf(ask.get("from")!, count) : count;
    if (path === "/api/me/own") {
      for (const [name, value] of Object.entries(body.own as Own)) if (value === null) delete own[name]; else own[name] = value;
      return [200, { kept: Object.keys(body.own as Own).length }];
    }
    if (path === "/api/me") return [200, who()];
    if (path === "/api/start") return [200, { me: who(), data: signedIn ? (twice?.answer("/api/data", ask, body, seen) ?? [200, data()])[1] : null, views: signedIn ? shelf.all() : null }];
    if (path === "/api/sign-in" || path === "/api/sign-out") return (signedIn = path === "/api/sign-in"), [200, who()];
    const looks = is("reads") && path === "/api/ai/look" ? null : setUps.answer(path, body);
    if (looks) return looks;
    if (path.startsWith("/api/ai")) {
      if (is("failed") && path === "/api/ai/settings") return say(500, "fault", "Nexus could not do that. Try again.");
      return is("reads") ? refuse("not_allowed") : (assistant.answer(path, ask, body) ?? say(404, "missing", "There is no made-up answer for this."));
    }
    if (is("failed") && path === "/api/pairs") return say(500, "fault", "Nexus could not do that. Try again.");
    if (/^\/api\/(accounts|activity|faults|people|tasks|notices|me\/)/.test(path)) {
      if (is("failed")) return say(500, "fault", "Nexus could not do that. Try again. If it happens again, tell a Super Admin this number: E-3.");
      const all = path === "/api/people" || path.startsWith("/api/tasks") || path.startsWith("/api/notices") || path.startsWith("/api/me/") || (path === "/api/faults" && "page" in body);
      return is("reads") && !all ? refuse("not_allowed") : (team.answer(path, ask, body) ?? say(404, "missing", "There is no made-up answer for this."));
    }
    const small = twice?.answer(path, ask, body, seen);
    if (small) return small;
    if (path === "/api/data") return [200, data()];
    if (path.startsWith("/api/uploads/5/odd")) return oddFiles.answer(body);
    if (path === "/api/revision") return [200, { revision, today, ...(ask.has("team") && { tasks: team.glance() }), steps: is("never") ? "never" : is("pending") ? "pending" : "ready", written, judging: due === null ? "ready" : "pending" }];
    if (path === "/api/rules") return is("failed") ? say(500, "fault", "Nexus could not do that. Try again.") : [200, answers.rules];
    if (path === "/api/findings") return [200, { total: 0, rows: [] }];

    if (path === "/api/ring") {
      const { places, macros, version } = body as Partial<Ring>;
      if (version === undefined) return [200, ring];
      if (version !== ring.version) return say(409, "changed", "Your ring was changed in another window, so nothing was saved. You see it as it is now.", { ring });
      return [200, (ring = { places: places!, macros: macros!, version: version + 1 })];
    }
    if (path.startsWith("/api/dashboard")) return is("failed") ? say(500, "fault", "Nexus could not do that. Try again.") : boards.answer(path, body, plant, body.from ? rangeOf(body.from as string, body.months as number) : ((body.months as number | undefined) ?? 6), revision);
    if (path.startsWith("/api/views")) return shelf.answer(path, ask.get("page"), body);

    if (path.startsWith("/api/excluded") && !path.endsWith(".xlsx")) {
      if (is("failed")) return say(500, "fault", "Nexus could not do that. Try again.");
      if (path === "/api/excluded" && !("codes" in body)) return [200, leftOut.list()];
      if (is("reads")) return leftOut.refuse("not_allowed");
      if (path === "/api/excluded/find") return leftOut.find(ask.get("text") ?? "", ask.get("category") ?? "");
      const codes = body.codes as Key[];
      if (path === "/api/excluded/look") return due === null ? leftOut.look(codes) : refuse("steps_pending");
      if (is("another") && !refused) {
        refused = true;
        leftOut.byAnother({ code: "GN-0080", uom: "M", why: "Always in the store", by: "Omar Planner", at: `${TODAY}T09:00:00Z` });
      }
      const done = path === "/api/excluded" ? leftOut.exclude(codes, String(body.why), Number(body.version), user.fullName) : leftOut.back(codes, Number(body.version));
      if (done[0] === 200) due = Date.now() + 1000;
      return done;
    }

    // Everything from here on speaks of one plan.
    const said = Number(ask.get("revision") ?? body.revision ?? revision);
    if (is("stale") && ++lists === 3) revision++;
    if (said !== revision) return refuse("stale");
    if (seen !== undefined && Number(seen) !== written) return refuse("stale");
    if (path.endsWith(".xlsx")) {
      const of = /^\/api\/reports\/(\w+)\.xlsx$/.exec(path)?.[1];
      if (of) shelf.taken[`report-${of}`] = `${TODAY}T10:00:00Z`;
      return [200, body];
    }
    const beside = marks.answer(path, ask, body, revision, () => plant.list(12, revision).rows, (m) => stock.list(m));
    if (beside) return beside;
    if (path.startsWith("/api/replies") || path.startsWith("/api/promises")) return replies.answer(path, ask, body, revision) ?? say(404, "missing", "There is no made-up answer for this.");
    if (path === "/api/pairs") return [200, { revision, toLook: 0, rows: [] }];
    const n = Number(path.split("/").at(-1));
    const nearer = /^\/api\/materials\/(\d+)\/near$/.exec(path);
    if (nearer) {
      const by = ask.get("by") as By;
      return ((of) => (of ? [200, { revision, by, months: of }] : say(404, "gone", "This material is not in the plan.")))(stock.near(Number(nearer[1]), `${ask.get("from") ?? CUTOFF.slice(0, 7)}-01`, count, by)) as [number, unknown];
    }
    // By week, or from a later month on, it says what the real one did of a smaller plan: the plant does not know days.
    const cut = path.startsWith("/api/materials") && !path.endsWith("/idle") ? cutOf(ask) : null;
    if (cut) return path === "/api/materials" ? [200, { ...cut.list, revision }] : ((m) => (m ? [200, m] : say(404, "gone", "This material is not in the plan.")))(cut.detail.find((d) => d.n === n)) as [number, unknown];
    if (path === "/api/materials") return [200, { revision, months: monthsFrom(months), rows: stock.list(count).filter((r) => !ask.has("key") || keyOf(r) === ask.get("key")) }];
    if (/^\/api\/materials\/\d+$/.test(path)) return ((m) => (m ? [200, m] : say(404, "gone", "This material is not in the plan.")))(stock.detail(n, count)) as [number, unknown];
    if (path === "/api/shortages") return [200, { revision, months: monthsFrom(months), ...stock.shortages(count) }];

    const skip = ask.has("from") ? monthsAfter(CUTOFF).findIndex((m) => m.startsWith(ask.get("from")!)) : 0;
    if (skip < 0 || skip + count > 12) return say(400, "bad_request", "This plan reaches from Dec 2026 to Nov 2027. Choose months of these.");
    if (is("pending") && Date.now() - began < 10_000) return refuse("steps_pending");
    if (is("never")) return refuse("steps_never");
    if (is("failed")) return say(500, "fault", "Nexus could not do that. Try again.");
    if (path === "/api/materials/idle") return [200, { revision, ...stock.idle(ask.get("q") ?? "") }];
    if (path === "/api/orders") return [200, ((list) => (ask.has("ref") ? { ...list, rows: list.rows.filter((r) => r.ref === ask.get("ref")) } : list))(plant.list(months, revision, ask.get("material") ?? ""))];
    if (path === "/api/orders/arrivals") return [200, { revision, rows: plant.arrivals() }];
    if (/^\/api\/orders\/\d+$/.test(path)) return ((o) => (o ? [200, o] : refuse("goneOrder")))(plant.one(n, revision)) as [number, unknown];
    const map = /^\/api\/orders\/(\d+)\/map$/.exec(path);
    if (map) return ((o) => (o ? [200, o] : refuse("goneOrder")))(plant.map(Number(map[1]), revision)) as [number, unknown];
    const letGo = /^\/api\/orders\/(\d+)\/let-go$/.exec(path);
    if (letGo) return ((a) => (a ? [200, a] : refuse("goneOrder")))(hands.letGo(Number(letGo[1]), revision)) as [number, unknown];
    const from = /^\/api\/orders\/(\d+)\/from\/(\d+)$/.exec(path);
    if (from) return hands.from(Number(from[1]), Number(from[2]), ask.get("material") ?? "", ask.get("qty") ?? "", revision);
    const saves = /^\/api\/orders\/(\d+)\/rescue$/.exec(path);
    if (saves) return ((a) => (a ? [200, a] : refuse("goneOrder")))(rescue(plant, hands, Number(saves[1]), revision)) as [number, unknown];
    if (path === "/api/find") return [200, found(plant, stock, ask.get("q") ?? "", revision)];
    // What the real server said of another plan, for the reports show what a page has and work nothing out.
    if (path === "/api/reports") return [200, { ...answers.reports, revision }];
    const report = /^\/api\/reports\/(\w+)$/.exec(path);
    if (report) return ((r?: Packed) => (r ? [200, { ...(r.long ? part(r, ask, is("parts") ? 10 : r.long.size) : r), revision }] : say(404, "gone", "There is no such report.")))((report[1] === "hold" && (answers.holdAt as Record<string, Packed>)[ask.get("end") ?? ""]) || (answers.report as Record<string, Packed>)[report[1]!]) as [number, unknown];
    if (path === "/api/shortages/plans") return [200, large(plansFrom(plant, stock, count, revision, is("alone")))];
    if (path === "/api/shortages/plans/material") {
      const found = materialFrom(plansFrom(plant, stock, count, revision, is("alone")), stock, ask.get("code") ?? "", ask.get("uom") ?? "");
      return found ? [200, found] : say(404, "unknown", "No plan that is kept asks for this material.");
    }
    if (path === "/api/overview") return [200, large(plant.overview(months, revision, ask.get("critical") === "all" ? Infinity : 10, stock.below(skip, months === 1 ? 3 : count)))];
    if (path === "/api/overview/board") return [200, boardOf(plant, months, skip, revision)];
    if (path === "/api/overview/orders") return ((rows) => [200, { revision, rows: (ask.get("n") ?? "").split(",").flatMap((one) => rows.get(Number(one)) ?? []) }])(new Map(plant.list(12, revision).rows.map((r) => [r.n, r]))) as [number, unknown];
    if (path === "/api/overview/weeks") return [200, weeksIn(stock, months, skip, revision, ask.get("near") ?? "", plant)];
    if (path === "/api/overview/week") return [200, weekOf(stock, months, skip, revision, Number(ask.get("at")), ask.get("near") ?? "")];
    if (path === "/api/morning") return [200, plant.morning(revision)];
    if (path === "/api/likely") return [200, likely(plant, revision, !is("learning"))];
    if (path === "/api/buying") return [200, plant.buying(months)];
    if (path === "/api/buying/call") return [200, { calls: plant.buying(months).calls.filter((c) => c.key === ask.get("key")) }];
    if (path === "/api/buying/supplier") return ((s) => (s ? [200, s] : refuse("goneSupplier")))(plant.supplier(ask.get("key") ?? "", months)) as [number, unknown];
    if (/^\/api\/buying\/material\/\d+$/.test(path)) return ((m) => (m ? [200, m] : refuse("goneToBuy")))(plant.bought(n, months)) as [number, unknown];

    if (path.startsWith("/api/notes/")) {
      if (is("reads")) return refuse("not_allowed");
      const reasons = path === "/api/notes/reasons";
      const of = (reasons ? body.orders : [{ ref: body.supplier, version: body.version }]) as { ref: string; version: number }[];
      if (is("changed") && !refused) {
        refused = true;
        plant.note(of[0]!.ref, reasons ? "started" : "", "", "Omar Planner");
      }
      const known = reasons ? plant.list(12, revision).rows.map((r) => r.ref) : plant.buying(12).calls.map((c) => c.key);
      const unknown = of.filter((o) => !known.includes(o.ref)).map((o) => o.ref);
      if (unknown.length) return reasons ? say(404, "gone", `${unknown.join(", ")} ${unknown.length > 1 ? "are" : "is"} not in the plan in use, so nothing was written.`) : refuse("goneMark");
      if (body.choice === "other" && !body.words) return say(400, "words", "Write the reason in your own words.");
      const now = of.map((o): There & { was: number } => ({ was: o.version, ...(plant.notes.get(o.ref) ?? { about: o.ref, choice: "", words: "", by: "", at: null, version: 0 }) }));
      const others = now.filter((o) => o.version !== o.was).map(({ about, choice, words, by, at, version }): There => ({ about, choice, words, by, at, version }));
      if (others.length) {
        const what = others.length > 1 ? `reasons of ${others.map((o) => o.about).join(", ")}` : `reason of ${others[0]!.about}`;
        const message = `The ${what} changed after this page read ${others.length > 1 ? "them" : "it"}, so nothing was written. Look at what stands there now.`;
        return say(409, "changed", reasons ? message : answers.refusals.changedMark.body.message, { notes: others });
      }
      const notes = of.map((o) => plant.note(o.ref, reasons ? (body.choice as Reason) : "", String(body.words ?? ""), user.fullName));
      return [200, { notes }];
    }
    return say(404, "missing", "There is no made-up answer for this.");
  };

  return async (input, init) => {
    const url = new URL(String(input), "http://made");
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : init?.body instanceof FormData ? Object.fromEntries(init.body) : {};
    if (is("slow")) await new Promise((r) => setTimeout(r, 2000));
    const [status, said] = answer(url.pathname, url.searchParams, body, (init?.headers as Record<string, string> | undefined)?.["Nexus-Written"]);
    // A file holds what was asked for, in place of an Excel sheet.
    const file = status === 200 && url.pathname.endsWith(".xlsx");
    return new Response(JSON.stringify(said), { status, headers: file ? { "Content-Disposition": `attachment; filename="Made up ${url.pathname.split("/").at(-1)}"` } : {} });
  };
}
