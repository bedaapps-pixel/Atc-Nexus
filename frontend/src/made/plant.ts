/**
 * A made-up plant: no name, code or figure of it is anybody's. The orders wait for made-up reasons, and every other
 * figure is counted from them, so that a number on one page is the number of rows on another. It is not the
 * calculation: that is `backend/engine`, and nothing here says how it works.
 */
import { addDays, daysBetween } from "hadi-ui";
import type { Buying, BuyDetail, Call, Delivery, OnHold, Origin, SupplierDetail, ToBuy, Waiting } from "../api/buying";
import type { Held, Kind, Note, OrderDetail, OrderLine, OrderRow, Orders, State, Step, Todo } from "../api/orders";
import type { Answer, Readiness, Today } from "../api/today";

export const CUTOFF = "2026-12-20"; // the day of the files
export const TODAY = "2026-12-22";
export const MONTHS_FROM = "2026-12-01";

interface Supplier {
  name: string;
  country: string;
  origin: Origin;
}
const SUPPLIERS: Supplier[] = [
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
  fault: string;
}
const M = (code: string, name: string, uom: string, supplier: number, held = 0, fault = "") => ({ code, name, uom, supplier, held, fault });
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
  M("LB-0009", "Rating plate, stainless steel, engraved", "PC", 10),
  M("CR-0015", "Crepe paper tape, 15 mm", "KG", 3, 0, "incoming_differs"),
  M("EN-0300", "Earthing nut set, brass", "PC", 6, 0, "no_stock"),
  M("PT-0001", "Primer, zinc rich, 20 kg", "KG", 5, 0, "unit"),
].map((m, i) => ({ ...m, n: i + 1 }));
const find = (code: string) => MATERIALS.find((m) => m.code === code)!;

interface Brought {
  transfer: string;
  po: string;
  row: number;
  material: Material;
  due: string;
  extra: number;
}
/** Material, its day, and how much more it brings than orders wait for. */
const DELIVERIES: Brought[] = (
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
  ] as const
).map(([code, due, extra], i) => ({ transfer: `RM01/IN/${String(4100 + i * 7)}`, po: `P0${2900 + i * 11 - (i % 3 === 1 ? 11 : 0)}`, row: 8 + i * 5, material: find(code), due, extra }));

const lateBy = (d: Brought) => Math.max(0, daysBetween(d.due, CUTOFF));
/** The day after its day; from the 25th on, the first of the next month. */
const usableOn = (due: string) => (Number(due.slice(8)) >= 25 ? addDays(`${due.slice(0, 7)}-28`, 4).slice(0, 8) + "01" : addDays(due, 1));
/** The last day that is usable by a start. None: it has passed. */
function lastDay(start: string | null): string | null {
  if (!start) return null;
  let day = addDays(start, -1);
  while (usableOn(day) > start) day = addDays(day, -1);
  return day >= TODAY ? day : null;
}
const keyOfDelivery = (d: Brought) => {
  const { name } = SUPPLIERS[d.material.supplier]!;
  return name ? `supplier:${name}` : `po:${d.po}`;
};

interface Wait {
  kind: Kind;
  key: string;
  via: string;
  material?: Material;
  delivery?: Brought;
  qty: number;
  cause?: string;
}
interface Made {
  row: OrderRow;
  waits: Wait[];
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

const STEP_OF: [Kind, Step][] = [["check", "check"], ["buy", "buy"], ["confirm", "confirm"], ["advance", "late"], ["start", "late"]];

export interface Size {
  /** Every so many orders one that waits, or is ready. */
  only?: "one" | "none" | "ready";
}
export class Plant {
  readonly orders: Made[];
  readonly notes = new Map<string, Note>();

  constructor({ only }: Size = {}) {
    const all = this.make();
    const alone = all.find((o) => o.row.step === "confirm" && !o.parts.length && o.row.alone)!;
    this.orders = only === "none" ? [] : only === "one" ? [alone] : only === "ready" ? all.filter((o) => o.row.step === "ready") : all;
    if (only === "none" || only === "one") return;
    const ready = this.orders.filter((o) => o.row.step === "ready" && o.row.passed).map((o) => o.row.ref);
    this.note(ready[1]!, "waits", "The tank is still being painted", "Omar Planner", "2026-12-21T09:12:00Z");
    this.note(ready[5]!, "postponed", "", "Ann Planner", "2026-12-17T06:40:00Z");
    this.note("supplier:Norrvik Steel", "", "", "Ann Planner", "2026-12-22T07:05:00Z");
  }

