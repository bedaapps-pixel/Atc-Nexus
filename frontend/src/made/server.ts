/**
 * Answers in place of the server, for a page that is built or tested before its answers are there. Never in a release:
 * the build stops when something of this folder gets into it (vite.config.ts).
 */
import { addDays } from "hadi-ui";
import type { Batch, Data } from "../api/data";
import type { ActionKind, Condition, MaterialDetail, MaterialRow } from "../api/materials";
import type { Note, Reason } from "../api/orders";
import { CUTOFF, MATERIALS, MONTHS_FROM, Plant, TODAY, type Material } from "./plant";

/** What a page can meet, one or several at once: `?made=slow,reads` in the browser, `pretend("slow", "reads")` in a test. */
export const SCENES = {
  one: "One order that waits, so one row on every list",
  calm: "Every order is ready: nobody to call, nothing to buy",
  empty: "A plan without an open order",
  noplan: "No plan yet",
  old: "The files are nine days old",
  reads: "Whoever is signed in only reads",
  pending: "The steps are still worked out: 409 steps_pending, for ten seconds",
  never: "The steps of this plan cannot be worked out: 409 steps_never",
  stale: "Somebody publishes another plan after the first answers: 409 stale",
  changed: "Somebody else wrote a reason just before: 409 changed, once",
  failed: "The server fails at every list and panel",
  slow: "Every answer takes two seconds",
  nocopy: "The browser refuses to copy",
} as const;
export type Scene = keyof typeof SCENES;

const PER_MONTH = (from: string, i: number) => new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1 + i, 1)).toISOString().slice(0, 10);

