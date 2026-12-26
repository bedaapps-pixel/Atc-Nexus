/** The address of every page, with what can be chosen there. A link is made here, and the page reads the same names. */
import type { Action, Origin } from "./api/buying";
import type { ActionKind } from "./api/materials";
import type { AboutKey, TaskView } from "./api/tasks";
import type { Kind, State } from "./api/orders";
import { asked, type Months } from "./range";
import { isOn, type Switch } from "./switches";
import type { START } from "./words/orders";

export interface OrdersAt {
  /** `all` when it is left out, else a name of `VIEWS` in words/orders: a state of page 12. */
  view?: State | "all";
  months?: Months;
  q?: string;
  /** A name of the filter, a month such as `2027-01`, or `none`: those without a Start. */
  start?: keyof typeof START | "none" | `${number}-${number}`;
  /** The `key` of an answer: only those it holds. With `kind` only where that is what it holds them by, such as `confirm`: the orders beside a supplier on Overview. `holds` in api/orders asks both. */
  held?: string;
  kind?: Kind;
  /** Only those that one answer frees. */
  alone?: boolean;
  /** Inside Data Issue: only those that wait for a confirmed date. */
  unconfirmed?: boolean;
  /** One or several of `MARKS.choice` in words/marks. */
  mark?: string;
  /** `-`: the orders without a product group. */
  group?: string;
  /** A component, asked of the server. */
  material?: string;
  /** The `ref` of the order whose panel is open, and the part of it to begin at: a kind of `TODO`. */
  open?: string;
  part?: string;
}
export interface ProcurementAt {
  /** `supplier` when it is left out. */
  view?: "supplier" | "material" | "likely";
  months?: Months;
  q?: string;
  action?: Action;
  origin?: Origin;
  /** The key of a supplier: only the rows of that one. */
  supplier?: string;
  /** The key of a supplier, or `code|unit`. */
  open?: string;
  part?: string;
}
export interface ShortagesAt {
  /** “Earlier plans”. */
  view?: "plans";
  months?: number;
  q?: string;
  category?: string;
  group?: string;
  sec?: string;
  action?: Action;
}
export interface TasksAt {
  /** `mine` when it is left out. */
  view?: TaskView;
  q?: string;
  /** The number of whoever has them. */
  who?: number;
  /** The number of the task whose panel is open. */
  open?: number;
}
type Of = { code: string; uom: string };
/** From `code|unit`. An address that somebody wrote can lack the unit. */
export const ofKey = (key: string): Of => {
  const at = key.lastIndexOf("|");
  return at < 0 ? { code: key, uom: "" } : { code: key.slice(0, at), uom: key.slice(at + 1) };
};
/** Before `code|unit`: a `held` that is a material, and no key of an answer. */
export const OF_MATERIAL = "material:";

/** Each stands under the page of its own kind, so the menu says where one is. */
export const COMPARE: Record<Thing["kind"], string> = { order: "/orders/compare", material: "/materials/compare", supplier: "/procurement/compare" };

const address = (page: string, of: object) => {
  const said = Object.entries(of).flatMap(([k, v]): [string, string][] => (v === undefined || v === "" || v === false ? [] : k === "months" ? Object.entries(asked(v as Months)).map(([name, part]) => [name, String(part)]) : [[k, v === true ? "1" : String(v)]]));
  return said.length ? `${page}?${new URLSearchParams(said)}` : page;
};