  note(about: string, choice: Note["choice"], words: string, by: string, at = `${TODAY}T10:00:00Z`): Note {
    const note = { about, choice, words, by, at, version: (this.notes.get(about)?.version ?? 0) + 1 };
    this.notes.set(about, note);
    return note;
  }

  private make(): Made[] {
    const roll = dice(26);
    const late = DELIVERIES.filter((d) => lateBy(d) > 0 && d.material.code !== "PW-0001");
    const slow = DELIVERIES.filter((d) => lateBy(d) === 0 && d.due > "2027-01-15");
    const wanted = MATERIALS.filter((m) => !m.fault && !["PW-0001", "LB-0009"].includes(m.code));
    const broken = MATERIALS.filter((m) => m.fault);
    const amount = (m: Material) => (m.uom === "PC" ? 1 + roll(12) : (100 + roll(90_000)) / 100);
    const buy = (m: Material, via: string): Wait => ({ kind: "buy", key: `buy:${m.code}|${m.uom}`, via, material: m, qty: amount(m) });
    const ask = (d: Brought, via: string): Wait => ({ kind: lateBy(d) ? "confirm" : "advance", key: keyOfDelivery(d), via, material: d.material, delivery: d, qty: amount(d.material) });
    const check = (cause: string, via: string, m?: Material): Wait => ({ kind: "check", key: `data:${cause}:${m ? `${m.code}|${m.uom}` : via}`, via, material: m, qty: m ? amount(m) : 0, cause });
    /** What a few orders of each kind wait for, over and over. */
    const plans: ((ref: string, i: number) => Wait[])[] = [
      () => [], (r) => [buy(wanted[roll(wanted.length)]!, r)], (r) => [ask(late[roll(late.length)]!, r)], (r, i) => (i % 24 === 3 ? [ask(late[roll(late.length)]!, r)] : []),
      (r) => [buy(wanted[roll(wanted.length)]!, r), ask(late[roll(late.length)]!, r)], () => [], (r) => [ask(late[roll(late.length)]!, r)],
      (r) => [buy(wanted[roll(wanted.length)]!, r), buy(wanted[roll(wanted.length)]!, r), ask(slow[roll(slow.length)]!, r), ask(late[roll(late.length)]!, r)],
      () => [], (r) => [ask(late[roll(late.length)]!, r), ask(slow[roll(slow.length)]!, r)], () => [],
      (r, i) => (i % 24 === 11 ? [ask(slow[roll(slow.length)]!, r)] : [broken[roll(3)]!].map((m) => check(m.fault, r, m))),
    ];
    const out: Made[] = [];
    for (let i = 0; i < 240; i++) {
      const ref = `P/MO/${26001 + i * 3 - (i % 4)}`;
      const [product, sec, group] = PRODUCTS[i % 53 === 6 ? 6 : i % 41 === 40 ? 7 : roll(6)]!;
      let start: string | null = addDays("2026-11-02", Math.floor((i * 175) / 240) + roll(4));
      let waits = plans[i % plans.length]!(ref, i);
      // A material that is to be bought is asked for once in an order, and one order asks a delivery once.
      waits = waits.filter((w, at) => waits.findIndex((x) => x.material === w.material) === at);
      let why = "";
      if (i % 97 === 50) { waits = [check("no_components", ref)]; }
      if (i === 33) { start = null; waits = [check("no_start", ref)]; }
      if (i === 100) { waits = [check("line_unread", ref)]; }
      if (i % 80 === 70) why = "no_material";
      if (why) waits = [];
      const parts: Made[] = [];
      // Every so often it is made of a part that has an order of its own, just before it.
      const before = out[out.length - 1];
      if (i % 12 === 4 && before && start && !before.parts.length) {
        parts.push(before);
        before.row = { ...before.row, parentN: i + 8, product: `Tank for ${product}`, sec, group, secFrom: "sales_line", soLine: `S0${5100 + i}-1`, start: addDays(start, -12) };
        waits = [...waits, ...before.waits];
      }
      if (i === 23 && before) {
        parts.push(before);
        before.row = { ...before.row, parentN: i + 8, start: addDays(start!, 9) };
        waits = [{ kind: "start", key: `data:start:${before.row.ref}`, via: before.row.ref, qty: 0, cause: "start" }];
      }
      const row = {
        n: i + 8, ref, start, passed: false, product, sec, group,
        qty: i === 60 ? null : 1 + roll(4), uom: "Units", state: ["Confirmed", "Confirmed", "Confirmed", "In Progress", "To Close"][roll(5)]!,
        soLine: `S0${5100 + i}-1`, secFrom: sec ? "direct" : i % 2 ? "ambiguous" : "", parentN: null, note: null,
      } as unknown as OrderRow;
      out.push({ row, waits, parts });
    }
    for (const o of out) o.row = { ...o.row, ...this.judge(o, out.indexOf(o)) };
    return out.sort((a, b) => (a.row.start ?? "9999").localeCompare(b.row.start ?? "9999"));
  }

