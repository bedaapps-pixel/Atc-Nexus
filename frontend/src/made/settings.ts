/**
 * The list of excluded materials in the made-up plant (T084). It speaks as the server does: answers.test.ts holds it
 * against excluded.ts, and what becomes of the orders is worked out by the plant itself.
 */
import { fold } from "hadi-ui";
import type { ExcludedList, ExcludedRow, FoundToExclude, Key, Look, ToExclude } from "../api/excluded";
import type { ExcludedBy } from "../api/materials";
import { wordsOf } from "../search";
import { excludedAnswers } from "./excluded";
import { IDLE, Stockroom } from "./stock";
import { Plant, TODAY, type Size } from "./plant";

type Said = [status: number, body: unknown];
type Kept = Key & Omit<ExcludedBy, "orders"> & { at: string };
const MONTHS = 6;
const said = (codes: Key[]) => `${codes.map((c) => c.code).join(", ")} ${codes.length === 1 ? "is" : "are"}`;
const is = (a: Key) => (b: Key) => a.code === b.code && a.uom === b.uom;

export class LeftOut {
  /** As if nothing were excluded: who would wait. */
  private readonly whole: Stockroom;
  private readonly orders: Plant;
  private version = 0;
  private rows: Kept[] = [];

  constructor(private readonly size: Size) {
    this.orders = new Plant(size);
    this.whole = new Stockroom(this.orders);
  }

  /** What the plant is made with, after each change. */
  codes = (): Map<string, ExcludedBy> => new Map(this.rows.map((r) => [r.code, { why: r.why, by: r.by, at: r.at, orders: this.holds(r) }]));
  private asked = () => this.whole.list(MONTHS);
  private holds = (key: Key) => { const m = this.asked().find(is(key)); return m ? m.waiting : 0; };

  list(): ExcludedList {
    const asked = this.asked();
    const rows = this.rows.map(({ code, uom, why, by, at }): ExcludedRow => {
      const m = asked.find(is({ code, uom }));
      const idle = IDLE.find(is({ code, uom }));
      return { code, uom, name: m?.name ?? idle?.name ?? "", category: m?.category ?? "", why, by, at, there: m ? "asked" : idle ? "idle" : "gone", n: m?.n ?? null, orders: m ? m.waiting : 0 };
    });
    // What came with this plan and begins like one of them.
    const alike = rows.some((r) => r.code === "FB-1660") ? asked.filter((m) => m.code === "FN-0012" && !rows.some(is(m))) : [];
    return { version: this.version, months: MONTHS, rows, alike: alike.map(({ code, uom, name }) => ({ code, uom, name })), categories: [...new Set(asked.map((m) => m.category))].sort() };
  }

  find(text: string, category: string): Said {
    if (!text.trim() && !category) return this.refuse("text");
    const fits = wordsOf(text);
    const rows = [
      ...this.asked().filter((m) => (!category || m.category === category) && fits(m.code, m.name, m.category)).map((m): ToExclude => ({ code: m.code, uom: m.uom, name: m.name, category: m.category, orders: m.waiting, excluded: this.rows.some(is(m)) })),
      ...(category ? [] : IDLE.filter((m) => fits(m.code, m.name)).map((m): ToExclude => ({ code: m.code, uom: m.uom, name: m.name, category: "", orders: 0, excluded: this.rows.some(is(m)) }))),
    ];
    const begins = (r: ToExclude) => fold(r.code).startsWith(fold(text.trim()));
    rows.sort((a, b) => Number(begins(b)) - Number(begins(a)) || a.code.localeCompare(b.code));
    return [200, { total: rows.length, rows: rows.slice(0, 500) } satisfies FoundToExclude];
  }

  look(codes: Key[]): Said {
    const out = new Set([...this.rows, ...codes].map((c) => c.code));
    const before = new Plant({ ...this.size, excluded: new Set(this.rows.map((r) => r.code)) }).list(MONTHS, 1).rows;
    const after = new Map(new Plant({ ...this.size, excluded: out }).list(MONTHS, 1).rows.map((r) => [r.n, r]));
    const held = before.filter((r) => r.held.some((h) => codes.some((c) => c.code === h.material)));
    return [200, { held: held.length, freed: held.filter((r) => !after.get(r.n)!.held.length).length, months: MONTHS } satisfies Look];
  }

  /** Somebody else, in another window. */
  byAnother(row: Kept) {
    this.rows.unshift(row);
    this.version++;
  }
  exclude(codes: Key[], why: string, version: number, by: string): Said {
    if (!why.trim()) return this.refuse("why");
    if (version !== this.version) return this.changed();
    const twice = codes.filter((c) => this.rows.some(is(c)));
    if (twice.length) return [400, { code: "codes", message: `${said(twice)} excluded already, so nothing was changed.` }];
    this.rows.unshift(...codes.map(({ code, uom }) => ({ code, uom, why: why.trim(), by, at: `${TODAY}T10:00:00Z` })));
    this.version++;
    return [200, this.list()];
  }
  back(codes: Key[], version: number): Said {
    if (version !== this.version) return this.changed();
    const gone = codes.filter((c) => !this.rows.some(is(c)));
    if (gone.length) return [404, { code: "gone", message: `${said(gone)} not on the list, so nothing was changed.` }];
    this.rows = this.rows.filter((r) => !codes.some(is(r)));
    this.version++;
    return [200, this.list()];
  }

  /** In the words of the server. */
  refuse = (what: keyof typeof excludedAnswers.refusals): Said => [excludedAnswers.refusals[what].status, excludedAnswers.refusals[what].body];
  private changed = (): Said => [409, { ...excludedAnswers.refusals.changed.body, list: this.list() }];
}
