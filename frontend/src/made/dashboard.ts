/**
 * My dashboard on the made-up plant (T132). It speaks as team/dashboards.py and ai/cards.py do, of the rows that the
 * plant's other pages have: a card counts what they list, and a slicer leaves the same rows out.
 */
import type { Cell, Head, Kept, Mine, Shown, Theirs } from "../api/dashboard";
import type { By } from "../api/materials";
import { add, ROWS_MOST, SLICERS, type Card, type Slicer, type Stands } from "../dashboard";
import { asked as saidIn, monthsAfter, rangeOf, type Months } from "../range";
import { GROUP } from "../words";
import { HELD, STATE } from "../words/orders";
import { boardOf } from "./board";
import type { Plant } from "./plant";
import { spansIn } from "./stock";

type Said = [status: number, body: unknown];
type Line = Record<string, Cell | string[]>;
interface Asked {
  query: { table: string; where: [string, string, string[]][]; by: string[]; measures: [string, string][]; show: string[]; sort: string; down: boolean; limit: number };
  labels: string;
  values: string[];
  split: string;
}
const ask = (table: string, more: Partial<Asked["query"]>, labels = "", values: string[] = [], split = ""): Asked => ({ query: { table, where: [], by: [], measures: [], show: [], sort: "", down: true, limit: 0, ...more }, labels, values, split });
const COUNT: [string, string][] = [["count", ""]];
const state = (s: "ready" | "short"): Partial<Asked["query"]> => ({ where: [["state", "is", [STATE[s].label]]], measures: COUNT });
/** `READY` of ai/cards.py. */
const READY: Record<string, Asked> = {
  ready: ask("readiness", state("ready"), "", ["count"]),
  short: ask("readiness", state("short"), "", ["count"]),
  late_lines: ask("late", { measures: [...COUNT, ["different", "supplier"]] }, "", ["count", "different_supplier"]),
  starts: ask("readiness", { by: ["month", "state"], measures: COUNT }, "month", ["count"], "state"),
  late: ask("late", { by: ["supplier"], measures: COUNT, sort: "count", limit: 8 }, "supplier", ["count"]),
  groups: ask("readiness", { by: ["group"], measures: COUNT, sort: "count" }, "group", ["count"]),
  waits: ask("waits", { show: ["ref", "state", "code", "name", "supplier", "start", "due"], sort: "start", down: false }),
  buy: ask("buy", { show: ["code", "name", "qty", "uom", "target", "orders", "supplier"], sort: "target", down: false }),
};
/** The page draws them itself. True: it is told which orders the slicers leave. */
const DRAWN: Record<string, boolean> = { flow: true, answers: true, todo: false, below: false, critical: false };

const HEAD: Record<string, [head: string, kind?: Head["kind"], names?: string, unit?: string]> = {
  ref: ["Order", "text", "O"], state: ["State"], group: ["Product group"], product: ["Product"], start: ["Start", "date"], month: ["Month of Start", "month"], sec: ["SEC item"],
  why: ["Why it waits"], code: ["Material", "text", "M"], name: ["Description"], supplier: ["Supplier", "text", "S"], qty: ["Buy", "number"], uom: ["Unit"],
  due: ["Delivery due", "date"], target: ["Arrive by", "date"], orders: ["Orders", "number", "", "orders"], count: ["Rows", "number"], days: ["Days late", "number", "", "days"], po: ["Purchase order"],
};
const headOf = (id: string): Head => {
  const [head, kind = "text", names = "", unit = ""] = HEAD[id] ?? (id.startsWith("different_") ? ["Different supplier", "number"] : [id]);
  return { id, head, kind, names, unit };
};
const NOUN: Record<string, [string, string]> = { readiness: ["order", "orders"], waits: ["line", "lines"], late: ["delivery line", "delivery lines"], buy: ["material", "materials"] };
const noun = (table: string) => NOUN[table]![1][0]!.toUpperCase() + NOUN[table]![1].slice(1);
const LOOK: Record<string, string> = Object.fromEntries((Object.keys(STATE) as (keyof typeof STATE)[]).map((s) => [STATE[s].label, { data: "check", short: "less", late: "unsure", covered: "ahead", ready: "good", none: "rest" }[s]]));
/** From covered to not covered, as the server stacks them. */
const PARTS = (["ready", "covered", "late", "short", "data", "none"] as const).map((s) => STATE[s].label);
const WHY = { buy: "Not ordered", confirm: "Late, new date needed", advance: "Comes too late", check: "Check in Odoo", start: "A part starts after it" } as const;