  private judge({ row, waits }: Made, i: number): Partial<OrderRow> {
    const kinds = new Set(waits.map((w) => w.kind));
    const keys = new Set(waits.map((w) => w.key));
    const step: Step = STEP_OF.find(([k]) => kinds.has(k))?.[1] ?? (i % 80 === 70 ? "none" : i % 60 === 15 ? "way" : "ready");
    const status: State = kinds.has("check") || kinds.has("confirm") ? "data" : step === "buy" ? "short" : step === "late" ? "late" : step === "way" ? "covered" : step === "none" ? "none" : "ready";
    const usable = waits.map((w) => w.delivery && usableOn(w.delivery.due)).filter(Boolean).sort().at(-1) ?? CUTOFF;
    const known = ["late", "way", "ready"].includes(step) && !kinds.has("start");
    const ready = !known ? null : step === "way" && row.start ? addDays(row.start, -3) : usable;
    return {
      passed: !!row.start && row.start <= CUTOFF,
      step,
      status,
      why: step === "check" || kinds.has("start") ? waits.find((w) => w.cause)!.cause! : step === "none" ? "no_material" : step === "buy" ? "uncovered" : step === "confirm" ? "date_unconfirmed" : "",
      ready,
      lateDays: ready && row.start && !(step === "ready" && row.start < CUTOFF) ? Math.max(0, daysBetween(row.start, ready)) : null,
      held: waits.map((w): Held => ({
        key: w.key, kind: w.kind, material: w.material?.code ?? "", name: w.material?.name ?? "", supplier: w.delivery ? SUPPLIERS[w.delivery.material.supplier]!.name : "",
        qty: w.kind === "check" || w.kind === "start" ? null : w.qty, uom: w.material?.uom ?? "", due: w.delivery?.due ?? null, days: w.delivery ? lateBy(w.delivery) || null : null,
      })),
      alone: keys.size === 1 && !kinds.has("check") && !kinds.has("start") ? waits[0]!.key : "",
    };
  }

  // ------------------------------------------------------------------ the answers

  private in(months: number): Made[] {
    const [year, month] = MONTHS_FROM.split("-").map(Number) as [number, number];
    const until = new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
    return this.orders.filter((o) => !o.row.start || o.row.start < until);
  }
  private told = (o: Made): OrderRow => ({ ...o.row, note: this.notes.get(o.row.ref) ?? null });

  list(months: number, revision: number, material = ""): Orders {
    const rows = this.in(months).filter((o) => !material || this.lines(o).some((l) => l.code === material)).map(this.told);
    const steps = { ready: 0, buy: 0, confirm: 0, late: 0, way: 0, check: 0, none: 0 };
    for (const r of rows) steps[r.step]++;
    return { revision, months, steps, rows };
  }

