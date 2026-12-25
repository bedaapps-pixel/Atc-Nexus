/** What stands in the ring of an order, a material, a supplier and a page. The places never change: what cannot be pressed says why. */
import type { Format } from "hadi-ui";
import { CalendarClock, ChartColumn, ClipboardCheck, ClipboardList, ClipboardPen, Copy, FileDown, Gauge, History, LayoutGrid, Mail, Maximize2, Minimize2, Moon, PackageX, PanelLeft, PanelRightOpen, Phone, Plus, Presentation, Search, Settings2, ShoppingCart, Sparkles, Sun, Sunrise, Truck, UserRoundPlus, Workflow } from "lucide-react";
import type { ReactNode } from "react";
import { ofKey, to, type Thing } from "../addresses";
import type { Buying } from "../api/buying";
import { keyOf } from "../api/materials";
import type { OrderRow } from "../api/orders";
import { MOST, type Macro, type Ring } from "../api/ring";
import type { Months } from "../range";
import { FULL, ORDERS } from "../words";
import { STATE, TODO } from "../words/orders";
import { ASK, GENERAL, MACROS, MATERIAL, OFF, ORDER, RING, SUPPLIER, TASK, WHOLE } from "../words/ring";
import type { RingAbout, RingItem } from "./ActionRing";
import { RingIcon } from "./RingIcon";
import { nameOf } from "./things";

/** What was read of the thing under the pointer. */
export interface Facts {
  /** Nothing is known yet, or nothing will be: the pieces that hang on it say so. */
  waits: string;
  /** Null: not among the open orders that a plan reaches. */
  order?: OrderRow | null;
  /** Null: it was not read in this window, so nothing is said of it, and what hangs on it can be pressed. */
  buying?: Buying | null;
}
export interface Doing {
  go: (href: string) => void;
  copy: (text: string) => void;
  /** Left out, as the two after it: the account may not. */
  ask?: (of: Thing) => void;
  task?: (of: Thing) => void;
  say?: (of: OrderRow) => void;
}
interface Around extends Doing {
  /** Left out: those a plan opens with. */
  months?: Months;
  format: Format;
  facts: Facts;
  /** The ring of the page: the last piece of every other one. */
  page: RingItem[];
}

/** The first of every ring. */
const asks = (says: string, ask: (() => void) | undefined): RingItem => ({ id: "ai", label: ASK.label, says: ASK.says(says), icon: <Sparkles />, off: ask ? undefined : OFF.ask, run: ask });
const asksOf = (of: Thing, { ask }: Doing) => asks(nameOf(of), ask && (() => ask(of)));
const task = (of: Thing, { task: give }: Doing): RingItem => ({ id: "task", ...TASK, says: TASK.says(nameOf(of)), icon: <UserRoundPlus />, off: give ? undefined : OFF.tasks, run: () => give?.(of) });
const copies = (of: Thing, { label, says }: { label: string; says: (name: string) => string }, { copy }: Doing): RingItem => ({ id: "copy", label, says: says(nameOf(of)), icon: <Copy />, run: () => copy(nameOf(of)) });
const whole = (items: RingItem[]): RingItem => ({ id: "page", ...WHOLE, icon: <LayoutGrid />, items });

function ofOrder(of: Thing, around: Around): [RingAbout, RingItem[]] {
  const { months, facts, go, say } = around;
  const { order } = facts;
  const unknown = facts.waits || (order ? "" : OFF.far);
  const held = order?.held ?? [];
  const holds = held.find((h) => h.material && h.uom);
  const material = holds && { code: holds.material, uom: holds.uom };
  /** Whom to ask, or what to buy: what stands first of it. */
  const answer = held.find((h) => h.kind === "confirm" || h.kind === "advance" || (h.kind === "buy" && h.material));
  const none = unknown || (held.length ? ORDER.why.data : undefined);
  const ask: RingItem = answer?.kind === "buy"
    ? { id: "ask", label: ORDER.buy.label, says: ORDER.buy.says(answer.material), icon: <ShoppingCart />, run: () => go(to.procurement({ view: "material", months, open: keyOf({ code: answer.material, uom: answer.uom }) })) }
    : { id: "ask", label: answer ? TODO[answer.kind].label : ORDER.ask.label, says: ORDER.ask.says(answer?.supplier ?? ""), icon: <Mail />, off: answer ? undefined : none || ORDER.ask.free, run: () => answer && go(to.supplier(answer.key, months)) };
  return [{ kind: RING.kind.order, name: of.key, state: order && STATE[order.status].label }, [
    asksOf(of, around),
    { id: "open", ...ORDER.open, icon: <PanelRightOpen />, run: () => go(to.order(of.key, months)) },
    { id: "why", label: ORDER.why.label, says: ORDER.why.says(material?.code ?? ""), icon: <PackageX />, off: material ? undefined : none || ORDER.why.free, run: () => material && go(to.short(material, months)) },
    ask,
    { id: "say", label: ORDER.say.label, says: ORDER.say.says, icon: <ClipboardPen />, off: !say ? OFF.reasons : unknown || (order!.status === "ready" && order!.passed ? undefined : ORDER.say.not), run: () => say?.(order!) },
    copies(of, ORDER.copy, around),
    task(of, around),
    whole(around.page),
  ]];
}

