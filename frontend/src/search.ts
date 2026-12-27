import { fold } from "hadi-ui";
import type { ApiError } from "./api/call";
import { find, LEAST, type Found, type Named, type Some, type Source } from "./api/find";
import { materials, type Condition } from "./api/materials";
import { isOpen, to } from "./addresses";
import type { Months } from "./range";
import { isOn } from "./switches";
import { NO_SEC } from "./words";
import { BRINGS, FIND, IDLE_ROW, NAMED } from "./words/find";
import { STATE } from "./words/orders";

/** What was typed, or a name that is held against it: with one space between the words and none around them. A lengthening mark of Arabic that stood alone leaves nothing behind, and counts as no letter (`typed` of the server). */
export const typed = (text: string) => fold(text).split(/\s+/).filter(Boolean).join(" ");
const wordsIn = (text: string) => fold(text).split(/\s+/).filter(Boolean);
/** Whether every word that was typed is somewhere in a text, in any order and in small or large letters. The server compares in the same way (backend/planning/search.py). */
export function wordsOf(text: string): (...within: string[]) => boolean {
  const words = wordsIn(text);
  return (...within) => {
    const all = fold(within.join(" "));
    return words.every((w) => all.includes(w));
  };
}
/**
 * The same for the rows of a list, by what each says. A text without its accents and capitals takes longer to make than
 * to search, and a list asks all of its rows at every letter: so it is made once for each row, and goes away with it.
 */
export function rowsBy<T extends object>(says: (row: T) => string): (text: string) => (row: T) => boolean {
  const said = new WeakMap<T, string>();
  return (text) => {
    const words = wordsIn(text);
    if (!words.length) return () => true;
    return (row) => {
      let all = said.get(row);
      if (all === undefined) said.set(row, (all = fold(says(row))));
      return words.every((w) => all.includes(w));
    };
  };
}
type Sorted = { code: string; name: string; category: string };
/** The path of a category stands with spaces around its slashes, and is typed without them as often. */
const plain = (text: string) => text.replace(/\s*\/\s*/g, "/");
const inAll = rowsBy((m: Sorted) => plain(`${m.code} ${m.name} ${m.category}`));
const inOwn = rowsBy((m: Sorted) => plain(`${m.code} ${m.name}`));
/** The same for a material, by its code, its name and the path of its category: "bushing 36" finds "Bushing, 36 kV". */
export const finder = (text: string) => inAll(plain(text));
const owner = (text: string) => inOwn(plain(text));
/** The same materials, those first whose own code or name holds every word: a part of a category can be in hundreds. */
export function nearest<T extends Sorted>(text: string, rows: T[]): T[] {
  const own = owner(text);
  const found = rows.filter(finder(text));
  return [...found.filter(own), ...found.filter((r) => !own(r))];
}

/** What Ctrl and K finds. Without an address it only says something. */
export interface Hit {
  id: string;
  label: string;
  group: string;
  href?: string;
}
type Material = Sorted & { n: number; uom: string; conditions: Condition[] };
/** One code in two units is two materials. */
const nameOf = (r: Material, all: Material[]) => `${r.code}  ${r.name}${all.some((o) => o !== r && o.code === r.code) ? `, in ${r.uom}` : ""}`;

/** `shown`: the months of the page the person is on; the search keeps them. `months`: those a page opens with. */
export async function search(text: string, revision: number, months: number, shown?: Months): Promise<Hit[]> {
  if (isOn("find")) return everything(text.trim(), revision, months, shown);
  const { rows } = await materials(revision, months).catch((e: ApiError) => ({ rows: e.message }));
  if (typeof rows === "string") return [{ id: "fault", label: FIND.materialsFailed(rows), group: FIND.materials }];
  const found = nearest(text, rows).slice(0, 20);
  return found.map((r) => ({ id: `m${r.n}`, label: nameOf(r, found), group: FIND.materials, href: to.material(r, shown) }));
}

// ------------------------------------------------------------------ everything there is (T066)

const SHOWN = 8; // of each kind, as the server does
const PERIODS = [3, 6, 9, 12];

/** One kind of thing that was found, under its own heading. */
interface Kind {
  label: string;
  total: number;
  hits: Omit<Hit, "group">[];
  /** One of it is just what was typed, so it stands before the other kinds. */
  exact: boolean;
}