  /** What holds it, then two or three that stock covers. Each adds up. */
  private lines(o: Made): OrderLine[] {
    if (o.waits.some((w) => w.cause === "no_components") || o.row.step === "none") return [];
    const by = new Map<Material, Wait[]>();
    for (const w of o.waits) if (w.material) by.set(w.material, [...(by.get(w.material) ?? []), w]);
    const held = [...by].map(([m, waits]): OrderLine => {
      const sum = (kind: Kind) => Math.round(waits.filter((w) => w.kind === kind).reduce((s, w) => s + w.qty, 0) * 100) / 100;
      const via = waits[0]!.via === o.row.ref ? "" : waits[0]!.via;
      const base = { code: m.code, name: m.name, uom: m.uom, via };
      const fault = waits.find((w) => w.kind === "check");
      if (fault)
        return {
          ...base, need: fault.qty, stock: null, overdue: null, dated: null, late: null, missing: null, last: null,
          check: { cause: fault.cause!, file: "stock", row: 40 + m.n, deliveries: m.fault === "incoming_differs" ? 420 : null, stockReport: m.fault === "incoming_differs" ? 385.5 : null, next: m.fault === "unit" ? `Give ${m.code} one unit in Odoo: the orders ask in ${m.uom}, and the stock counts in PC.` : m.fault === "no_stock" ? `Add ${m.code} to the stock report.` : `See in Odoo which deliveries of ${m.code} are still open, and correct the other figure.` },
        };
      const [overdue, dated, missing] = [sum("confirm"), sum("advance"), sum("buy")];
      const stock = m.uom === "PC" ? o.row.n % 3 : (o.row.n % 5) * 2.5;
      const last = waits.map((w) => w.delivery && !lateBy(w.delivery) && usableOn(w.delivery.due)).filter(Boolean).at(-1);
      return { ...base, need: Math.round((stock + overdue + dated + missing) * 100) / 100, stock, overdue, dated, late: dated, missing, last: last || null, check: null };
    });
    const free = MATERIALS.filter((m) => !m.fault && !by.has(m) && m.code !== "PW-0001").filter((m) => (m.n + o.row.n) % 7 === 0);
    return [
      ...held,
      ...free.map((m): OrderLine => {
        const need = m.uom === "PC" ? 4 : 27.35;
        const dated = o.row.step === "way" ? 2 : 0;
        return { code: m.code, name: m.name, uom: m.uom, via: "", need, stock: need - dated, overdue: 0, dated, late: 0, missing: 0, last: dated ? o.row.ready : null, check: null };
      }),
    ];
  }

  one(n: number): OrderDetail | null {
    const o = this.orders.find((x) => x.row.n === n);
    if (!o) return null;
    const todo = o.waits.flatMap((w): Todo[] => {
      const m = w.material;
      const base = { key: w.key, material: m?.code ?? "", name: m?.name ?? "", uom: m?.uom ?? "", held: null, supplier: w.delivery ? SUPPLIERS[w.delivery.material.supplier]!.name : "" };
      const d = w.delivery;
      const act: Todo = {
        ...base, kind: w.kind, qty: w.kind === "check" || w.kind === "start" ? null : w.qty, by: w.kind === "buy" || w.kind === "advance" ? lastDay(o.row.start) : null,
        delivery: d ? { po: d.po, transfer: d.transfer, row: d.row, due: d.due } : null, days: d ? lateBy(d) || null : null, still: !!d && lateBy(d) > 60,
      };
      return w.kind === "buy" && m?.held ? [{ ...act, kind: "hold", qty: Math.min(m.held, w.qty), held: m.held, by: null }, { ...act, held: m.held }] : [act];
    });
    const parent = this.orders.find((x) => x.row.n === o.row.parentN);
    return {
      order: this.told(o), step: o.row.step, todo, lines: this.lines(o),
      parts: o.parts.map((p) => ({ n: p.row.n, ref: p.row.ref, step: p.row.step })),
      partOf: parent ? { n: parent.row.n, ref: parent.row.ref } : null, note: this.notes.get(o.row.ref) ?? null,
    };
  }

  /** Whoever has to answer, and what hangs on it. */
  private asked(key: string, months: number) {
    const waiting = this.in(months).filter((o) => o.waits.some((w) => w.key === key));
    const free = waiting.filter((o) => o.row.alone === key);
    const soon = free.filter((o) => o.row.start && o.row.start <= addDays(CUTOFF, 30));
    const first = waiting.map((o) => o.row.start).filter((s) => s !== null).sort()[0] ?? null;
    return { waiting, orders: waiting.length, throughParts: waiting.filter((o) => o.waits.filter((w) => w.key === key).every((w) => w.via !== o.row.ref)).length, frees: free.length, soon: soon.length, first };
  }
  /** What orders wait for of a delivery. A part and the order above it wait for the same quantity, which counts once. */
  private needed(d: Brought, months: number) {
    return this.in(months).flatMap((o) => o.waits.filter((w) => w.delivery === d && w.via === o.row.ref).map((w) => ({ ref: o.row.ref, qty: w.qty, start: o.row.start })));
  }
  private kindOf(d: Brought, months: number): Delivery["kind"] {
    const days = lateBy(d);
    return days > 60 ? "still" : days ? "date" : this.needed(d, months).length ? "earlier" : "other";
  }
  private also(o: Made, key: string): string[] {
    return [...new Set(o.waits.filter((w) => w.key !== key).map((w) => (w.delivery ? SUPPLIERS[w.delivery.material.supplier]!.name || w.delivery.po : (w.material?.code ?? o.row.ref))))];
  }
  private deliveriesOf = (key: string) => (this.orders.length ? DELIVERIES.filter((d) => keyOfDelivery(d) === key) : []);

