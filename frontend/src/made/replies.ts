/** The replies of suppliers in the made-up plant. What the AI reads here stands in the test words below; the real reading is `backend/ahead/reading.py`. */
import type { Effect, FoundLine, PromisedDay, Promises, Reply, Row } from "../api/reply";
import { TODAY, usableOn, type Plant } from "./plant";

const ANN = "Ann Planner";
/** Read at the third question, as if it took a while. */
const TURNS = 2;

export class Replies {
  private readonly there = new Map<string, { reply: Reply; found: FoundLine[]; asked: number }>();
  private promises: PromisedDay[] = [];

  constructor(private readonly plant: () => Plant, /** The AI refuses to read. */ private readonly refuses = false) {}

  answer(path: string, ask: URLSearchParams, body: Record<string, unknown>, revision: number): [number, unknown] | null {
    if (path === "/api/promises") return [200, this.of(ask.get("supplier") ?? "")];
    if (path === "/api/promises/back") {
      this.promises = this.promises.filter((p) => p.id !== body.id);
      return [200, { id: body.id }];
    }
    if (path === "/api/replies") {
      const key = String(body.key);
      const file = body.file as File | undefined;
      const said = this.words(String(body.supplier), String(body.text ?? ""));
      if (!this.there.has(key)) this.there.set(key, { asked: 0, found: said.found, reply: { key, supplier: String(body.supplier), by: ANN, at: `${TODAY}T07:04:00Z`, source: file?.name ?? "", leftOut: [], older: false, pieces: said.pieces, state: "waiting", why: "", found: [], kept: null } });
      return [200, this.there.get(key)!.reply];
    }
    const [, key, act] = /^\/api\/replies\/([\w-]+)(?:\/(\w+))?$/.exec(path) ?? [];
    if (!key) return null;
    const one = this.there.get(key);
    if (!one) return [404, { code: "gone", message: "This reply is not there any more. What was kept of it stands beside the deliveries." }];
    const { reply } = one;
    if (!act) {
      if (reply.state !== "failed" && ++one.asked >= TURNS && reply.state !== "done") {
        reply.state = this.refuses ? "failed" : "done";
        reply.why = this.refuses ? "declined" : "";
        reply.found = this.refuses ? [] : one.found;
      }
      return [200, { ...reply }];
    }
    const rows = body.rows as Row[];
    for (const r of rows) if (r.qty > reply.found[r.n]!.open) return [400, { code: "row", message: `${reply.found[r.n]!.code}: together this is more than the ${reply.found[r.n]!.open} ${reply.found[r.n]!.uom} that are open.` }];
    if (act === "effect") return [200, this.effect(reply, rows, revision)];
    if (reply.kept) return [409, { code: "changed", message: "Somebody else kept the promises of this reply meanwhile." }];
    reply.kept = { by: ANN, at: `${TODAY}T07:12:00Z` };
    for (const { n, qty, day } of rows) {
      const f = reply.found[n]!;
      f.kept = { qty, day };
      this.promises.push({ id: this.promises.length + 1, delivery: f.delivery, po: f.po, transfer: f.transfer, code: f.code, uom: f.uom, name: f.name, qty, day, words: f.sentences.map((s) => reply.pieces[s - 1]).join(" "), by: ANN, at: reply.kept.at, passed: day < TODAY });
    }
    return [200, { ...reply, count: rows.length }];
  }

  private of(supplier: string): Promises {
    const deliveries = this.plant().supplier(supplier, 12)?.deliveries ?? [];
    return {
      promises: this.promises.filter((p) => deliveries.some((d) => `${d.po || d.transfer}|${d.material}|${d.uom}` === p.delivery)),
      replies: [...this.there.values()].filter((x) => x.reply.supplier === supplier).map(({ reply: r }) => ({ key: r.key, by: r.by, at: r.at, state: r.state, kept: !!r.kept })).reverse(),
    };
  }

  /** The first delivery comes in two parts, the second whole on a day that can be read as two, the third has no day. */
  private words(supplier: string, text: string): { pieces: string[]; found: FoundLine[] } {
    const [a, b, c] = this.plant().supplier(supplier, 12)?.deliveries ?? [];
    const line = (d: NonNullable<typeof a>, more: Partial<FoundLine> & Pick<FoundLine, "sentences">): FoundLine => ({
      delivery: `${d.po || d.transfer}|${d.material}|${d.uom}`, po: d.po, transfer: d.transfer, code: d.material, uom: d.uom, name: d.name, open: d.open, due: d.due, says: "arrives", qty: d.open, day: null, either: [], doubt: "", ...more,
    });
    const half = a ? Math.round(a.open * 60) / 100 : 0;
    const before = text.trim() ? text.split("\n").map((x) => x.trim()).filter(Boolean) : ["Dear Ann,", "Regarding your open orders:"];
    const at = before.length;
    const pieces = [
      ...before,
      ...(a ? [`${a.po}: the first ${half} ${a.uom} left our mill today and will be with you on 4 January.`, "The balance follows on 22 January."] : []),
      ...(b ? [`${b.po}, ${b.name}: all of it arrives on 5/2/2027.`] : []),
      ...(c ? [`For ${c.material} we are still waiting for our own supplier and will come back to you next week.`] : []),
      "Best regards,",
      "Sales office",
    ];
    return {
      pieces,
      found: [
        ...(a ? [line(a, { sentences: [at + 1], qty: half, day: "2027-01-04" }), line(a, { sentences: [at + 2], qty: Math.round((a.open - half) * 100) / 100, day: "2027-01-22" })] : []),
        ...(b ? [line(b, { sentences: [at + 3], either: ["2027-02-05", "2027-05-02"], doubt: "two" })] : []),
        ...(c ? [line(c, { sentences: [at + 4], says: "later" })] : []),
      ],
    };
  }

  private effect(reply: Reply, rows: Row[], revision: number): Effect {
    const last = new Map<string, string>();
    for (const { n, day } of rows) ((code) => last.set(code, [last.get(code) ?? "", day].sort().at(-1)!))(reply.found[n]!.code);
    const waits = this.plant().supplier(reply.supplier, 12)?.orders ?? [];
    const gets: Effect["gets"] = [];
    let still = 0;
    for (const o of waits) {
      const one = this.plant().one(o.n, revision)!;
      const mine = one.todo.filter((t) => t.key === reply.supplier).map((t) => t.material);
      if (o.also.length || !mine.every((m) => last.has(m)) || !o.start) {
        still++;
        continue;
      }
      const ready = usableOn(mine.map((m) => last.get(m)!).sort().at(-1)!);
      gets.push({ n: o.n, ref: o.ref, sec: o.sec, product: one.order.product, start: o.start, ready, onTime: ready <= o.start, waited: mine.sort() });
    }
    return { revision, gets, still, earlier: 0, later: 0 };
  }
}