export const to = {
  overview: (of: { months?: Months; group?: string } = {}) => address("/overview", of),
  /** The first page for a television or a meeting. */
  screen: (of: { months?: Months; group?: string } = {}) => address("/screen", of),
  /** The dashboard that a person made, by the number of their account; without one it is my own. */
  dashboard: (of?: number) => address("/overview", { view: "mine", of }),
  orders: (of: OrdersAt = {}) => address("/orders", of),
  /** One order, in the list of all of them. */
  order: (ref: string, months?: Months) => address("/orders", { view: "all", months, open: ref }),
  /** The drawing of one order. `open`: the piece of it that is in hand. */
  map: (ref: string, months?: Months) => address("/orders/map", { months, of: ref }),
  /** Two of a kind side by side, by their keys. Without the second one the page asks for it. */
  compare: (kind: Thing["kind"], a?: string, b?: string, months?: Months) => address(COMPARE[kind], { months, a, b }),
  procurement: (of: ProcurementAt = {}) => address("/procurement", of),
  supplier: (key: string, months?: Months) => address("/procurement", { months, open: key }),
  /** `part`: the figure whose sum stands on top of the panel, such as `balance:2026-12-01`. */
  material: (of: Of, months?: Months, part?: string) => address("/materials", { view: "all", months, open: `${of.code}|${of.uom}`, part }),
  /** What runs short in these months: the view that Material Explorer opens with. */
  runShort: (months?: Months) => address("/materials", { months }),
  /** The whole list of Material Explorer, or only what fits `q`. */
  materials: (of: { q?: string; months?: Months; /** What is to be done about them. */ do?: ActionKind } = {}) => address("/materials", { view: "all", ...of }),
  /** What has to be put right in the files, or whose totals differ. */
  toCheck: (months?: Months) => address("/materials", { view: "check", months }),
  /** All that is in stock and no open order asks for. */
  unasked: () => address("/materials", { view: "idle" }),
  /** One of these, found by its code and opened. */
  idle: (of: Of) => address("/materials", { view: "idle", q: of.code, open: `${of.code}|${of.uom}` }),
  /** What a supplier wrote back: the form for one of them, or the reply with this key. */
  reply: (of: { supplier: string } | { key: string }) => ("key" in of ? `/procurement/reply/${of.key}` : address("/procurement/reply", of)),
  /** The orders that wait for a material, whatever is asked about it. */
  waiting: (of: Of, months?: Months) => address("/orders", { months, held: `${OF_MATERIAL}${of.code}|${of.uom}` }),
  /** Material Plan: one material, or the list of all of them. */
  plan: (of?: Of, months?: Months) => address("/plan", { months, open: of && `${of.code}|${of.uom}` }),
  /** Why a material is short, from a list that names it: Material Plan (T101), and the panel of Material Explorer until that page is released. */
  short: (of: Of, months?: Months) => (isOn("plan") ? to.plan(of, months) : to.material(of, months)),
  shortages: (of: ShortagesAt = {}) => address("/shortages", of),
  /** The list of all reports. */
  reports: () => "/reports",
  /** One of them, or a ready-made view of one. `kept`: the number of a view that the person kept there. */
  report: (id: string, of: { months?: Months; kept?: number } = {}) => address(`/reports/${encodeURIComponent(id)}`, of),
  /** The reports and alerts that come to me by themselves, and the files that were made for me. */
  mine: () => "/reports/mine",
  /** The page of a table that the assistant reads, for the same months. */
  table: (table: string, months?: Months) =>
    table === "materials" || table === "changed_materials" ? to.materials({ months }) : table === "suppliers" ? to.procurement({ months }) : table === "changed_orders" ? to.orders({ view: "all", months }) : to.report(table, { months }),
  /** A page as a kept view names it. */
  kept: (page: string) => (page.startsWith("report-") ? to.report(page.slice("report-".length)) : `/${page}`),
  tasks: (of: TasksAt = {}) => address("/tasks", of),
  /** What a task is about: its panel, in the plan of today. A delivery is found at its material. */
  about: ({ kind, key }: AboutKey) =>
    kind === "order" ? to.order(key) : kind === "supplier" ? to.supplier(key) : kind === "report" ? to.report(key) : to.material(ofKey(kind === "delivery" ? key.slice(key.indexOf("|") + 1) : key)),
  /** What I follow. `orders` when it is left out. */
  following: (of: { view?: "orders" | "materials" } = {}) => address("/following", of),
  data: () => "/data",
  /** What may be one need, written in an order and in a reservation. */
  twice: () => "/data/twice",
  /** The list of excluded materials. */
  settings: () => "/settings",
  /** The form that excludes materials, with this one ticked in it. */
  exclude: (of: Of) => address("/settings", { open: "add", of: `${of.code}|${of.uom}` }),
  rules: () => "/settings/rules",
  /** The accounts, or one of them by its number: its panel. */
  accounts: (id?: number) => address("/settings/accounts", { open: id }),
  /** Who may do what. */
  rights: () => "/settings/rights",
  /** What the assistant may cost, and who may ask it. */
  assistant: () => "/settings/assistant",
  /** My account. */
  me: () => "/account",
  /** Who did what, or only what fits. `who`: the name to sign in with. */
  activity: (of: { who?: string; kind?: string; from?: string; to?: string; q?: string } = {}) => address("/settings/activity", of),
  /** What broke in Nexus itself. */
  faults: () => "/settings/errors",
  /** How the common tasks are done, or one of them: its `id` in words/guide.ts. */
  guide: (topic?: string) => (topic ? `/guide#${topic}` : "/guide"),
};