/** A `fetch` that answers from a made-up plant. Each one has its own, and remembers what was written. */
export function pretend(...scenes: Scene[]): typeof fetch {
  const is = (s: Scene) => scenes.includes(s);
  const plant = new Plant({ only: is("one") ? "one" : is("empty") ? "none" : is("calm") ? "ready" : undefined });
  const user = { fullName: is("reads") ? "Rana Reader" : "Ann Planner", mustChange: false, mayPublish: !is("reads") };
  const today = is("old") ? addDays(CUTOFF, 9) : TODAY;
  const began = Date.now();
  let signedIn = true;
  let revision = 7;
  let lists = 0;
  let refused = false;

  const batch: Batch = {
    id: 3, state: "published", cutoff: CUTOFF, uploadedBy: "Ann Planner", uploadedAt: `${CUTOFF}T06:00:00Z`, publishedBy: "Ann Planner", publishedAt: `${CUTOFF}T06:05:00Z`, until: null, inUse: true, problems: [],
    summary: { orders: plant.orders.length, materials: MATERIALS.length, conditions: { short: 9, risk: 4, wait: 3, check: 3, enough: 6 }, findings: { incoming_differs: 1, no_components: 3, no_start: 1 }, against: null },
  };
  const data = (): Data => ({ revision, today, staleAfter: 4, defaultMonths: 6, upload: null, published: is("noplan") ? [] : [batch], working: true });

  const material = (m: Material, months: number): MaterialRow => {
    const row = plant.buying(months).buy.find((b) => b.n === m.n);
    const conditions: Condition[] = m.fault ? ["check"] : row ? ["short"] : m.held ? ["wait"] : ["enough"];
    const actions: { kind: ActionKind; qty: number | null }[] = m.fault ? [{ kind: "check", qty: null }] : [...(row ? [{ kind: "buy" as const, qty: row.qty }] : []), ...(row && m.held ? [{ kind: "hold" as const, qty: Math.min(m.held, row.qty) }] : [])];
    const from = row?.first && row.first > MONTHS_FROM ? `${row.first.slice(0, 7)}-01` : row ? MONTHS_FROM : null;
    return {
      n: m.n, code: m.code, uom: m.uom, name: m.name, category: "Raw Material", conditions, actions, shortFrom: from, waiting: row?.orders ?? 0, opening: m.fault ? null : 40,
      balances: Array.from({ length: months }, (_, i) => (m.fault ? null : from && PER_MONTH(MONTHS_FROM, i) >= from ? -row!.qty : 40)), hangs: Array.from({ length: months }, () => false),
    };
  };
  const detail = (m: Material, months: number): MaterialDetail => {
    const row = material(m, months);
    return {
      ...row, fault: m.fault === "incoming_differs" ? "" : m.fault, onHand: m.fault ? null : 40 + m.held, held: m.held, unread: 0, control: null, received: 0, lowest: row.balances.at(-1) ?? null, disputed: m.fault === "incoming_differs",
      months: row.balances.map((closing, i) => {
        const opening = i ? row.balances[i - 1]! : row.opening;
        return { first: PER_MONTH(MONTHS_FROM, i), opening, demand: closing === null || opening === null ? null : opening - closing, backlog: 0, incoming: 0, dated: 0, credit: 0, nextMonth: 0, gap: 0, closing, hangs: false };
      }),
      needs: [], laterNeeds: 0, receipts: [],
    };
  };

  /** What was asked, and the answer: a status with a body. */
  const answer = (path: string, ask: URLSearchParams, body: Record<string, unknown>): [number, unknown] => {
    const say = (status: number, code: string, message: string, more = {}): [number, unknown] => [status, { code, message, ...more }];
    const months = Number(ask.get("months") ?? 6);
    if (path === "/api/me") return [200, { csrf: "made", user: signedIn ? user : null }];
    if (path === "/api/sign-in" || path === "/api/sign-out") return (signedIn = path === "/api/sign-in"), [200, { csrf: "made", user: signedIn ? user : null }];
    if (path === "/api/data") return [200, data()];
    if (path === "/api/revision") return [200, { revision, today, steps: is("never") ? "never" : is("pending") ? "pending" : "ready" }];
    if (path === "/api/findings") return [200, { total: 0, rows: [] }];

    // Everything from here on speaks of one plan.
    const said = Number(ask.get("revision") ?? body.revision ?? revision);
    if (is("stale") && ++lists === 3) revision++;
    if (said !== revision) return say(409, "stale", "Another plan is in use by now.");
    if (path.endsWith(".xlsx")) return [200, body];
    const n = Number(path.split("/").at(-1));
    if (path === "/api/materials") return [200, { revision, months: Array.from({ length: months }, (_, i) => PER_MONTH(MONTHS_FROM, i)), rows: plant.orders.length ? MATERIALS.map((m) => material(m, months)) : [] }];
    if (/^\/api\/materials\/\d+$/.test(path)) return [200, detail(MATERIALS[n - 1]!, months)];

    if (is("pending") && Date.now() - began < 10_000) return say(409, "steps_pending", "What each order waits for is being worked out.");
    if (is("never")) return say(409, "steps_never", "What each order waits for cannot be worked out from the files of this plan.");
    if (is("failed")) return say(500, "fault", "Nexus could not do that. Try again.");
    const gone = (what: string) => say(404, "gone", `This ${what} is not in the plan in use.`);
    if (path === "/api/orders") return [200, plant.list(months, revision, ask.get("material") ?? "")];
    if (/^\/api\/orders\/\d+$/.test(path)) return ((o) => (o ? [200, o] : gone("order")))(plant.one(n)) as [number, unknown];
    if (path === "/api/today") return [200, plant.today(6)];
    if (path === "/api/buying") return [200, plant.buying(months)];
    if (path === "/api/buying/supplier") return ((s) => (s ? [200, s] : gone("supplier")))(plant.supplier(ask.get("key") ?? "", months)) as [number, unknown];
    if (/^\/api\/buying\/material\/\d+$/.test(path)) return ((m) => (m ? [200, m] : gone("material")))(plant.bought(n, months)) as [number, unknown];

    if (path.startsWith("/api/notes/")) {
      if (is("reads")) return say(403, "not_allowed", "Your account cannot change the plan.");
      const reasons = path === "/api/notes/reasons";
      const of = (reasons ? body.orders : [{ ref: body.supplier, version: body.version }]) as { ref: string; version: number }[];
      if (is("changed") && !refused) {
        refused = true;
        plant.note(of[0]!.ref, reasons ? "started" : "", "", "Omar Planner");
      }
      const other = of.map((o) => ({ ...o, now: plant.notes.get(o.ref) })).find((o) => (o.now?.version ?? 0) !== o.version);
      if (other) return say(409, "changed", `${other.now?.by ?? "Somebody"} changed ${other.ref} meanwhile. Nothing was written.`, { note: other.now });
      const notes: Note[] = of.map((o) => plant.note(o.ref, reasons ? (body.choice as Reason) : "", String(body.words ?? ""), user.fullName));
      return [200, { notes }];
    }
    return say(404, "missing", "There is no made-up answer for this.");
  };

  return async (input, init) => {
    const url = new URL(String(input), "http://made");
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    if (is("slow")) await new Promise((r) => setTimeout(r, 2000));
    const [status, said] = answer(url.pathname, url.searchParams, body);
    // A file holds what was asked for, in place of an Excel sheet.
    const file = status === 200 && url.pathname.endsWith(".xlsx");
    return new Response(JSON.stringify(said), { status, headers: file ? { "Content-Disposition": `attachment; filename="Made up ${url.pathname.split("/").at(-1)}"` } : {} });
  };
}
