/**
 * A made-up plant: no name, code or figure of it is anybody's. The orders wait for made-up reasons, and every other
 * figure is counted from them, so that a number on one page is the number of rows on another. It is not the
 * calculation: that is `backend/engine`, and nothing here says how it works. It speaks as the server does:
 * answers.test.ts holds it against the real answers in answers.ts.
 */
import { addDays, daysBetween } from "hadi-ui";
import type { Mark } from "../api/arrivals";
import type { Action, ActionRow, Buying, BuyDetail, Call, Counted, Delivery, Origin, SupplierDetail, Waiting } from "../api/buying";
import type { Check, Fault, Give, Held, Kind, Note, OrderDetail, OrderHead, OrderLine, OrderMap, OrderRow, Orders, State, Todo, Written } from "../api/orders";
import type { Morning } from "../api/morning";
import type { Critical, LateSupplier, Overview, Readiness } from "../api/overview";
import { quantity } from "../quantity";
import { typed, wordsOf } from "../search";
import { ACTIONS } from "../words/actions";
import { asked, monthsAfter, type Months } from "../range";
import { HELD } from "../words/orders";

export const CUTOFF = "2026-12-20"; // the day of the files
export const TODAY = "2026-12-22";
export const MONTHS_FROM = "2026-12-01";
/** The first day of each month of a period. */
export function monthsFrom(of: Months): string[] {
  const { from, months } = asked(of);
  return monthsAfter(from ?? MONTHS_FROM).slice(0, months);
}
/** As the server writes a day into a message. */
const said = (day: string) => `${Number(day.slice(8))} ${"Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
const by = (day: string | null) => (day ? `by ${said(day)}` : "as soon as possible");
export const round = (q: number) => Math.round(q * 100) / 100;

interface Supplier {
  name: string;
  country: string;
  origin: Origin;
}
export const SUPPLIERS: Supplier[] = [
  { name: "Hexley Gauges", country: "Germany", origin: "import" },
  { name: "Amberline Bushings", country: "Italy", origin: "import" },
  { name: "Norrvik Steel", country: "Sweden", origin: "import" },
  { name: "Kestrel Insulation", country: "Switzerland", origin: "import" },
  { name: "Dune Wire Works", country: "Saudi Arabia", origin: "local" },
  { name: "Palm Oils & Fluids", country: "Saudi Arabia", origin: "local" },
  { name: "Tarrow Fasteners", country: "Saudi Arabia", origin: "local" },
  { name: "Okada Tap Changers", country: "Japan", origin: "import" },
  // As long as names get.
  { name: "Meridian Electrical Components and Industrial Insulation Trading Company Limited", country: "", origin: "unknown" },
  // Its delivery is late and nobody waits for it: asked about all the same (R027).
  { name: "Juniper Pallets", country: "Saudi Arabia", origin: "local" },
  // The file names no supplier: one row for each purchase order.
  { name: "", country: "", origin: "unknown" },
];

export interface Material {
  n: number;
  code: string;
  name: string;
  uom: string;
  supplier: number;
  /** On quality hold. */
  held: number;
  /** Why nothing can be said about it. */
  fault: Fault | "";
}
const M = (code: string, name: string, uom: string, supplier: number, held = 0, fault: Fault | "" = "") => ({ code, name, uom, supplier, held, fault });
export const MATERIALS: Material[] = [
  M("GL-0100", "Oil level gauge, magnetic, 100 mm", "PC", 0),
  M("RB-0025", "Gas relay, 1 inch, with test valve", "PC", 0),
  M("GT-0150", "Oil temperature gauge, 150 mm dial, two contacts", "PC", 0),
  M("BM-0360", "Bushing, medium voltage, 36 kV, porcelain", "PC", 1),
  M("BL-0010", "Bushing, low voltage, 1 kV, 2000 A", "PC", 1, 7),
  M("BM-0170", "Bushing, medium voltage, 17.5 kV, epoxy", "PC", 1),
  M("SP-0100", "Steel plate S275, 10 mm, 2000 x 6000 mm", "KG", 2),
  M("CS-0023", "Core steel, 0.23 mm, slit to width", "KG", 2),
  M("SC-1200", "Steel channel UPN 120, hot rolled", "KG", 2),
  M("PB-0030", "Pressboard sheet, 3 mm, pre-compressed", "KG", 3, 83),
  M("PK-0120", "Kraft insulating paper, 0.12 mm, 1000 mm", "KG", 3),
  M("CW-0250", "Round copper wire, enamelled, 2.50 mm, grade 2", "KG", 4),
  M("CF-0800", "Copper foil, 0.80 x 600 mm, rounded edges", "KG", 4),
  M("CP-1206", "Paper covered copper strip, 12 x 6 mm", "KG", 4),
  M("OM-0001", "Mineral oil, uninhibited", "L", 5),
  M("GN-0080", "Gasket, nitrile rubber, 8 mm round", "M", 5, 22),
  M("FB-1660", "Bolt M16 x 60, galvanised, with washer", "PC", 6),
  M("FN-0012", "Nut M12, galvanised", "PC", 6),
  M("TC-0007", "Tap changer, off load, 7 positions, 17.5 kV", "PC", 7),
  M("TERM-CUAL-630-M16X60-SN-STUD-LONG", "Bimetal terminal lug, copper and aluminium, 630 mm², two holes for M16 bolts, tin plated, long barrel, sealed with plug", "PC", 8),
  M("PW-0001", "Wooden pallet, heat treated, 1200 x 1000 mm", "PC", 9),
  M("LB-0009", "Rating plate, stainless steel, engraved", "PC", 10, 5), // nobody has to buy it, and orders wait
  M("CR-0015", "Crepe paper tape, 15 mm", "KG", 3, 0, "incoming_differs"),
  M("EN-0300", "Earthing nut set, brass", "PC", 6, 0, "no_stock"),
  M("PT-0001", "Primer, zinc rich, 20 kg", "KG", 5, 0, "unit"),
].map((m, i) => ({ ...m, n: i + 1 }));
/** What the deliveries and the stock report say of the one where they differ. */
export const TWO = { deliveries: 420, stockReport: 385.5 };
export const differs = (m: Material) => m.fault === "incoming_differs";
/** A component that has no code. */
const UNREAD = "Bracket for the bushing, welded";
const find = (code: string) => MATERIALS.find((m) => m.code === code)!;

export interface Brought {
  transfer: string;
  po: string;
  row: number;
  material: Material;
  due: string;
  extra: number;
}
/** Material, its day, and how much more it brings than orders wait for. */
export const DELIVERIES: Brought[] = (
  [
    ["GL-0100", "2026-09-15", 0], ["RB-0025", "2026-09-15", 2], ["GT-0150", "2027-02-10", 0],
    ["BM-0360", "2026-11-17", 1], ["BL-0010", "2026-09-15", 0], ["BM-0170", "2027-03-02", 4],
    ["SP-0100", "2026-11-17", 1200], ["SP-0100", "2026-12-02", 0], ["CS-0023", "2026-11-17", 850.5],
    ["PB-0030", "2026-11-17", 0], ["PK-0120", "2027-02-18", 0], ["PB-0030", "2027-01-28", 12],
    ["CW-0250", "2026-09-15", 0], ["CF-0800", "2026-12-14", 40], ["CP-1206", "2027-01-20", 0], ["CW-0250", "2026-12-19", 0],
    ["OM-0001", "2027-01-26", 5000], ["GN-0080", "2027-02-04", 0], ["FB-1660", "2027-01-25", 100],
    ["TC-0007", "2027-01-19", 0], ["TERM-CUAL-630-M16X60-SN-STUD-LONG", "2026-12-08", 3],
    ["PW-0001", "2026-10-28", 60], ["LB-0009", "2026-12-15", 0], ["LB-0009", "2026-12-16", 10],
    // In time, and needed by nobody earlier.
    ["RB-0025", "2026-12-29", 6], ["SC-1200", "2027-01-10", 900], ["FN-0012", "2027-01-05", 2000],
    // Of materials with a fault: the first cannot be held against the stock report, of the second nothing is given out.
    ["CR-0015", "2027-01-12", 420], ["PT-0001", "2026-12-03", 60],
    // Without a purchase order it is asked about by its transfer.
    ["LB-0009", "2027-02-20", 0],
    // Late for longer than 60 days, and the one order that waits for it starts late enough to name a day.
    ["SC-1200", "2026-10-05", 0],
    // Its day came between the files and today.
    ["TC-0007", "2026-12-21", 0],
  ] as const
).map(([code, due, extra], i) => ({ transfer: `RM01/IN/${String(4100 + i * 7)}`, po: i === 29 ? "" : `P0${2900 + i * 11 - (i % 3 === 1 ? 11 : 0)}`, row: 8 + i * 5, material: find(code), due, extra }));

export const lateBy = (d: Brought) => Math.max(0, daysBetween(d.due, CUTOFF));
/** The day after its day; from the 25th on, the first of the next month. */
export const usableOn = (due: string) => (Number(due.slice(8)) >= 25 ? addDays(`${due.slice(0, 7)}-28`, 4).slice(0, 8) + "01" : addDays(due, 1));
/** The last day that is usable by a start. None: it has passed. */
export function lastDay(start: string | null): string | null {
  if (!start) return null;
  let day = addDays(start, -1);
  while (usableOn(day) > start) day = addDays(day, -1);
  return day >= TODAY ? day : null;
}
const nameOf = (d: Brought) => SUPPLIERS[d.material.supplier]!.name || HELD.unnamed;
const keyOfDelivery = (d: Brought) => {
  const { name } = SUPPLIERS[d.material.supplier]!;
  return name ? `supplier:${name}` : d.po ? `po:${d.po}` : `transfer:${d.transfer}`;
};

interface Wait {
  kind: Kind;
  key: string;
  via: string;
  material?: Material;
  delivery?: Brought;
  qty: number;
  cause?: Fault | "start";
}
/** The first that holds an order gives it its state (p12). */
const TURN: Kind[] = ["check", "confirm", "buy", "advance", "start"];
const inTurn = (waits: Wait[]) => [...waits].sort((a, b) => TURN.indexOf(a.kind) - TURN.indexOf(b.kind));
interface Made {
  row: OrderRow;
  waits: Wait[];
  /** What it would wait for as well, if none of its materials were excluded. */
  left: Wait[];
  parts: Made[];
}

const PRODUCTS = [
  ["Transformer 500 kVA, 36 kV", "ITEM-33", "Distribution transformers"],
  ["Transformer 1000 kVA, 36 kV", "ITEM-31", "Distribution transformers"],
  ["Transformer 1500 kVA, 17.5 kV", "ITEM-32", "Distribution transformers"],
  ["Transformer 2000 kVA, 36 kV", "ITEM-34", "Power transformers"],
  ["Compact substation 630 kVA", "ITEM-36", "Compact substations"],
  ["Transformer 300 kVA, 17.5 kV", "ITEM-35", "Distribution transformers"],
  ["Compact substation 2500 kVA, 33/0.415 kV, with ring main unit, low voltage panel and marshalling box, for outdoor use, painted in the colour of sand", "ITEM-SEC-32-SDMS-03-REV-4", "Compact substations"],
  ["Repair of a transformer 1000 kVA", "", ""],
] as const;

/** The same figures each time. */
function dice(seed: number) {
  let at = seed;
  return (below: number) => {
    at = (at * 1103515245 + 12345) % 2147483648;
    return Math.floor((at / 2147483648) * below);
  };
}

const STATES: State[] = ["data", "short", "late", "covered", "ready", "none"];
const STATE_OF: Record<Kind, State> = { check: "data", confirm: "data", buy: "short", advance: "late", start: "late" };

export interface Size {
  /** Every so many orders one that waits, or is ready. */
  only?: "one" | "none" | "ready";
  /** The codes of the materials that are excluded. */
  excluded?: ReadonlySet<string>;
}
export class Plant {
  readonly orders: Made[];
  readonly notes = new Map<string, Written>();
  readonly excluded: ReadonlySet<string>;

  constructor({ only, excluded = new Set() }: Size = {}) {
    this.excluded = excluded;
    const all = this.make();
    this.orders = all;
    this.count();
    const alone = all.find((o) => [...o.waits, ...o.left].some((w) => w.kind === "confirm") && o.waits.length + o.left.length === 1 && !o.parts.length)!;
    this.orders = only === "none" ? [] : only === "one" ? [alone] : only === "ready" ? all.filter((o) => o.row.status === "ready") : all;
    if (only === "none" || only === "one") return;
    const ready = this.orders.filter((o) => o.row.status === "ready" && o.row.passed !== null).map((o) => o.row.ref);
    this.note(ready[1]!, "waits", "The tank is still being painted", "Omar Planner", "2026-12-21T09:12:00Z");
    this.note(ready[5]!, "postponed", "", "Ann Planner", "2026-12-17T06:40:00Z");
    this.note(ready[3]!, "back", "", "Omar Planner", "2026-12-18T08:20:00Z"); // taken back: no reason is shown
    this.note("supplier:Norrvik Steel", "", "", "Ann Planner", "2026-12-22T07:05:00Z");
  }

  note(about: string, choice: Note["choice"], words: string, by: string, at = `${TODAY}T10:00:00Z`): Written {
    const note = { about, choice, words, by, at, version: (this.notes.get(about)?.version ?? 0) + 1 };
    this.notes.set(about, note);
    return note;
  }
  /** What a list says of it: not about whom. */
  private noted(ref: string): Note | null {
    const there = this.notes.get(ref);
    return there ? { choice: there.choice, words: there.words, by: there.by, at: there.at, version: there.version } : null;
  }

  private make(): Made[] {
    const roll = dice(26);
    const late = DELIVERIES.filter((d) => lateBy(d) > 0 && !["PW-0001", "SC-1200"].includes(d.material.code) && !d.material.fault);
    const slow = DELIVERIES.filter((d) => lateBy(d) === 0 && !d.material.fault && d.due > "2027-01-15");
    const wanted = MATERIALS.filter((m) => !m.fault && !["PW-0001", "LB-0009"].includes(m.code));
    const broken = MATERIALS.filter((m) => m.fault);
    const amount = (m: Material) => (m.uom === "PC" ? 1 + roll(12) : (100 + roll(90_000)) / 100);
    const buy = (m: Material, via: string): Wait => ({ kind: "buy", key: `buy:${m.code}|${m.uom}`, via, material: m, qty: amount(m) });
    const ask = (d: Brought, via: string): Wait => ({ kind: lateBy(d) ? "confirm" : "advance", key: keyOfDelivery(d), via, material: d.material, delivery: d, qty: amount(d.material) });
    const check = (cause: Fault, via: string, m?: Material): Wait => ({ kind: "check", key: `data:${cause}:${m ? `${m.code}|${m.uom}` : via}`, via, material: m, qty: m ? amount(m) : 0, cause });
    /** What a few orders of each kind wait for, over and over. */
    const plans: ((ref: string, i: number) => Wait[])[] = [
      () => [], (r) => [buy(wanted[roll(wanted.length)]!, r)], (r) => [ask(late[roll(late.length)]!, r)], (r, i) => (i % 24 === 3 ? [ask(late[roll(late.length)]!, r)] : []),
      (r) => [buy(wanted[roll(wanted.length)]!, r), ask(late[roll(late.length)]!, r)], () => [], (r) => [ask(late[roll(late.length)]!, r)],
      (r) => [buy(wanted[roll(wanted.length)]!, r), buy(wanted[roll(wanted.length)]!, r), ask(slow[roll(slow.length)]!, r), ask(late[roll(late.length)]!, r)],
      () => [], (r) => [ask(late[roll(late.length)]!, r), ask(slow[roll(slow.length)]!, r)], () => [],
      (r, i) => (i % 24 === 11 ? [ask(slow[roll(slow.length)]!, r)] : [broken[roll(3)]!].map((m) => check(m.fault as Fault, r, m))),
    ];
    const out: Made[] = [];
    for (let i = 0; i < 240; i++) {
      const ref = `P/MO/${26001 + i * 3 - (i % 4)}`;
      const [product, sec, group] = PRODUCTS[i % 53 === 6 ? 6 : i % 41 === 40 ? 7 : roll(6)]!;
      let start: string | null = addDays("2026-11-02", Math.floor((i * 175) / 240) + roll(4));
      let waits = plans[i % plans.length]!(ref, i);
      // A material that is to be bought is asked for once in an order, and one order asks a delivery once.
      waits = waits.filter((w, at) => waits.findIndex((x) => x.material === w.material) === at);
      if (i % 97 === 50) { waits = [check("no_components", ref)]; }
      if (i === 33) { start = null; waits = [check("no_start", ref)]; }
      if (i === 100) { waits = [check("line_unread", ref)]; }
      if (i % 80 === 70) waits = [];
      if (i === 200) waits = [ask(DELIVERIES.at(-2)!, ref)];
      if (i === 62) waits = [ask(DELIVERIES.at(-1)!, ref)];
      const parts: Made[] = [];
      // Every so often it is made of a part that has an order of its own, just before it.
      const before = out[out.length - 1];
      if (i % 12 === 4 && before && start && !before.parts.length) {
        parts.push(before);
        before.row = { ...before.row, parentN: i + 8, product: `Tank for ${product}`, sec, group, secFrom: "sales_line", soLine: `S0${5100 + i}-1`, start: addDays(start, -12) };
        if (i === 52) {
          before.row.start = null;
          before.waits = [check("no_start", before.row.ref)];
        }
        waits = [...waits, ...before.waits];
      }
      if (i === 23 && before) {
        parts.push(before);
        before.row = { ...before.row, parentN: i + 8, start: addDays(start!, 9) };
        waits = [{ kind: "start", key: `data:start:${before.row.ref}`, via: before.row.ref, qty: 0, cause: "start" }];
      }
      const row = {
        n: i + 8, ref, start, product, sec, group,
        qty: i === 60 ? null : 1 + roll(4), uom: "Units", state: ["Confirmed", "Confirmed", "Confirmed", "In Progress", "To Close"][roll(5)]!,
        soLine: `S0${5100 + i}-1`, secFrom: sec ? "direct" : i % 2 ? "ambiguous" : "unassigned", parentN: null, note: null,
      } as unknown as OrderRow;
      out.push({ row, waits: inTurn(waits), left: [], parts });
    }
    for (const o of out) {
      const out = (w: Wait) => !!w.material && this.excluded.has(w.material.code);
      [o.left, o.waits] = [o.waits.filter(out), o.waits.filter((w) => !out(w))];
    }
    for (const o of out) o.row = { ...o.row, ...this.judge(o, out.indexOf(o)) };
    return out.sort((a, b) => (a.row.start ?? "9999").localeCompare(b.row.start ?? "9999"));
  }
  /** How many of its materials are excluded; and an order whose materials all are has none that count (R043). */
  private count() {
    for (const o of this.orders) {
      const codes = this.components(o).map((l) => l.code);
      const left = codes.filter((code) => this.excluded.has(code));
      o.row.leftOut = new Set(left).size;
      if (left.length && left.length === codes.length) o.row = { ...o.row, status: "none", why: "left_out", ready: null, lateDays: null };
    }
  }

  private judge({ row, waits }: Made, i: number): Partial<OrderRow> {
    const kinds = new Set(waits.map((w) => w.kind));
    const keys = new Set(waits.map((w) => w.key));
    const status: State = waits[0] ? STATE_OF[waits[0].kind] : i % 80 === 70 ? "none" : i % 60 === 15 ? "covered" : "ready";
    const usable = waits.map((w) => w.delivery && usableOn(w.delivery.due)).filter(Boolean).sort().at(-1) ?? CUTOFF;
    const known = ["late", "covered", "ready"].includes(status);
    const ready = !known ? null : row.start && status === "covered" ? addDays(row.start, -3) : row.start && kinds.has("start") ? addDays(row.start, 5) : usable;
    const passed = row.start && row.start <= CUTOFF ? daysBetween(row.start, CUTOFF) : null;
    return {
      passed,
      old: passed !== null && passed > 30,
      status,
      unconfirmed: status === "data" && kinds.has("confirm"),
      why: status === "data" ? ((waits[0]!.cause as Fault | undefined) ?? "date_unconfirmed") : status === "none" ? (i === 150 ? "zero" : "no_material") : status === "short" ? "uncovered" : "",
      ready,
      lateDays: ready && row.start && !(status === "ready" && row.start < CUTOFF) ? Math.max(0, daysBetween(row.start, ready)) : null,
      held: waits.map((w): Held => ({
        key: w.key, kind: w.kind, cause: w.cause ?? "", row: w.material ? row.n : null, material: w.material?.code ?? "", name: w.material?.name ?? "", supplier: w.delivery ? SUPPLIERS[w.delivery.material.supplier]!.name : "",
        qty: w.kind === "check" || w.kind === "start" ? null : w.qty, uom: w.material?.uom ?? "", due: w.delivery?.due ?? null, days: w.delivery ? lateBy(w.delivery) || null : null,
      })),
      alone: keys.size === 1 && !kinds.has("check") && !kinds.has("start") ? waits[0]!.key : "",
    };
  }

  // ------------------------------------------------------------------ the answers

  private in(months: Months): Made[] {
    const { from } = asked(months);
    const until = monthsFrom(months).at(-1)!.slice(0, 7);
    // One that begins with the month of the files has the orders from before too.
    const since = from && from > MONTHS_FROM.slice(0, 7) ? from : "";
    return this.orders.filter((o) => !o.row.start || (o.row.start.slice(0, 7) <= until && o.row.start.slice(0, 7) >= since));
  }
  private told = (o: Made): OrderRow => ({ ...o.row, note: this.noted(o.row.ref) });

  list(months: Months, revision: number, material = ""): Orders {
    const code = typed(material);
    // One letter alone is looked for as a whole code.
    const fits = code.length > 1 ? wordsOf(code) : (said: string) => typed(said) === code;
    const rows = this.in(months).filter((o) => !code || this.lines(o).some((l) => l.need !== 0 && l.code && fits(l.code))).map(this.told);
    const states = { data: 0, short: 0, late: 0, covered: 0, ready: 0, none: 0 };
    for (const r of rows) states[r.status]++;
    const left = this.in(months).filter((o) => o.row.why === "no_start" && !o.row.start && !rows.some((r) => r.n === o.row.n));
    return { revision, months: monthsFrom(months), states, unconfirmed: rows.filter((r) => r.unconfirmed).length, notSearched: code ? left.length : 0, rows };
  }

  /** What each of these orders waits for with its first usable day, and what stock does not cover and comes in time. */
  arrivals(): { n: number; marks: Mark[] }[] {
    return this.orders.flatMap((o) => {
      const { n, start } = o.row;
      const mark = (kind: Mark["kind"], m: Partial<Mark>): Mark => ({ kind, code: "", name: "", uom: "", qty: null, day: null, due: null, supplier: "", ...m, late: kind === "advance" || (!!m.day && !!start && m.day > start) });
      const waits = o.waits.map(({ kind, material: m, delivery: d, qty }) => mark(kind, {
        ...(m && { code: m.code, name: m.name, uom: m.uom }), ...(kind !== "check" && kind !== "start" && { qty }),
        ...(d && { day: lateBy(d) ? null : usableOn(d.due), due: d.due, supplier: SUPPLIERS[d.material.supplier]!.name }),
      }));
      const comes = this.lines(o).filter((l) => l.dated && !l.holds && l.last).map((l) => mark("comes", { code: l.code, name: l.name, uom: l.uom, qty: l.dated, day: l.last, due: addDays(l.last!, -1), supplier: SUPPLIERS[find(l.code).supplier]!.name }));
      const marks = [...waits, ...comes].sort((a, b) => (a.day ?? "9999").localeCompare(b.day ?? "9999"));
      return marks.length ? [{ n, marks }] : [];
    });
  }

  /** What is to be put right, in the words of the server. */
  private check(w: Wait, above: Made): Check {
    const { cause, material: m, via } = w;
    if (!cause) throw new Error("Nothing is wrong with it.");
    const at = { ref: "", deliveries: null, stockReport: null };
    const again = "then upload the files again.";
    if (m) {
      const next: Partial<Record<typeof cause, string>> = {
        incoming_differs: "See in Odoo which of the two quantities is right and correct the other,",
        no_stock: "It is not in the stock file. See in Odoo why the export leaves it out,",
        unit: `The orders ask for it in ${m.uom}, the stock counts it in another unit, and Nexus converts nothing. Give both one unit in Odoo,`,
      };
      if (cause === "line_unread") throw new Error("It is about an order.");
      return { ...at, cause, file: "stock", row: cause === "no_stock" ? null : 40 + m.n, ...(differs(m) ? TWO : {}), next: `${next[cause]} ${again}` };
    }
    const next: Partial<Record<typeof cause, string>> = {
      no_components: `Add the components of ${via} in Odoo,`,
      no_start: `Give ${via} a start day in Odoo,`,
      start: `${via} starts after ${above.row.ref}, the order it is made for. Put the two starts right in Odoo,`,
    };
    const row = this.orders.find((o) => o.row.ref === via)!.row.n;
    if (cause !== "line_unread") return { ...at, cause, file: "orders", row, ref: via, next: `${next[cause]} ${again}` };
    return { ...at, cause: "no_code", file: "orders", row: row + 1, ref: via, next: `A component of ${via} lacks its code. Fill in what is missing in Odoo, ${again}` };
  }

  /** What holds it, then two or three that stock covers. Each adds up. None of an excluded material. */
  private lines = (o: Made): OrderLine[] => this.components(o).map((l, i) => ({ row: o.row.n + i, ...l })).filter((l) => !this.excluded.has(l.code));
  private components(o: Made): Omit<OrderLine, "row">[] {
    // Without a Start its components are not kept with the plan.
    if (o.waits.some((w) => w.cause === "no_components") || !o.row.start || o.row.why === "no_material") return [];
    const nothing = { need: 0, stock: 0, overdue: 0, dated: 0, late: 0, missing: 0, last: null, noDay: false, holds: false, status: "ready" as const, check: null };
    const all = [...o.waits, ...o.left];
    if (o.row.why === "zero") return [{ code: MATERIALS[0]!.code, name: MATERIALS[0]!.name, uom: MATERIALS[0]!.uom, via: "", ...nothing }];
    const by = new Map<string, Wait[]>();
    for (const w of all) if (w.material) by.set(`${w.via} ${w.material.n}`, [...(by.get(`${w.via} ${w.material.n}`) ?? []), w]);
    const held = [...by.values()].map((waits): Omit<OrderLine, "row"> => {
      const m = waits[0]!.material!;
      const sum = (kind: Kind) => round(waits.filter((w) => w.kind === kind).reduce((s, w) => s + w.qty, 0));
      const via = waits[0]!.via === o.row.ref ? "" : waits[0]!.via;
      const base = { code: m.code, name: m.name, uom: m.uom, via, holds: true };
      const fault = waits.find((w) => w.kind === "check");
      // Where the two reports differ the shares are known all the same.
      if (fault && !differs(m)) return { ...base, need: fault.qty, stock: null, overdue: null, dated: null, late: null, missing: null, last: null, noDay: true, status: "data", check: this.check(fault, o) };
      if (fault) return { ...base, need: fault.qty, stock: 0, overdue: 0, dated: 0, late: 0, missing: fault.qty, last: null, noDay: true, status: "data", check: this.check(fault, o) };
      const [overdue, dated, missing] = [sum("confirm"), sum("advance"), sum("buy")];
      const stock = m.uom === "PC" ? o.row.n % 3 : (o.row.n % 5) * 2.5;
      const last = waits.map((w) => w.delivery && !lateBy(w.delivery) && usableOn(w.delivery.due)).filter(Boolean).at(-1);
      return { ...base, need: round(stock + overdue + dated + missing), stock, overdue, dated, late: dated, missing, last: last || null, noDay: overdue > 0 || missing > 0, status: missing ? "short" : overdue ? "data" : dated ? "late" : "ready", check: null };
    });
    const unread = o.waits.filter((w) => w.cause === "line_unread").map((w): Omit<OrderLine, "row"> => ({
      code: "", name: UNREAD, uom: "", via: w.via === o.row.ref ? "" : w.via,
      need: null, stock: null, overdue: null, dated: null, late: null, missing: null, last: null, noDay: true, holds: true, status: "data", check: this.check(w, o),
    }));
    const free = MATERIALS.filter((m) => !m.fault && !all.some((w) => w.material === m) && m.code !== "PW-0001").filter((m) => (m.n + o.row.n) % 7 === 0);
    return [
      ...held,
      ...unread,
      ...free.map((m): Omit<OrderLine, "row"> => {
        const need = m.uom === "PC" ? 4 : 27.35;
        const dated = o.row.status === "covered" ? 2 : 0;
        return { ...nothing, code: m.code, name: m.name, uom: m.uom, via: "", need, stock: round(need - dated), dated, last: dated ? o.row.ready : null, status: dated ? "covered" : "ready" };
      }),
    ];
  }

  one(n: number, revision: number): OrderDetail | null {
    const o = this.orders.find((x) => x.row.n === n);
    if (!o) return null;
    /** The same thing for the order and for its part is one thing to do. */
    const same = new Map<string, Wait[]>();
    for (const w of o.waits) {
      const it = `${w.key} ${w.kind} ${w.material?.n} ${w.delivery?.row}`;
      same.set(it, [...(same.get(it) ?? []), w]);
    }
    const todo = [...same.values()].map((waits): Todo => {
      const { kind, key, material: m, delivery: d } = waits[0]!;
      const fault = kind === "check" || kind === "start";
      const starts = waits.map((w) => this.orders.find((x) => x.row.ref === w.via)!.row.start).filter((s) => s !== null).sort();
      return {
        key, kind, material: m?.code ?? "", name: m?.name ?? (waits[0]!.cause === "line_unread" ? UNREAD : ""), qty: fault ? null : round(waits.reduce((s, w) => s + w.qty, 0)), uom: m?.uom ?? "",
        held: m && (!m.fault || differs(m)) ? m.held : null, by: fault ? null : lastDay(starts[0] ?? null), come: kind === "advance" && d!.due <= TODAY, supplier: d ? SUPPLIERS[d.material.supplier]!.name : "",
        delivery: d ? { transfer: d.transfer, po: d.po, row: d.row, due: d.due, usable: lateBy(d) ? null : usableOn(d.due) } : null,
        days: d ? lateBy(d) || null : null, still: !!d && lateBy(d) > 60, check: fault ? this.check(waits[0]!, o) : null,
      };
    });
    // Those with one key stand together.
    const keys = [...new Set(todo.map((t) => t.key))];
    const named = (x: Made) => ({ n: x.row.n, ref: x.row.ref, sec: x.row.sec, status: x.row.status, unconfirmed: x.row.unconfirmed });
    const below = (x: Made): Made[] => x.parts.flatMap((p) => [p, ...below(p)]);
    const parent = this.orders.find((x) => x.row.n === o.row.parentN);
    const r = o.row;
    const order: OrderHead = {
      n: r.n, ref: r.ref, start: r.start, passed: r.passed, old: r.old, product: r.product, sec: r.sec, secFrom: r.secFrom, group: r.group, qty: r.qty, uom: r.uom, state: r.state,
      soLine: r.soLine, status: r.status, unconfirmed: r.unconfirmed, why: r.why, leftOut: r.leftOut, ready: r.ready, lateDays: r.lateDays, alone: r.alone,
    };
    return {
      order, todo: keys.flatMap((k) => todo.filter((t) => t.key === k)), lines: this.lines(o),
      noStart: [o, ...below(o)].filter((x) => !x.row.start).map((x) => x.row.ref), parts: below(o).map(named), partOf: parent ? named(parent) : null, note: this.noted(r.ref), revision,
    };
  }

  /** The same with what its drawing needs: what comes too late from the deliveries it waits for, and one in time for each share that has a day. */
  map(n: number, revision: number): OrderMap | null {
    const [o, detail] = [this.orders.find((x) => x.row.n === n), this.one(n, revision)];
    if (!o || !detail) return null;
    const of = (d: Brought) => ({ key: keyOfDelivery(d), supplier: SUPPLIERS[d.material.supplier]!.name, transfer: d.transfer, po: d.po, due: d.due, usable: lateBy(d) ? null : usableOn(d.due), days: lateBy(d) || null });
    const gives = detail.lines.flatMap((l): Give[] => {
      if (l.check || !(l.overdue || l.dated)) return [];
      const late = [...o.waits, ...o.left].filter((w) => w.delivery && w.material?.code === l.code && (w.via === o.row.ref ? "" : w.via) === l.via);
      if (late.length) return late.map((w) => ({ row: l.row, ...of(w.delivery!), qty: w.qty, late: true, waits: true }));
      const m = find(l.code);
      const { name } = SUPPLIERS[m.supplier]!;
      return [{ row: l.row, key: name ? `supplier:${name}` : `po:P0${2700 + m.n}`, supplier: name, transfer: `RM01/IN/${3800 + m.n}`, po: `P0${2700 + m.n}`, due: addDays(l.last!, -1), usable: l.last, days: null, qty: l.dated, late: false, waits: false }];
    });
    const ties = (x: Made): OrderMap["ties"] => x.parts.flatMap((p) => [{ ref: p.row.ref, to: x.row.ref }, ...ties(p)]);
    return { ...detail, gives, ties: ties(o) };
  }

  /** Whoever has to answer, and what hangs on it. */
  private asked(key: string, months: Months) {
    const waiting = this.in(months).filter((o) => o.waits.some((w) => w.key === key));
    const free = waiting.filter((o) => o.row.alone === key);
    const first = waiting.map((o) => o.row.start).filter((s) => s !== null).sort()[0] ?? null;
    return { waiting, orders: waiting.length, throughParts: waiting.filter((o) => o.waits.filter((w) => w.key === key).every((w) => w.via !== o.row.ref)).length, ordersForLate: waiting.filter((o) => o.waits.some((w) => w.key === key && w.kind === "confirm")).length, frees: free.length, first };
  }
  /** Whom a material affects with a component of their own, each order once: one number on every page (R035). */
  private affected(m: Material, months: Months) {
    const own = this.in(months).filter((o) => o.row.start && o.waits.some((w) => w.via === o.row.ref && w.material === m));
    return { orders: own.length, first: own.map((o) => o.row.start!).sort()[0] ?? null };
  }
  /** What orders wait for of a delivery. A part and the order above it wait for the same quantity, which counts once. */
  private needed(d: Brought, months: Months) {
    return this.in(months).flatMap((o) => o.waits.filter((w) => w.delivery === d && w.via === o.row.ref).map((w) => ({ ref: o.row.ref, sec: o.row.sec, qty: w.qty, start: o.row.start })));
  }
  private kindOf(d: Brought, months: Months): Delivery["kind"] {
    const days = lateBy(d);
    return days > 60 ? "still" : days ? "date" : this.needed(d, months).length ? "earlier" : "other";
  }
  private also(o: Made, key: string): Waiting["also"] {
    const others = new Map(o.waits.filter((w) => w.key !== key).map((w) => [w.key, w.delivery ? nameOf(w.delivery) : (w.material?.code ?? w.via)]));
    return [...others].map(([key, name]) => ({ key, name }));
  }
  private deliveries = () => DELIVERIES.filter((d) => !this.excluded.has(d.material.code));
  private deliveriesOf = (key: string) => (this.orders.length ? this.deliveries().filter((d) => keyOfDelivery(d) === key) : []);

  buying(months: Months): Buying {
    const keys = this.orders.length ? [...new Set(this.deliveries().map(keyOfDelivery))] : [];
    const calls = keys.map((key): Call => {
      const of = this.deliveriesOf(key);
      const count = (...kinds: Delivery["kind"][]) => of.filter((d) => kinds.includes(this.kindOf(d, months))).length;
      const s = SUPPLIERS[of[0]!.material.supplier]!;
      const asked = of.filter((d) => this.kindOf(d, months) !== "other");
      const mark = this.notes.get(key);
      const { orders, ordersForLate, throughParts, frees, first } = this.asked(key, months);
      return {
        key, supplier: nameOf(of[0]!), country: s.country, origin: s.origin, dates: count("still", "date"), still: count("still"), earlier: count("earlier"), others: count("other"),
        oldest: Math.max(0, ...of.map(lateBy)) || null, orders, ordersForLate, throughParts, frees, first, copied: mark ? { at: mark.at, by: mark.by, version: mark.version } : null,
        pos: [...new Set(asked.map((d) => d.po).filter(Boolean))], materials: [...new Set(asked.map((d) => d.material))].map(({ code, uom, name }) => ({ code, uom, name })),
      };
    });
    const day = (d: string | null) => d ?? "9999";
    // Most late deliveries, then the oldest, then by name; with none of them late, the first need first (R036).
    const suppliers = calls.filter((c) => c.dates || c.earlier).sort((a, b) =>
      b.dates - a.dates || (b.oldest ?? 0) - (a.oldest ?? 0) || (a.dates ? 0 : day(a.first).localeCompare(day(b.first))) || a.supplier.localeCompare(b.supplier) || a.key.localeCompare(b.key));
    const actions = this.actions(suppliers, months);
    const count = (rows: ActionRow[]): Counted => ({ rows: rows.length, pairs: new Set(rows.map((r) => `${r.code}|${r.uom}`)).size });
    const each = Object.keys(ACTIONS).map((action) => [action, count(actions.filter((r) => r.action === action))]);
    // For By Material: each order once, whatever it waits for of the material (T063).
    const pairs = [...new Set(actions.map((r) => r.code))].map(find).map((m) => ({ n: m.code === "PW-0001" ? null : m.n, code: m.code, uom: m.uom, name: m.name, ...this.affected(m, months) }));
    const materials = pairs.sort((a, b) => (b.orders ?? 0) - (a.orders ?? 0) || day(a.first).localeCompare(day(b.first)) || a.code.localeCompare(b.code));
    return { actions, materials, counts: { ...(Object.fromEntries(each) as Record<Action, Counted>), all: count(actions) }, calls: suppliers };
  }
  /** Each action in a row of its own. Orders that wait only through a part are not counted here. */
  private actions(calls: Call[], months: Months): ActionRow[] {
    const none = {
      supplier: null, supplierKey: null, country: null, origin: null, po: null, transfer: null, row: null, open: null, due: null, usable: null, target: null, daysEarlier: null, days: null,
      still: false, passed: false, request: null, hold: null, check: null,
    };
    const of = (wanted: (w: Wait) => boolean) => {
      const own = this.in(months).filter((o) => o.row.start && o.waits.some((w) => w.via === o.row.ref && wanted(w)));
      return { orders: own.length, first: own.map((o) => o.row.start!).sort()[0] ?? null };
    };
    const row = (action: Action, m: Material, qty: number | null, who: Pick<ActionRow, "orders" | "first">): ActionRow => ({
      key: `${action}:${m.code}|${m.uom}`, action, n: m.n, code: m.code, uom: m.uom, name: m.name, qty, ...who, ...none,
    });
    /** One row for each material that `some` is about and an order asks for, what is needed first at the top. */
    const about = (some: (m: Material) => boolean, wanted: (m: Material) => (w: Wait) => boolean, make: (m: Material, who: ReturnType<typeof of>) => ActionRow) =>
      MATERIALS.filter(some).map((m) => ({ m, who: of(wanted(m)) })).filter(({ who }) => who.orders).map(({ m, who }) => make(m, who))
        .sort((a, b) => a.first!.localeCompare(b.first!) || a.code.localeCompare(b.code));
    return [
      ...calls.flatMap((c) => this.supplier(c.key, months)!.deliveries.filter((d) => d.kind !== "other").map((d): ActionRow => {
        const action = d.kind === "earlier" ? "expedite" : "late";
        const who = d.needed === null ? { orders: null, first: null } : of((w) => w.delivery?.transfer === d.transfer);
        const { transfer, po, row: line, open, due, usable, daysEarlier, days, passed } = d;
        return {
          ...row(action, find(d.material), d.needed, who), key: `${action}:${line}`, n: d.material === "PW-0001" ? null : find(d.material).n, // no open order asks for it
          supplier: c.supplier, supplierKey: c.key, country: c.country, origin: c.origin, transfer, po, row: line, open, due, usable, target: days ? null : d.target, daysEarlier, days, still: d.kind === "still", passed,
        };
      })),
      ...about(() => true, (m) => (w) => w.kind === "buy" && w.material === m, (m, who) => ({ ...row("purchase", m, this.toBuy(m, months), who), supplier: "Unassigned", target: lastDay(who.first), request: this.request(m, this.toBuy(m, months), lastDay(who.first)) })),
      ...about((m) => m.held > 0, (m) => (w) => w.material === m, (m, who) => {
        const short = this.toBuy(m, months);
        // An order can wait for a delivery although nothing is short at the end of a month.
        const relief = Math.min(m.held, short);
        return { ...row("hold", m, relief, who), hold: { held: m.held, adds: m.held, month: short ? monthsFrom(months).at(-1)! : null, short, relief, rest: round(short - relief) } };
      }),
      ...about(differs, (m) => (w) => w.material === m, (m, who) => {
        const own = this.in(months).filter((o) => o.row.start && o.waits.some((w) => w.via === o.row.ref && w.material === m));
        const receipts = DELIVERIES.filter((d) => d.material === m).map((d) => ({ transfer: d.transfer, po: d.po, row: d.row, open: d.extra, due: d.due }));
        return { ...row("verify", m, null, who), check: { ...TWO, difference: TWO.deliveries - TWO.stockReport, orders: own.map((o) => ({ n: o.row.n, ref: o.row.ref, sec: o.row.sec, start: o.row.start! })), receipts } };
      }),
    ];
  }
  private request = (m: Material, qty: number, target: string | null) => `${m.code}  ${m.name}\nQuantity: ${quantity(qty)} ${m.uom}\nDeliver ${by(target)}`;
  toBuy(m: Material, months: Months): number {
    const each = this.in(months).flatMap((o) => o.waits.filter((w) => w.kind === "buy" && w.material === m && w.via === o.row.ref).map((w) => w.qty));
    return Math.round(each.reduce((s, q) => s + q, 0) * 100) / 100;
  }

  supplier(key: string, months: Months): SupplierDetail | null {
    const of = this.deliveriesOf(key);
    if (of.every((d) => this.kindOf(d, months) === "other")) return null;
    const order = ["still", "date", "earlier", "other"];
    const deliveries = of
      .map((d): Delivery => {
        const waits = this.needed(d, months);
        const kind = this.kindOf(d, months);
        const needed = round(waits.reduce((s, x) => s + x.qty, 0));
        const target = lastDay(waits.map((s) => s.start).filter((s) => s !== null).sort()[0] ?? null);
        // What is left goes to an order that it reaches in time.
        const inTime = d.extra && !d.material.fault && !lateBy(d) ? this.in(months).find((o) => o.row.status === "covered" && o.row.start! >= usableOn(d.due)) : undefined;
        const serves = [...waits.map(({ ref, sec, qty }) => ({ ref, sec, qty, waits: true })), ...(inTime ? [{ ref: inTime.row.ref, sec: inTime.row.sec, qty: Math.min(2, d.extra), waits: false }] : [])];
        return {
          transfer: d.transfer, po: d.po, row: d.row, material: d.material.code, name: d.material.name, uom: d.material.uom, open: round(needed + d.extra), needed: d.material.fault && !differs(d.material) ? null : needed, due: d.due,
          days: lateBy(d) || null, usable: lateBy(d) ? null : usableOn(d.due), target, daysEarlier: target && !lateBy(d) ? daysBetween(target, d.due) : null, kind, passed: kind === "earlier" && d.due <= TODAY, check: differs(d.material) ? TWO : null, serves,
        };
      })
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || Number(!a.needed) - Number(!b.needed) || a.due.localeCompare(b.due));
    const partOf = (d: Delivery) => (d.passed ? "passed" : d.kind);
    const line = (d: Delivery) => {
      const what = `- ${d.po || d.transfer}: ${d.material}, ${d.name}, ${quantity(d.open)} ${d.uom}`;
      if (partOf(d) !== "earlier") return `${what}, was due ${said(d.due)}`;
      return `${what}, due ${said(d.due)}, ${d.needed! < d.open ? `${quantity(d.needed)} ${d.uom} of it ` : ""}to deliver ${by(d.target)}`;
    };
    const part = (name: ReturnType<typeof partOf>, says: string) => {
      const some = deliveries.filter((d) => partOf(d) === name);
      return some.length ? [[says, ...some.map(line)].join("\n")] : [];
    };
    const message = [
      `Dear ${SUPPLIERS[of[0]!.material.supplier]!.name || "supplier"},`,
      ...part("still", "These are more than 60 days late. Are they still coming, and when?"),
      ...part("date", "Please give us a new delivery date for:"),
      ...part("passed", "These were due by today. Have they left, and when do they arrive?"),
      ...part("earlier", "Please deliver earlier than planned:"),
      "Thank you.",
    ].join("\n\n");
    return { message, deliveries, orders: this.waiting(key, months) };
  }
  private waiting = (key: string, months: Months): Waiting[] =>
    this.asked(key, months).waiting.map((o) => ({ n: o.row.n, ref: o.row.ref, sec: o.row.sec, start: o.row.start, through: o.waits.every((w) => w.key !== key || w.via !== o.row.ref), also: this.also(o, key) })).sort((a, b) => (a.start ?? "9999").localeCompare(b.start ?? "9999"));

  bought(n: number, months: Months): BuyDetail | null {
    const row = this.buying(months).actions.find((r) => r.action === "purchase" && r.n === n);
    if (!row) return null;
    const key = `buy:${row.code}|${row.uom}`;
    const orders = this.waiting(key, months).map((w) => ({ ...w, qty: round(this.orders.find((o) => o.row.n === w.n)!.waits.filter((x) => x.key === key).reduce((s, x) => s + x.qty, 0)) }));
    return { request: row.request!, qty: row.qty!, by: row.target, held: MATERIALS.find((m) => m.n === n)!.held, orders };
  }

  /** The three sentences of the morning, from the figures of the pages they lead to. The plan before is made up. */
  morning(revision: number): Morning {
    const months = 6;
    const { orders, critical } = this.overview(months, revision);
    const [worst] = critical.rows;
    const { actions, calls } = this.buying(months);
    const late = (n: number) => Math.max(0, ...actions.filter((a) => a.n === n && a.action === "late").map((a) => a.days ?? 0));
    const start = calls.toSorted((a, b) => b.frees - a.frees || b.orders - a.orders)[0];
    return {
      revision, months, cutoff: CUTOFF, ready: orders.ready, short: 9, before: { cutoff: "2026-12-17", ready: Math.max(0, orders.ready - 4), newlyShort: critical.count ? 2 : 0 },
      worst: worst ? { n: worst.n, code: worst.code, uom: worst.uom, name: worst.name, orders: worst.orders, late: late(worst.n) || null } : null,
      start: start ? { key: start.key, buy: false, supplier: start.supplier, n: null, code: "", uom: "", frees: start.frees, orders: start.orders } : null,
    };
  }

  private starts = (rows: OrderRow[], months: string[]): Overview["starts"] =>
    months.map((month, i) => {
      const of = rows.filter((r) => r.start && (r.start.slice(0, 7) === month.slice(0, 7) || (!i && r.start < month)));
      return Object.fromEntries(STATES.map((state) => [state, of.filter((r) => r.status === state).length]).filter(([, n]) => n));
    });
  /** `below` is known to the stockroom, which stands on this plant. */
  overview(months: Months, revision: number, shown = 10, below: Overview["below"] = monthsFrom(months === 1 ? 3 : months).map(() => 0)): Overview {
    const wide = months === 1 ? 3 : months;
    const { actions: all, calls, counts } = this.buying(wide);
    const rows = this.in(months).map((o) => o.row);
    const groups = new Map<string, Readiness>();
    for (const r of rows) {
      const at = `${r.group}|${r.status}`;
      const g = groups.get(at) ?? { group: r.group, state: r.status, orders: 0, unconfirmed: 0 };
      groups.set(at, { ...g, orders: g.orders + 1, unconfirmed: g.unconfirmed + (r.status === "data" && r.held.some((h) => h.kind === "confirm") ? 1 : 0) });
    }
    const readiness = [...groups.values()].sort((a, b) => Number(!a.group) - Number(!b.group) || a.group.localeCompare(b.group) || STATES.indexOf(a.state) - STATES.indexOf(b.state));
    const count = (state: State) => rows.filter((r) => r.status === state).length;

    /** All the rows of one material under one action: their quantities together. Of one with a fault none is known. */
    const todo = (m: Material): Critical["actions"] => {
      const fault = !!m.fault && !differs(m);
      const kinds = (Object.keys(ACTIONS) as Action[]).flatMap((kind) => {
        const of = all.filter((r) => r.n === m.n && r.action === kind);
        return of.length ? [{ kind, qty: fault || kind === "verify" ? null : round(of.reduce((sum, r) => sum + (r.qty ?? 0), 0)) }] : [];
      });
      return fault ? [...kinds, { kind: "data", qty: null }] : kinds;
    };
    const late = all.filter((r) => r.action === "late");
    const pairsOf = (some: typeof late) => new Set(some.map((r) => r.n)).size;
    const critical = MATERIALS.flatMap((m): Critical[] => {
      const { orders, first } = this.affected(m, wide);
      return first ? [{ n: m.n, code: m.code, uom: m.uom, name: m.name, actions: todo(m), orders, first }] : [];
    }).sort((a, b) => b.orders - a.orders || a.first.localeCompare(b.first) || a.code.localeCompare(b.code));
    const suppliers = calls.filter((c) => c.dates).map((c): LateSupplier => ({
      key: c.key, supplier: c.supplier, country: c.country, origin: c.origin, lines: c.dates, oldest: c.oldest!, ordersForLate: c.ordersForLate,
    }));
    return {
      revision, cutoff: CUTOFF, months: { orders: monthsFrom(months), materials: monthsFrom(wide) },
      orders: { all: rows.length, ready: count("ready"), short: count("short"), unconfirmed: readiness.reduce((sum, r) => sum + r.unconfirmed, 0) },
      pairs: Object.fromEntries(Object.keys(ACTIONS).map((kind) => [kind, counts[kind as Action].pairs])) as Overview["pairs"],
      needed: pairsOf(late.filter((r) => r.qty)), unsure: pairsOf(late.filter((r) => r.qty === null)), readiness, starts: this.starts(rows, monthsFrom(months)), below,
      critical: { count: critical.length, rows: critical.slice(0, shown) }, suppliers: { count: suppliers.length, rows: suppliers.slice(0, shown) },
    };
  }
}
