/** What stands beside the orders and materials of the made-up plant: what changed since a plan before that nobody has, the stars and the notes. It remembers what is done. */
import { materialState, type Change, type Followed, type FollowedMaterial, type Following, type Marks as Said, type MarkKind, type MaterialState, type Remark, type Remarks, type What } from "../api/marks";
import type { MaterialRow } from "../api/materials";
import type { OrderRow, State } from "../api/orders";
import { IDLE } from "./stock";
import { TODAY } from "./plant";

const BEFORE = { cutoff: "2026-12-13" };
const MOST = 300;
const NOT_THERE = { code: "gone", message: "The plan in use does not have this, so nothing was written." };
const PEOPLE = { ann: { id: 1, fullName: "Ann Planner", photo: null }, omar: { id: 2, fullName: "Omar Planner", photo: null }, rana: { id: 3, fullName: "Rana Reader", photo: null } };
/** Of the first orders and materials in their list, in turn. Null: it stands as before. */
const TURNS = ["better", null, "worse", null, "other", "new", null, null] as const;
const ORDERS: Record<State, [better: State | null, worse: State | null]> = { data: [null, "ready"], short: [null, "covered"], late: ["short", "ready"], covered: ["late", "ready"], ready: ["late", null], none: ["data", null] };
const MATERIALS: Record<MaterialState, [MaterialState | null, MaterialState | null]> = { check: [null, "enough"], short: ["check", "wait"], wait: ["short", "enough"], enough: ["wait", null], idle: ["short", null] };
const counted = (): Record<What, number> => ({ better: 0, worse: 0, new: 0, gone: 0, other: 0 });
const keyOf = (r: { code: string; uom: string }) => `${r.code}|${r.uom}`;
type Told = [number, unknown];

export class Marks {
  private readonly follows: Record<MarkKind, string[]> = { order: [], material: [] };
  private readonly notes: (Remark & { kind: MarkKind; key: string; press: string })[] = [];

  constructor(private readonly is: { none: boolean; reads: boolean; pending: boolean }, orders: OrderRow[], materials: MaterialRow[]) {
    if (is.none) return;
    this.follows.order = [orders[2], orders[0], orders[5]].flatMap((r) => r?.ref ?? []).concat("P/MO/00990");
    this.follows.material = [materials[2], materials[1]].flatMap((r) => (r ? keyOf(r) : []));
    const [a, b, c] = [orders[0], orders[2], materials[0]];
    if (a) this.write("order", a.ref, "The supplier answers on Sunday.", PEOPLE.omar, "2026-12-20T09:20:00Z");
    if (b) this.write("order", b.ref, "Tested without the cover, so it may start.", PEOPLE.omar, "2026-12-18T08:05:00Z");
    if (b) this.write("order", b.ref, "The customer agrees with one week later.", PEOPLE.ann, "2026-12-21T11:40:00Z");
    if (c) this.write("material", keyOf(c), "Called the supplier. They answer on Sunday.", PEOPLE.ann, "2026-12-21T10:15:00Z");
  }
  private write(kind: MarkKind, key: string, words: string, by: (typeof PEOPLE)["ann"], at: string, press = "") {
    this.notes.push({ id: this.notes.length + 1, kind, key, words, by, at, press, mayTakeBack: true });
  }

  private readonly changeOf = (kind: MarkKind, rows: (OrderRow | MaterialRow)[]) =>
    Object.fromEntries(
      rows.flatMap((r, i): [string, Change][] => {
        const what = this.is.none || this.is.pending ? null : TURNS[i % TURNS.length];
        if (!what) return [];
        const order = "ref" in r ? r : null;
        const now = order ? { state: order.status, start: order.start, ready: order.status === "ready" ? null : order.ready } : { state: materialState(r as MaterialRow), start: null, ready: null };
        const key = order ? order.ref : keyOf(r as MaterialRow);
        if (what === "new") return [[key, { what, before: null, now }]];
        if (what === "other") return order?.start ? [[key, { what, before: { ...now, start: "2026-12-01" }, now }]] : [];
        const was = (kind === "order" ? ORDERS[now.state as State] : MATERIALS[now.state as MaterialState])[what === "better" ? 0 : 1];
        return was ? [[key, { what, before: { ...now, state: was, ready: null }, now }]] : [];
      }),
    );
  private readonly last = (kind: MarkKind, key: string) => {
    const of = this.notes.filter((n) => n.kind === kind && n.key === key);
    const note = of.at(-1);
    return note ? { count: of.length, words: note.words, by: note.by.fullName, at: note.at } : null;
  };
  /** The files of the made-up plant have it. */
  private has = (kind: MarkKind, key: string, orders: () => OrderRow[], materials: (months: number) => MaterialRow[]) => (kind === "order" ? orders().some((r) => r.ref === key) : [...materials(12), ...IDLE].some((r) => keyOf(r) === key));
  private readonly than = () => (this.is.pending ? { than: null, why: "pending" as const } : this.is.none ? { than: null, why: "none" as const } : { than: BEFORE, why: null });

