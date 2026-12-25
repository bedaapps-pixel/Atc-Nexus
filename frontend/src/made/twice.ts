/**
 * Needs that are written twice (T085 to T087), as the server tells of them: what it really said of one small plan before
 * anything was decided, while it was worked out again and after (pairs.ts). Every page then speaks of that plan.
 */
import type { Off, PairDetail, PairRow } from "../api/pairs";
import { boardFrom } from "./board";
import { pairAnswers } from "./pairs";
import type { EveryPage, PairPages } from "./shape";

type Said = [number, unknown];
const said = (r: { status: number; body: object }): Said => [r.status, r.body];
const nameOf = (p: { pair: readonly number[] }) => p.pair.join("/");

export class Twice {
  /** Which of the answers hold for every page: they change when the worker is done, and not with the yes. */
  private page: EveryPage = pairAnswers.open;
  private frame: PairPages;
  private pairs: PairDetail[];
  private revision: number;
  private written: number;
  private due: number | null = null;

  /** `again`: new files came after the deduction. `fails`: the worker cannot work the plan out again. */
  constructor(private readonly is: { again: boolean; fails: boolean; reads: boolean; another: boolean }) {
    this.frame = is.again ? pairAnswers.again : pairAnswers.open;
    this.pairs = [...this.frame.pair];
    ({ revision: this.revision, written: this.written } = this.frame.data);
  }
  private of = (from: PairPages, two: readonly number[]) => from.pair.find((p) => nameOf(p) === nameOf({ pair: two }))!;
  private put(next: PairDetail): Said {
    this.pairs = this.pairs.map((p) => (nameOf(p) === nameOf(next) ? next : p));
    return [200, next];
  }
  private work() {
    if (this.due === null || Date.now() < this.due) return;
    this.due = null;
    const [p] = this.pairs.filter((x) => x.work === "due");
    const [first] = this.frame.pair;
    if (this.is.fails) this.put({ ...(p!.decision === "off" ? this.of(this.frame, p!.pair) : { ...p!, decision: "off" }), work: "fail", version: p!.version + 1 });
    else {
      this.page = p!.decision === "off" ? pairAnswers.off : pairAnswers.open;
      this.put(p!.decision === "off" ? { ...p!, work: "" } : { ...first!, version: p!.version });
      this.revision++;
      this.written++;
    }
  }
  private rows(): PairRow[] {
    const names = Object.keys(pairAnswers.open.pairs.rows[0]!) as (keyof PairRow)[];
    const rows = this.pairs.map((p) => Object.fromEntries(names.map((k) => [k, p[k]])) as unknown as PairRow);
    return rows.toSorted((a, b) => Number(b.look) - Number(a.look));
  }
  private judging = () => (this.due === null ? "ready" : "due") as "ready" | "due";