interface LookedAt { cards: Pick<Card, "of" | "kind">[]; slicers?: Partial<Record<Slicer, string[]>>; over?: Slicer[]; brief?: boolean; materials?: number; near?: { from: string; months: number; by: By } }
/** Rows of a list that is only pictured (backend/ai/cards.py). */
const BRIEF = 4;

export class Boards {
  private kept: Kept = { rows: [], slicers: [], version: 0 };
  private past: Stands[] = [];
  private shownTo: number[] = [];
  /** Whoever shows theirs. */
  private readonly others: Theirs[] = [
    {
      by: { id: 2, fullName: "Omar Planner" }, version: 3, slicers: ["group"],
      rows: [
        { high: 136, cards: [{ id: "o1", of: "late_lines", kind: "figure", title: "", span: 6 }, { id: "o2", of: "short", kind: "figure", title: "", span: 6 }] },
        { high: 320, cards: [{ id: "o3", of: "late", kind: "lying", title: "", span: 7 }, { id: "o4", of: "todo", kind: "bars", title: "", span: 5 }] },
        { high: 340, cards: [{ id: "o5", of: "buy", kind: "list", title: "", span: 12 }] },
        { high: 620, cards: [{ id: "o6", of: "flow", kind: "flow", title: "", span: 12 }] },
      ],
    },
  ];

  constructor(full = false, private readonly alone = false) {
    if (!full) return;
    this.kept = {
      version: 1, slicers: [...SLICERS],
      rows: [
        { high: 136, cards: (["ready", "short", "late_lines"] as const).map((of) => ({ id: of, of, kind: "figure", title: "", span: 4 })) },
        { high: 330, cards: [{ id: "starts", of: "starts", kind: "stacked", title: "", span: 7 }, { id: "late", of: "late", kind: "lying", title: "", span: 5 }] },
        { high: 330, cards: [{ id: "groups", of: "groups", kind: "ring", title: "", span: 5 }, { id: "below", of: "below", kind: "area", title: "", span: 7 }] },
        { high: 360, cards: [{ id: "waits", of: ask("waits", { where: [["due", "known", []]], show: ["ref", "code", "supplier", "due"], sort: "due", down: false }), kind: "list", title: "Late orders and their deliveries", span: 12 }] },
      ],
    };
  }

  answer(path: string, body: Record<string, unknown>, plant: Plant, months: Months, revision: number): Said {
    if (path === "/api/dashboard/look") return [200, this.look(body as unknown as LookedAt, plant, months, revision)];
    if (path === "/api/dashboard/show") {
      if (!this.kept.rows.length && (body.who as number[]).some((x) => !this.shownTo.includes(x))) return [400, { code: "empty", message: "There is nothing on your dashboard yet to show." }];
      return this.held(body, () => { this.shownTo = (body.who as number[]).toSorted((a, b) => a - b); this.kept = { ...this.kept, version: this.kept.version + 1 }; });
    }
    if (path === "/api/dashboard" && Array.isArray(body.rows) && body.rows.length > ROWS_MOST) return [400, { code: "too_many", message: `A dashboard holds 24 cards in ${ROWS_MOST} rows at most. Take one off first.` }];
    if (path === "/api/dashboard") return "version" in body ? this.held(body, () => { this.kept = { rows: body.rows as Kept["rows"], slicers: body.slicers as Slicer[], version: this.kept.version + 1 }; this.past = []; }) : [200, this.mine()];
    const there = !this.alone && this.others.find((x) => path === `/api/dashboard/${x.by.id}`);
    return there ? [200, there] : [404, { code: "gone", message: "This dashboard is not shown to you, or not any more." }];
  }
  /** Ask AI put a card there. */
  asked() {
    this.past = [...this.past, { rows: this.kept.rows, slicers: this.kept.slicers }];
    this.kept = { ...this.kept, version: this.kept.version + 1, rows: add(this.kept.rows, { id: crypto.randomUUID().slice(0, 8), of: "late", kind: "lying", title: "" }) };
  }
  private mine = (): Mine => ({ ...this.kept, past: this.past, shownTo: this.shownTo, others: this.alone ? [] : this.others.map((x) => x.by) });
  private held({ version }: Record<string, unknown>, change: () => void): Said {
    if (version !== this.kept.version) return [409, { code: "changed", message: "Your dashboard was changed in another window, so nothing was saved. You see it as it is now.", dashboard: this.mine() }];
    change();
    return [200, this.mine()];
  }