  buying(months: number): Buying {
    const keys = this.orders.length ? [...new Set(DELIVERIES.map(keyOfDelivery))] : [];
    const calls = keys.map((key): Call => {
      const of = this.deliveriesOf(key);
      const count = (...kinds: Delivery["kind"][]) => of.filter((d) => kinds.includes(this.kindOf(d, months))).length;
      const s = SUPPLIERS[of[0]!.material.supplier]!;
      const { orders, throughParts, frees, soon, first } = this.asked(key, months);
      return {
        key, supplier: s.name, country: s.country, origin: s.origin, dates: count("still", "date"), still: count("still"), earlier: count("earlier"), others: count("other"),
        oldest: Math.max(...of.map(lateBy)) || null, orders, throughParts, frees, soon, first, copied: this.notes.get(key) ?? null, pos: [...new Set(of.map((d) => d.po))], materials: [...new Set(of.map((d) => d.material.code))],
      };
    });
    const buy = MATERIALS.flatMap((m): ToBuy[] => {
      const { orders, frees, soon, first } = this.asked(`buy:${m.code}|${m.uom}`, months);
      return orders ? [{ n: m.n, code: m.code, uom: m.uom, name: m.name, qty: this.toBuy(m, months), by: lastDay(first), held: m.held, orders, frees, soon, first }] : [];
    });
    const hold = MATERIALS.flatMap((m): OnHold[] => {
      const { orders, first } = this.asked(`buy:${m.code}|${m.uom}`, months);
      const short = this.toBuy(m, months);
      const relief = Math.min(m.held, short);
      return m.held && short ? [{ n: m.n, code: m.code, uom: m.uom, name: m.name, held: m.held, short, relief, rest: Math.round((short - relief) * 100) / 100, orders, first }] : [];
    });
    const day = (d: string | null) => d ?? "9999";
    return {
      calls: calls.filter((c) => c.dates || c.earlier).sort((a, b) => b.soon - a.soon || b.frees - a.frees || b.orders - a.orders || day(a.first).localeCompare(day(b.first))),
      buy: buy.sort((a, b) => (a.by ?? "").localeCompare(b.by ?? "")),
      hold: hold.sort((a, b) => day(a.first).localeCompare(day(b.first))),
    };
  }
  toBuy(m: Material, months: number): number {
    const each = this.in(months).flatMap((o) => o.waits.filter((w) => w.kind === "buy" && w.material === m && w.via === o.row.ref).map((w) => w.qty));
    return Math.round(each.reduce((s, q) => s + q, 0) * 100) / 100;
  }