function ofMaterial(of: Thing, around: Around): [RingAbout, RingItem[]] {
  const { months, facts, format, go } = around;
  const material = ofKey(of.key);
  const mine = facts.buying?.materials.find((m) => m.code === material.code && m.uom === material.uom);
  const unused = of.idle ? MATERIAL.idle : undefined;
  return [{ kind: RING.kind.material, name: material.code, state: mine?.orders ? MATERIAL.waits(format.count(mine.orders, ORDERS), mine.orders === 1) : undefined }, [
    asksOf(of, around),
    { id: "open", ...MATERIAL.open, icon: <PanelRightOpen />, run: () => go(of.idle ? to.idle(material) : to.material(material, months)) },
    { id: "why", ...MATERIAL.why, icon: <ChartColumn />, off: unused, run: () => go(to.short(material, months)) },
    { id: "ask", label: MATERIAL.ask.label, says: MATERIAL.ask.says, icon: <ShoppingCart />, off: unused ?? (facts.waits || (mine || !facts.buying ? undefined : MATERIAL.ask.free)), run: () => go(to.procurement({ view: "material", months, open: of.key })) },
    { id: "wait", ...MATERIAL.wait, icon: <ClipboardList />, off: unused, run: () => go(to.waiting(material, months)) },
    copies(of, MATERIAL.copy, around),
    task(of, around),
    whole(around.page),
  ]];
}

function ofSupplier(of: Thing, around: Around): [RingAbout, RingItem[]] {
  const { months, facts, format, go } = around;
  const name = nameOf(of);
  const call = facts.buying?.calls.find((c) => c.key === of.key);
  return [{ kind: RING.kind.supplier, name, state: call?.dates ? SUPPLIER.late(format.number(call.dates)) : undefined }, [
    asksOf(of, around),
    { id: "open", ...SUPPLIER.open, icon: <Mail />, run: () => go(to.supplier(of.key, months)) },
    { id: "why", label: SUPPLIER.why.label, says: SUPPLIER.why.says(name), icon: <CalendarClock />, off: facts.waits || (call?.dates || !facts.buying ? undefined : SUPPLIER.why.free), run: () => go(to.procurement({ months, supplier: of.key, action: "late" })) },
    { id: "ask", label: SUPPLIER.lines.label, says: SUPPLIER.lines.says(name), icon: <Truck />, run: () => go(to.procurement({ months, supplier: of.key })) },
    { id: "wait", ...SUPPLIER.wait, icon: <ClipboardList />, run: () => go(to.orders({ months, held: of.key })) },
    copies(of, SUPPLIER.copy, around),
    task(of, around),
    whole(around.page),
  ]];
}
const OF = { order: ofOrder, material: ofMaterial, supplier: ofSupplier };
export const piecesOf = (of: Thing, around: Around) => OF[of.kind](of, around);

// ------------------------------------------------------------------ the page

export interface PageLink {
  href: string;
  label: string;
  icon: ReactNode;
}
export interface AroundPage {
  go: (href: string) => void;
  /** The address the person is on, without what was chosen there. */
  here: string;
  pages: PageLink[];
  theme: "light" | "dark";
  onTheme: (to: "light" | "dark") => void;
  /** The other number of months that a press shows. None: the page has no such choice. */
  months?: { other: number; show: () => void };
  /** The list over the whole window. None: no list stands on the page. */
  full?: { on: boolean; turn: () => void };
  /** None: there is no side menu to make wide. */
  onMenu?: () => void;
  mayExport: boolean;
  onExcel?: () => void;
  onSearch: () => void;
  /** What is open on the page. Empty: nothing is. */
  stands: string;
  /** Left out: the account may not. */
  onAsk?: () => void;
  last: { name: string; href: string } | null;
  /** What was kept. Null: it could not be read. */
  ring: Ring | null;
  /** A macro is being made: another one would lose what was added to it. */
  making: boolean;
  onMacro: (macro: Macro) => void;
  /** The steps of this one are looked up when it starts: they are the suppliers that are late by then. */
  onRound: () => void;
  onMake: () => void;
  onChoose: () => void;
}
const READY: Record<"morning" | "meeting", Macro> = {
  morning: { id: "morning", label: MACROS.morning.label, steps: [to.procurement({ action: "late" }), to.orders({ view: "ready" }), to.procurement({ view: "material", action: "purchase" })].map((href, i) => ({ label: MACROS.morning.steps[i]!, href })) },
  meeting: { id: "meeting", label: MACROS.meeting.label, steps: [to.overview(), to.orders({ view: "short" }), to.shortages()].map((href, i) => ({ label: MACROS.meeting.steps[i]!, href })) },
};
/** The seven places of a ring that nobody has touched. */
export const START = ["ai", "morning", "go", "show", "excel", "search", "last"];
/** What a place says that Nexus does not know (any more), such as a macro that was deleted: the first of those that stand nowhere. */
export function placed(places: string[], known: (id: string) => boolean): string[] {
  const all = places.length ? places : START;
  const free = START.filter((id) => !all.includes(id));
  return all.map((id) => (known(id) ? id : free.shift()!));
}