  /** Null: it is about something else. */
  answer(path: string, ask: URLSearchParams, body: Record<string, unknown>, seen?: string): Said | null {
    this.work();
    const now = { revision: this.revision, written: this.written, judging: this.judging() };
    if (path === "/api/data") return [200, { ...this.frame.data, ...now, takenOff: this.page === pairAnswers.off ? pairAnswers.off.data.takenOff : undefined, published: this.frame.data.published }];
    if (path === "/api/revision") return [200, { ...now, today: this.frame.data.today, steps: "ready" }];
    if (!/^\/api\/(pairs|materials|shortages|orders|overview|buying)\b/.test(path) || path.endsWith(".xlsx")) return null;
    const about = Number(ask.get("revision") ?? body.revision);
    if (about !== this.revision || (seen !== undefined && Number(seen) !== this.written)) return [409, { code: "stale", message: "Another plan is in use now. Read the page again." }];

    if (path === "/api/pairs") return [200, { revision: this.revision, toLook: this.pairs.filter((p) => p.look).length, rows: this.rows() }];
    const one = /^\/api\/pairs\/(\d+)\/(\d+)$/.exec(path);
    if (one) return ((p) => (p ? [200, p] : [404, { code: "gone", message: "This pair is not in the plan." }]) as Said)(this.pairs.find((p) => nameOf(p) === `${one[1]}/${one[2]}`));
    if (path.startsWith("/api/pairs/")) return this.decide(path.split("/").at(-1)!, body);

    const { page } = this;
    const n = Number(path.split("/").at(-1));
    const whole = (what: object | undefined): Said => (what ? [200, { ...what, revision: this.revision }] : [404, { code: "gone", message: "It is not in the plan." }]);
    if (path === "/api/materials") return whole(page.materials);
    if (path === "/api/materials/idle") return whole({ total: 0, rows: [] });
    if (path.startsWith("/api/materials/")) return whole(page.material.find((m) => m.n === n));
    if (path === "/api/shortages") return whole(page.shortages);
    if (path === "/api/orders") return whole(page.orders);
    if (path.startsWith("/api/orders/")) return whole(page.order.find((o) => o.order.n === n));
    if (path === "/api/overview") return whole(page.overview);
    if (path === "/api/overview/board") return whole(boardFrom(page.orders.rows, page.buying.actions, page.overview.cutoff, page.overview.months.orders.length, 0, this.revision));
    if (path === "/api/buying") return whole(page.buying);
    if (path === "/api/buying/supplier") return whole(page.supplier[ask.get("key") ?? ""]);
    const bought = page.buying.actions.find((a) => a.action === "purchase" && a.n === n);
    return whole(bought && page.toBuy[`${bought.code}|${bought.uom}`]);
  }

  private decide(what: string, body: Record<string, unknown>): Said {
    const { refusals, look, due } = pairAnswers;
    if (this.is.reads) return said(refusals.not_allowed);
    const p = this.pairs.find((x) => nameOf(x) === nameOf({ pair: body.pair as number[] }))!;
    const off = body.off as Off[] | undefined;
    const most = new Map([...p.reduces.reservation, ...p.reduces.order].map((c) => [`${c.keep} ${c.reduce}`, c.most]));
    if (this.due !== null && what !== "both") return said(refusals.working);
    if (off?.some((o) => o.qty > (most.get(`${o.keep} ${o.reduce}`) ?? 0))) return said(refusals.had);
    if (what === "look") return [200, look];
    if (this.is.another && p.version === 0) this.put({ ...this.of(due, p.pair), decision: "both", work: "", off: [], by: "Omar Planner", version: 1 });
    const there = this.of({ ...this.frame, pair: this.pairs }, p.pair);
    if (body.version !== there.version) return [409, { ...refusals.changed.body, pair: there }];
    const by = { by: "Ann Planner", at: "2026-12-03T07:05:00Z", version: p.version + 1 };
    if (what === "both") return this.put({ ...p, ...by, decision: "both", work: "", look: false, again: false, before: null });
    if (what === "undo" && p.decision === "both") return this.put({ ...p, ...by, decision: "look", look: p.same > 0 });
    this.due = Date.now() + 1000;
    if (what === "undo") return this.put({ ...p, ...by, decision: "look", work: "due", look: false });
    const proof = String(body.proof);
    const [recorded] = due.pair;
    // The figures of every page are those with both taken off. The panel says what was really asked for.
    const taken = (code: string) => off!.reduce((sum, o) => sum + (p.reduces.reservation.some((c) => c.code === code && c.keep === o.keep) || p.reduces.order.some((c) => c.code === code && c.keep === o.keep) ? o.qty : 0), 0);
    const still = p.reduces.reservation.flatMap(({ code, uom, name, most }) => (most > taken(code) ? [{ code, uom, name, qty: most - taken(code) }] : []));
    return this.put({ ...recorded!, ...by, still, off: recorded!.off.flatMap((o) => (taken(o.code) ? [{ ...o, qty: taken(o.code), proof, by: by.by }] : [])) });
  }
}