  supplier(key: string, months: number): SupplierDetail | null {
    const of = this.deliveriesOf(key);
    if (!of.length) return null;
    const order = ["still", "date", "earlier", "other"];
    const deliveries = of
      .map((d): Delivery => {
        const serves = this.needed(d, months);
        const kind = this.kindOf(d, months);
        const needed = Math.round(serves.reduce((s, x) => s + x.qty, 0) * 100) / 100;
        const target = kind === "earlier" ? lastDay(serves.map((s) => s.start).filter((s) => s !== null).sort()[0] ?? null) : null;
        return {
          transfer: d.transfer, po: d.po, row: d.row, material: d.material.code, name: d.material.name, uom: d.material.uom, open: Math.round((needed + d.extra) * 100) / 100, needed, due: d.due,
          days: lateBy(d) || null, usable: lateBy(d) ? null : usableOn(d.due), target, daysEarlier: target ? daysBetween(target, d.due) : null, kind, serves: serves.map(({ ref, qty }) => ({ ref, qty })),
        };
      })
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.due.localeCompare(b.due));
    const line = (d: Delivery) => `- ${d.po}: ${d.material}, ${d.name}, ${d.open} ${d.uom}, `;
    const part = (kind: Delivery["kind"], says: string, end: (d: Delivery) => string) => {
      const some = deliveries.filter((d) => d.kind === kind);
      return some.length ? [`${says}\n${some.map((d) => line(d) + end(d)).join("\n")}`] : [];
    };
    const message = [
      `Dear ${SUPPLIERS[of[0]!.material.supplier]!.name || "Sir or Madam"},`,
      ...part("still", "These are more than 60 days late. Are they still coming, and when?", (d) => `was due ${d.due}`),
      ...part("date", "These are late. Please give a new date:", (d) => `was due ${d.due}`),
      ...part("earlier", "Please deliver earlier than planned:", (d) => `due ${d.due}, needed ${d.target ? `by ${d.target}` : "as soon as possible"}`),
      "Thank you.",
    ].join("\n\n");
    return { message, deliveries, orders: this.waiting(key, months) };
  }
  private waiting = (key: string, months: number): Waiting[] =>
    this.asked(key, months).waiting.map((o) => ({ n: o.row.n, ref: o.row.ref, start: o.row.start, also: this.also(o, key) })).sort((a, b) => (a.start ?? "9999").localeCompare(b.start ?? "9999"));

  bought(n: number, months: number): BuyDetail | null {
    const row = this.buying(months).buy.find((m) => m.n === n);
    if (!row) return null;
    const key = `buy:${row.code}|${row.uom}`;
    const orders = this.waiting(key, months).map((w) => ({ ...w, qty: this.orders.find((o) => o.row.n === w.n)!.waits.find((x) => x.key === key)!.qty }));
    return { request: `${row.code}  ${row.name}\nQuantity: ${row.qty} ${row.uom}\nNeeded ${row.by ? `by ${row.by}` : "as soon as possible"}`, qty: row.qty, by: row.by, held: row.held, orders };
  }

  today(months: number): Today {
    const { calls, buy } = this.buying(months);
    const rows = this.in(months).map((o) => o.row);
    const old = addDays(CUTOFF, -30);
    const start = rows.filter((r) => r.step === "ready" && r.passed);
    const asked = calls.flatMap((c) => this.deliveriesOf(c.key).filter((d) => this.kindOf(d, months) !== "other"));
    const answers: Answer[] = [
      ...calls.filter((c) => c.orders).map((c): Answer => ({
        key: c.key, who: "supplier", name: c.supplier, about: `${c.materials.join(", ")}${c.oldest ? `. The oldest is ${c.oldest} days late` : ""}`,
        ask: [c.dates && `${c.dates} new ${c.dates > 1 ? "dates" : "date"}`, c.earlier && `${c.earlier} earlier ${c.earlier > 1 ? "days" : "day"}`].filter(Boolean).join(", "),
        soon: c.soon, later: c.frees - c.soon, wait: c.orders, first: c.first,
      })),
      ...buy.map((m): Answer => ({ key: `buy:${m.code}|${m.uom}`, who: "purchasing", name: "", about: `${m.code} ${m.name}`, ask: `Buy ${m.qty} ${m.uom}`, soon: m.soon, later: m.frees - m.soon, wait: m.orders, first: m.first })),
    ].sort((a, b) => b.soon - a.soon || b.later - a.later || b.wait - a.wait || (a.first ?? "9999").localeCompare(b.first ?? "9999"));
    const groups = new Map<string, Readiness>();
    for (const r of rows) {
      const at = `${r.group}|${r.status}`;
      const g = groups.get(at) ?? { group: r.group, state: r.status, orders: 0, unconfirmed: 0 };
      groups.set(at, { ...g, orders: g.orders + 1, unconfirmed: g.unconfirmed + (r.held.some((h) => h.kind === "confirm") ? 1 : 0) });
    }
    return {
      start: { ready: start.length, old: start.filter((r) => r.start! < old).length },
      call: { suppliers: calls.length, deliveries: asked.length, waited: asked.filter((d) => this.needed(d, months).length).length, orders: rows.filter((r) => r.held.some((h) => h.kind === "confirm" || h.kind === "advance")).length },
      buy: buy.length, check: rows.filter((r) => r.step === "check").length, answers, readiness: [...groups.values()],
    };
  }
}