/** Everything that can stand in the ring of a page, by its id. */
export function catalogue(a: AroundPage): Record<string, RingItem> {
  const { go, theme, months, full, last } = a;
  const other = theme === "dark" ? "light" : "dark";
  const macro = (m: Macro, icon: ReactNode): RingItem => ({ id: m.id, label: m.label, says: MACROS.steps(m.steps.map((s) => s.label)), icon, off: a.making ? OFF.making : undefined, run: () => a.onMacro(m) });
  const show: RingItem[] = [
    { id: "theme", label: GENERAL.theme[other], says: GENERAL.theme.says(other), icon: other === "light" ? <Sun /> : <Moon />, run: () => a.onTheme(other) },
    { id: "months", label: GENERAL.months.label(months?.other ?? 12), says: GENERAL.months.says(months?.other ?? 12), icon: <CalendarClock />, off: months ? undefined : OFF.months, run: months?.show },
    { id: "full", label: FULL.label(!!full?.on), says: FULL.says(!!full?.on), icon: full?.on ? <Minimize2 /> : <Maximize2 />, off: full ? undefined : OFF.list, run: full?.turn },
    ...(a.onMenu && !full?.on ? [{ id: "menu", ...GENERAL.menu, icon: <PanelLeft />, run: a.onMenu }] : []),
  ];
  const all: RingItem[] = [
    asks(a.stands || ASK.page, a.onAsk),
    macro(READY.morning, <Sunrise />),
    { id: "go", label: GENERAL.go.label, says: GENERAL.go.says, icon: <LayoutGrid />, items: a.pages.map(({ href, label, icon }) => ({ id: href, label, icon, says: href === a.here ? GENERAL.go.here : GENERAL.go.opens(label), run: () => go(href) })) },
    { id: "show", ...GENERAL.show, icon: <Settings2 />, items: show },
    { id: "excel", ...GENERAL.excel, icon: <FileDown />, off: !a.mayExport ? OFF.export : a.onExcel ? undefined : OFF.files, run: a.onExcel },
    { id: "search", ...GENERAL.search, icon: <Search />, run: a.onSearch },
    { id: "last", label: GENERAL.last.label, says: GENERAL.last.says(last?.name ?? ""), icon: <History />, off: last ? undefined : OFF.last, run: () => last && go(last.href) },
    { id: "late", ...GENERAL.late, icon: <CalendarClock />, run: () => go(to.procurement({ action: "late" })) },
    { id: "ready", ...GENERAL.ready, icon: <ClipboardCheck />, run: () => go(to.orders({ view: "ready" })) },
    { id: "buy", ...GENERAL.buy, icon: <ShoppingCart />, run: () => go(to.procurement({ view: "material", action: "purchase" })) },
    { id: "readiness", ...GENERAL.readiness, icon: <Gauge />, run: () => go(to.overview()) },
    { id: "round", label: MACROS.round.label, says: MACROS.round.says, icon: <Phone />, off: a.making ? OFF.making : undefined, run: a.onRound },
    macro(READY.meeting, <Presentation />),
    ...(a.ring?.macros ?? []).map((m) => macro(m, <Workflow />)),
  ];
  return Object.fromEntries(all.map((i) => [i.id, i]));
}
/** The ring of a page: the seven that the person chose, and the macros. */
export function piecesOfPage(a: AroundPage): RingItem[] {
  const all = catalogue(a);
  const full = (a.ring?.macros.length ?? 0) >= MOST.macros;
  const items: RingItem[] = [
    ...["morning", "round", "meeting"].map((id) => all[id]!),
    ...(a.ring?.macros ?? []).map((m) => all[m.id]!),
    { id: "new", label: MACROS.add.label, says: MACROS.add.says, icon: <Plus />, off: !a.ring ? OFF.ring : a.making ? OFF.making : full ? MACROS.add.full(MOST.macros) : undefined, run: a.onMake },
    { id: "choose", ...MACROS.choose, icon: <RingIcon />, off: a.ring ? undefined : OFF.ring, run: a.onChoose },
  ];
  return [...placed(a.ring?.places ?? [], (id) => Object.hasOwn(all, id)).map((id) => all[id]!), { id: "macros", label: MACROS.label, says: MACROS.says, icon: <Workflow />, items }];
}