  /** Null: it is none of these addresses. `orders` and `materials`: the lists as they are now. */
  answer(path: string, ask: URLSearchParams, body: Record<string, unknown>, revision: number, orders: () => OrderRow[], materials: (months: number) => MaterialRow[]): Told | null {
    const kind = (ask.get("kind") ?? body.kind ?? "order") as MarkKind;
    if (path === "/api/marks") {
      const period = kind === "material" && ask.get("months") === "0";
      const changed = period ? {} : this.changeOf(kind, kind === "order" ? orders() : materials(Number(ask.get("months") ?? 6)));
      const counts = counted();
      for (const { what } of Object.values(changed)) counts[what]++;
      if (!period && !this.is.none && !this.is.pending) counts.gone = 1;
      const notes = Object.fromEntries([...new Set(this.notes.filter((n) => n.kind === kind).map((n) => n.key))].map((key) => [key, this.last(kind, key)!]));
      return [200, { ...(period ? { than: null, why: "period" } : this.than()), revision, counts, changed, follows: this.follows[kind], notes } satisfies Said];
    }
    if (path === "/api/following") {
      const row = <T,>(keys: string[], rows: Map<string, T>, changed: Record<string, Change>): Followed<T>[] => keys.map((key) => ({ key, row: rows.get(key) ?? null, change: changed[key] ?? null }));
      const [mine, theirs] = [orders(), materials(6)];
      const every = new Map<string, FollowedMaterial>([...IDLE.map((m): [string, FollowedMaterial] => [keyOf(m), { ...m, conditions: [] }]), ...theirs.map((m): [string, FollowedMaterial] => [keyOf(m), m])]);
      const gone: Change = { what: "gone", before: { state: "covered", start: "2026-12-18", ready: null }, now: null };
      return [200, { ...this.than(), revision, orders: row(this.follows.order, new Map(mine.map((r) => [r.ref, r])), { ...this.changeOf("order", mine), ...(this.is.none ? {} : { "P/MO/00990": gone }) }), materials: row(this.follows.material, every, this.changeOf("material", theirs)) } satisfies Following];
    }
    if (path === "/api/follow") {
      const { keys, on } = body as { keys: string[]; on: boolean };
      const others = this.follows[kind].filter((k) => !keys.includes(k));
      if (on && others.length + keys.length > MOST) return [409, { code: "too_many", message: `You follow ${MOST} orders and materials, and that is the most. Take the star off some of them first.` }];
      if (on && !keys.some((k) => this.has(kind, k, orders, materials))) return [404, NOT_THERE];
      this.follows[kind] = on ? [...keys, ...others] : others;
      return [200, { follows: this.follows[kind] }];
    }
    if (!path.startsWith("/api/remarks")) return null;
    const of = (k: MarkKind, key: string): Told => [200, { notes: this.notes.filter((n) => n.kind === k && n.key === key).map(({ id, by, at, words }): Remark => ({ id, by, at, words, mayTakeBack: !this.is.reads })), last: this.last(k, key), there: this.has(k, key, orders, materials) } satisfies Remarks];
    if (path === "/api/remarks" && !("words" in body)) return of(kind, ask.get("key") ?? "");
    if (this.is.reads) return [403, { code: "not_allowed", message: "Your account may not do this." }];
    const back = /^\/api\/remarks\/(\d+)\/back$/.exec(path);
    if (back) {
      const at = this.notes.findIndex((n) => n.id === Number(back[1]));
      if (at < 0) return [404, { code: "gone", message: "This note is not there any more." }];
      const [gone] = this.notes.splice(at, 1);
      return of(gone!.kind, gone!.key);
    }
    const { about, words, key } = body as { about: { kind: MarkKind; key: string }; words: string; key: string };
    if (!this.has(about.kind, about.key, orders, materials)) return [404, NOT_THERE];
    if (!this.notes.some((n) => n.press === key)) this.write(about.kind, about.key, words, PEOPLE.ann, `${TODAY}T10:00:00Z`, key);
    return of(about.kind, about.key);
  }
}