async function everything(text: string, revision: number, months: number, shown?: Months): Promise<Hit[]> {
  if (typed(text).length < LEAST) return [];
  const [ours, theirs] = await Promise.all([
    materials(revision, months).then(({ rows }) => rows, (e: ApiError) => e.message),
    find(text, revision).catch((e: ApiError) => e.message),
  ]);
  const kinds = [...(typeof theirs === "string" ? [] : fromServer(theirs, text, months, shown))];
  if (typeof ours !== "string") kinds.splice(1, 0, ofMaterials(ours, text, shown));
  const there = kinds.filter((k) => k.hits.length);
  const hits = [...there.filter((k) => k.exact), ...there.filter((k) => !k.exact)].flatMap((k) =>
    k.hits.map((h): Hit => ({ ...h, group: k.total > k.hits.length ? FIND.some(k.label, k.hits.length, k.total.toLocaleString("en-US")) : k.label })),
  );
  const faults = [typeof ours === "string" && FIND.materialsFailed(ours), typeof theirs === "string" && FIND.failed(theirs)].filter((f) => f !== false);
  return [
    ...hits,
    ...faults.map((label, i) => ({ id: `fault${i}`, label, group: "Not searched" })),
    ...(hits.length || faults.length ? [] : [{ id: "nothing", label: FIND.nothingSays(text), group: FIND.nothing }]),
  ];
}

const isExact = (text: string) => {
  const whole = typed(text);
  return (name: string) => typed(name) === whole;
};
/** What was typed whole first, then what begins with it, then what has it in its own name, then those whose category does. */
function ofMaterials(rows: Material[], text: string, shown?: Months): Kind {
  const [exact, begins] = [isExact(text), typed(text)];
  const rank = (r: Material) => (exact(r.code) ? 0 : typed(r.code).startsWith(begins) ? 1 : 2);
  const all = nearest(text, rows).sort((a, b) => rank(a) - rank(b));
  const some = all.slice(0, SHOWN);
  return { label: FIND.materials, total: all.length, exact: some.some((r) => exact(r.code)), hits: some.map((r) => ({ id: `m${r.n}`, label: nameOf(r, all), href: to.material(r, shown) })) };
}

/** The other kinds, each in the order of the server. A link leads to where the thing is seen, in months that hold it. */
function fromServer(f: Found, text: string, months: number, shown?: Months): Kind[] {
  const exact = isExact(text);
  /** The months of the page the person is on, or the fewest that hold it: whether a range of one's own does is not known here. */
  const wide = (needed: number) => (typeof shown !== "string" && (shown ?? months) >= needed ? shown : PERIODS.find((m) => m >= needed));
  /** `first`: what stands first where that is not the name it is typed by. */
  const kind = <T>(label: string, some: Some<T>, name: (r: T) => string, says: (r: T) => string, href: (r: T) => string | undefined, first = name): Kind => ({
    label,
    total: some.total,
    exact: some.rows.some((r) => exact(name(r))),
    hits: some.rows.map((r, i) => {
      const at = href(r);
      return { id: `${label}${i}`, label: `${first(r)}  ${says(r)}`.trim(), href: at && isOpen(at) ? at : undefined };
    }),
  });
  const orders = (r: Named) => (r.months === null ? undefined : to.orders({ q: r.name, months: wide(r.months) }));
  const source = (r: Source) => (r.months !== null ? to.supplier(r.key, wide(r.months)) : !r.material ? undefined : r.material.asked ? to.material(r.material, shown) : to.idle(r.material));
  return [
    kind(FIND.orders, f.orders, (r) => r.ref, (r) => `${r.sec ? r.ref : NO_SEC}, ${STATE[r.status].label}`, (r) => to.order(r.ref, shown), (r) => r.sec || r.ref),
    kind(FIND.idle, f.idle, (r) => r.code, (r) => `${r.name}, ${IDLE_ROW(r)}`, (r) => to.idle(r)),
    kind(FIND.suppliers, f.suppliers, (r) => r.supplier, (r) => (r.months === null ? BRINGS(r) : ""), source),
    kind(FIND.purchaseOrders, f.purchaseOrders, (r) => r.po, (r) => [r.supplier, r.months === null && BRINGS(r)].filter(Boolean).join(", "), source),
    kind(FIND.salesLines, f.salesLines, (r) => r.name, NAMED, orders),
    kind(FIND.secs, f.secs, (r) => r.name, NAMED, orders),
  ];
}