  // ------------------------------------------------------------------ the figures

  private look({ cards, slicers = {}, over = [], brief, materials, near }: LookedAt, plant: Plant, months: Months, revision: number) {
    const { from } = saidIn(months);
    const tables = tablesOf(plant, months, !materials ? months : from ? rangeOf(from, materials) : materials);
    const picked = Object.entries(slicers).filter(([, v]) => v.length) as [Slicer, string[]][];
    const left = (rows: Line[]) => rows.filter((r) => picked.every(([by, v]) => !(`by_${by}` in r) || (r[`by_${by}`] as string[]).some((x) => v.includes(x))));
    const card = ({ of: name, kind }: Pick<Card, "of" | "kind">): Shown => {
      const missed = (rows: Line[]) => picked.map(([by]) => by).filter((by) => !(`by_${by}` in (rows[0] ?? {})));
      if (typeof name === "string" && name in DRAWN) return DRAWN[name] ? { orders: picked.length ? left(tables.readiness!).map((r) => r.n as number) : null } : { notBy: picked.map(([by]) => by) };
      const asked = typeof name === "string" ? READY[name] : (name as Asked);
      if (!asked) return { refused: "This card is not in this version of Nexus." };
      const { query } = asked;
      const all = left(tables[query.table]!);
      const rows = all.filter((r) => query.where.every(([f, op, v]) => (op === "is" ? v.includes(String(r[f])) : r[f] !== null)));
      const said = { notBy: missed(tables[query.table]!), table: query.table, noun: NOUN[query.table] };
      const about = query.where.map(([f, op, v]) => `${headOf(f).head} ${op === "is" ? `is ${v.join(" or ")}` : "is known"}`).join(", ");
      if (kind === "figure") {
        const trend = name === "ready" && !picked.length ? { trend: boardOf(plant, months, 0, revision).plans.map((p) => ({ cutoff: p.cutoff, value: Object.values(p.ready).reduce((a, b) => a + b, 0) })) } : {};
        const beside = asked.values.slice(1).map((v) => ({ head: headOf(v).head, value: new Set(rows.map((r) => r[v.replace("different_", "")])).size, kind: "number" as const }));
        return { ...said, figure: { value: rows.length, kind: "number", unit: "", beside, about, ...(query.where.length && { of: all.length }), ...trend } };
      }
      const upTo = (a: Line, b: Line) => (query.down ? -1 : 1) * String(a[query.sort] ?? "9999").localeCompare(String(b[query.sort] ?? "9999"), "en", { numeric: true });
      if (kind === "list") return { ...said, columns: query.show.map(headOf), rows: rows.toSorted(upTo).slice(0, brief ? BRIEF : undefined).map((r) => query.show.map((f) => r[f] as Cell)), total: rows.length, about };
      if (!rows.length) return { ...said, empty: true };
      const of = (label: string) => rows.filter((r) => r[asked.labels] === label);
      let labels = [...new Set(rows.map((r) => r[asked.labels] as string))];
      if (asked.labels === "month") labels = [...labels.filter((l) => l.startsWith("Before")), ...plant.list(months, revision).months, ...labels.filter((l) => l === "Not known")];
      else labels = labels.toSorted((a, b) => of(b).length - of(a).length || a.localeCompare(b));
      const every = labels.length;
      labels = labels.slice(0, query.limit || undefined);
      const says = labels.length < every ? { cut: every } : asked.split ? { parts: true as const } : { whole: true as const };
      const parts = asked.split ? PARTS.filter((s) => rows.some((r) => r[asked.split] === s)) : ["count"];
      const count = (l: string, part: string) => of(l).filter((r) => !asked.split || r[asked.split] === part).length;
      const chart = { title: "", kind, unit: "", by: asked.labels, labels, labelKind: headOf(asked.labels).kind, series: parts.map((p) => ({ id: p, name: p === "count" ? noun(query.table) : p, look: (LOOK[p] ?? "") as "", values: labels.map((l) => count(l, p)) })), looks: null, about, ...says };
      if (!near || name !== "starts") return { ...said, chart };
      const spans = monthsAfter(`${near.from}-01`).slice(0, near.months).flatMap((m) => spansIn(m, near.by));
      const inside = (part: string, { first, last }: (typeof spans)[number]) => rows.filter((r) => r.state === part && typeof r.start === "string" && first <= r.start && r.start <= last).length;
      return { ...said, chart: { ...chart, labels: spans.map((s) => s.first), ends: spans.map((s) => s.last), labelKind: "date", series: chart.series.map((s) => ({ ...s, values: spans.map((x) => inside(s.name, x)) })) } };
    };
    const choices = choicesOf(tables);
    return { cards: cards.map(card), choices: Object.fromEntries(over.map((by) => [by, choices[by]])) };
  }
}

