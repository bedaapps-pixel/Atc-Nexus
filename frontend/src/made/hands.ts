/**
 * If material changed hands, in the made-up plant (T065). Who has what is read from the orders of the plant; how it is
 * worked out is `backend/engine/hands.py` and none of this file. answers.test.ts holds it against moves.ts.
 */
import type { Change, LetGo, Move, Stand, WaitsFor } from "../api/hands";
import type { OrderDetail, OrderRow } from "../api/orders";
import { quantity } from "../quantity";
import { CUTOFF, MATERIALS, round, type Plant } from "./plant";

type Said = [number, unknown];
const refused = (code: string, message: string): Said => [400, { code, message }];
const known = (code: string) => MATERIALS.some((m) => m.code === code && !m.fault);

export class Hands {
  constructor(private readonly plant: Plant) {}

  private rows = (): OrderRow[] => this.plant.orders.map((o) => o.row);
  private one = (n: number): OrderDetail => this.plant.one(n, 1)!;
  /** What it has from stock itself. */
  private has(n: number) {
    return this.one(n).lines.filter((l) => !l.via && l.stock && known(l.code)).map((l) => ({ code: l.code, uom: l.uom, name: l.name, qty: l.stock!, excluded: l.excluded }));
  }
  private stand(row: OrderRow): Stand {
    const held = row.held.map((h): WaitsFor => {
      const at = this.one(row.n).todo.find((t) => t.kind === h.kind && t.check)?.check?.ref ?? "";
      return { kind: h.kind, cause: h.cause, about: h.material ? "" : at || row.ref, material: h.material, name: h.material ? h.name : "", uom: h.uom, qty: h.qty };
    });
    return { status: row.status, ready: row.ready, lateDays: row.lateDays, held };
  }
  private change = (row: OrderRow, after: Partial<Stand>): Change => ({ n: row.n, ref: row.ref, sec: row.sec, start: row.start, before: this.stand(row), after: { ...this.stand(row), ...after } });
  private ready: Stand = { status: "ready", ready: CUTOFF, lateDays: 0, held: [] };
  /** It has less of it, so it has to buy that. */
  private without(row: OrderRow, gone: { code: string; uom: string; name: string; qty: number }[]): Change {
    const { status, held } = this.stand(row);
    const more = gone.map((g): WaitsFor => ({ kind: "buy", cause: "", about: "", material: g.code, name: g.name, uom: g.uom, qty: g.qty }));
    return this.change(row, { status: status === "data" ? status : "short", ready: null, lateDays: null, held: [...held, ...more] });
  }
  /** It waits for this material no longer, or for less of it. */
  private with(row: OrderRow, code: string, qty: number): Change {
    let left = qty;
    const held = this.stand(row).held.flatMap((w) => {
      if (w.material !== code || w.qty === null) return [w];
      const got = Math.min(left, w.qty);
      left = round(left - got);
      return w.qty > got ? [{ ...w, qty: round(w.qty - got) }] : [];
    });
    return this.change(row, held.length ? { held } : this.ready);
  }
  private lacks = (n: number) => this.one(n).lines.filter((l) => l.holds && !l.via && known(l.code)).map((l) => ({ code: l.code, uom: l.uom, name: l.name, lacks: round(l.need! - l.stock!) }));

  letGo(n: number, revision: number): LetGo | null {
    const row = this.rows().find((r) => r.n === n);
    if (!row) return null;
    const holds = this.has(n);
    const waits = (r: OrderRow) => r.n !== n && !!r.start && r.held.length > 0;
    const starts = this.rows().filter((r) => waits(r) && r.held.every((h) => h.qty !== null && holds.some((x) => x.code === h.material && x.qty >= h.qty!)));
    const takes = this.lacks(n).map((l) => ({
      n, ref: row.ref, sec: row.sec, ...l,
      givers: this.rows().filter((r) => waits(r) && r.start! <= (row.start ?? "")).flatMap((r) => {
        const has = this.has(r.n).find((x) => x.code === l.code);
        return has ? [{ n: r.n, ref: r.ref, sec: r.sec, start: r.start, holds: has.qty, could: Math.min(has.qty, l.lacks) }] : [];
      }).sort((a, b) => b.could - a.could || (b.start ?? "").localeCompare(a.start ?? "")),
    }));
    return { revision, order: holds.length ? this.without(row, holds) : this.change(row, {}), holds, starts: starts.map((r) => this.change(r, this.ready)), others: [], takes };
  }

  from(n: number, giver: number, material: string, asked: string, revision: number): Said {
    const [to, by] = [n, giver].map((x) => this.rows().find((r) => r.n === x));
    if (!to || !by) return [404, { code: "gone", message: "This order is not in the plan." }];
    const take = this.lacks(n).find((l) => `${l.code}|${l.uom}` === material);
    if (!take) return refused("not_asked", "The order does not ask for this material.");
    const has = this.has(giver).find((x) => x.code === take.code)?.qty ?? 0;
    const qty = asked === "" ? Math.min(has, take.lacks) : Number(asked);
    if (!(qty > 0)) return refused("quantity", "Type a quantity above 0.");
    if (qty > has) return refused("holds", `That is more than the other order has from stock. At most ${quantity(has)} ${take.uom} can change hands.`);
    if (qty > take.lacks) return refused("lacks", `That is more than the order still needs. At most ${quantity(take.lacks)} ${take.uom} can change hands.`);
    const { code, uom, name } = take;
    return [200, { revision, code, uom, name, qty, receiver: this.with(to, code, qty), giver: this.without(by, [{ code, uom, name, qty }]), others: [] } satisfies Move];
  }
}