/** One thing that a page of Nexus opens. */
export interface Thing {
  kind: "order" | "material" | "supplier";
  /** The `ref` of an order, `code|unit` of a material, the key of a supplier: as in a task (`AboutKey`). */
  key: string;
  /** A material that no open order asks for: it stands in a list of its own. */
  idle?: boolean;
}
/** What `key` is on a page. */
export function thingOn(pathname: string, key: string | null | undefined, idle = false): Thing | null {
  if (!key) return null;
  if (pathname === "/orders") return { kind: "order", key };
  if (pathname === "/procurement" && /^(supplier|po|transfer):/.test(key)) return { kind: "supplier", key };
  if (["/materials", "/plan", "/procurement"].includes(pathname) && key.includes("|")) return { kind: "material", key, ...(idle && { idle }) };
  return null;
}
/** What an address made by `to` opens: `order`, `supplier`, `material`, `idle`, `plan`, and `about` of these. */
export function opened(href: string): Thing | null {
  const { pathname, searchParams } = new URL(href, "http://nexus");
  if (pathname === "/orders/map") return thingOn("/orders", searchParams.get("of")); // there `open` is a piece of its drawing
  return thingOn(pathname, searchParams.get("open"), searchParams.get("view") === "idle");
}

/** What each new page waits for. The pages themselves, in their order, stand in App.tsx. */
const BEHIND: Record<string, Switch> = { "/overview": "overview", "/screen": "screen", "/plan": "plan", "/orders": "orders", "/orders/map": "orders", "/orders/compare": "orders", "/materials/compare": "orders", "/procurement/compare": "procurement", "/shortages": "shortages", "/procurement": "procurement", "/procurement/reply": "reply", "/reports": "reports", "/reports/": "reports", "/reports/mine": "assistant", "/tasks": "team", "/following": "marks", "/settings": "settings", "/settings/rules": "settings", "/data/twice": "twice", "/account": "team", "/settings/accounts": "team", "/settings/rights": "team", "/settings/assistant": "assistant", "/settings/activity": "team", "/settings/errors": "team", "/guide": "team" };
/** Addresses of before. They lead to the page of today with all that was chosen in them. */
export const MOVED: Record<string, string> = { "/today": "/overview", "/buying": "/procurement" };
/** Each report has an address of its own under that of their list. */
export const pageOf = (pathname: string) => (pathname.startsWith("/procurement/reply/") ? "/procurement/reply" : pathname.startsWith("/reports/") && pathname !== "/reports/mine" ? "/reports/" : pathname);
/** The page that a visitor of an address sees. */
export const pageAt = (pathname: string) => (pathname === "/" ? "/overview" : (MOVED[pathname] ?? pageOf(pathname)));
/** Whether the page of an address is released. A link to one that is not is not shown. */
export function isOpen(href: string): boolean {
  const what = BEHIND[pageOf(href.split(/[?#]/)[0]!)];
  return !what || isOn(what);
}