function tablesOf(plant: Plant, months: Months, materials: Months): Record<string, Line[]> {
  const { rows, months: every } = plant.list(months, 1);
  const { actions } = plant.buying(materials);
  const orders = rows.map((r): Line => {
    const early = !!r.start && r.start < every[0]!;
    const month = !r.start ? "Not known" : early ? `Before ${new Date(every[0]!).toLocaleString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" })}` : `${r.start.slice(0, 7)}-01`;
    const who = r.held.flatMap((h) => (h.kind === "check" || h.kind === "start" ? [] : [h.supplier || (h.kind === "buy" ? "Unassigned" : HELD.unnamed)]));
    return { n: r.n, ref: r.ref, state: STATE[r.status].label, group: r.group || GROUP.none, product: r.product, start: r.start, sec: r.sec, month, by_state: [STATE[r.status].label], by_group: [r.group || GROUP.none], by_month: [r.start?.slice(0, 7) ?? "none"], by_supplier: who };
  });
  const waits = orders.flatMap((o, i) =>
    rows[i]!.held.map((h): Line => {
      const supplier = h.kind === "check" || h.kind === "start" ? null : h.supplier || (h.kind === "buy" ? "Unassigned" : HELD.unnamed);
      return { ...o, why: WHY[h.kind], code: h.material || null, name: h.name || null, supplier, qty: h.qty, uom: h.uom || null, due: h.due, by_supplier: supplier ? [supplier] : [] };
    }),
  );
  const acts = (kind: string) => actions.filter((a) => a.action === kind).map((a): Line => ({ code: a.code, uom: a.uom, name: a.name, qty: a.qty, orders: a.orders, target: a.target, supplier: a.supplier ?? null, po: a.po, by_supplier: a.supplier ? [a.supplier] : [] }));
  return { readiness: orders, waits, late: acts("late"), buy: acts("purchase") };
}
function choicesOf(tables: Record<string, Line[]>): Record<Slicer, string[]> {
  const of = (by: Slicer, ...from: string[]) => [...new Set(from.flatMap((t) => tables[t]!.flatMap((r) => (r[`by_${by}`] as string[] | undefined) ?? [])))];
  const last = (word: string) => (a: string, b: string) => Number(a === word) - Number(b === word) || a.localeCompare(b);
  return { supplier: of("supplier", "waits", "late").toSorted(last("Unassigned")), group: of("group", "readiness").toSorted(last(GROUP.none)), state: Object.values(STATE).map((s) => s.label).filter((s) => of("state", "readiness").includes(s)), month: of("month", "readiness").toSorted(last("none")) };
}
