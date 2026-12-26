/** Kept views (T088): what one holds of a page, and what of it a page still has. How they are chosen and kept stands in KeptViews.tsx. */
import { emptyState, type TableState } from "hadi-ui";
import type { KeptState } from "./api/views";
import { asked, countOf, isRange, monthsAfter, REACH } from "./range";

/**
 * What a view holds of the address of each page: its filters, groups and periods. Neither the row that is open nor a plan.
 * The server refuses anything else (`PAGES` in backend/planning/kept.py); a test there holds the two together. A report
 * says its own filters (`REPORT_NAMES` and those of the server).
 */
export const PAGES: Record<string, readonly string[]> = {
  materials: ["view", "q", "category", "do", "mark", "by", "from", "months", "show"],
  plan: ["q", "mark", "months"],
  orders: ["view", "q", "start", "held", "kind", "group", "odoo", "material", "alone", "unconfirmed", "mark", "months", "show"],
  shortages: ["q", "category", "group", "sec", "action", "mark", "months"],
  procurement: ["view", "q", "action", "origin", "country", "supplier", "material", "months"],
};
export const REPORT_PAGE = (id: string) => `report-${id}`;
export const REPORT_NAMES = ["q", "months", "by"] as const;

type Head = { id: string; header: string };
/** Material Explorer has a column for each period that is shown, so one of them is there or not by the choice of the period. */
const PERIOD = /^([dibp]\d+|carried)$/;
const named = ({ sort, order, filters, hidden, widths }: KeptState["table"]) => new Set([...sort.map((s) => s.id), ...order, ...Object.keys(filters), ...Object.keys(hidden), ...Object.keys(widths)]);

/** How a page is set up now. `columns`: those it has; what is said of any other is left out. `null`: not known, so all of it stays. */
export function stateOf(names: readonly string[], get: (name: string) => string, table: TableState, columns: Head[] | null): KeptState {
  const at = Object.fromEntries(names.flatMap((n) => (get(n) ? [[n, get(n)]] : [])));
  const fits = fitted({ at, table, heads: {} }, columns).table;
  const heads = new Map(columns?.map((c) => [c.id, c.header]));
  return { at, table: fits, heads: Object.fromEntries([...named(fits)].flatMap((id) => (heads.has(id) && !PERIOD.test(id) ? [[id, heads.get(id)!]] : []))) };
}

/**
 * A range of one's own in a view, when the plan in use does not reach over all of it: it was kept with files of before
 * (T106). `first`: the day of the files. Material Explorer has it in two parts, and shortens one that ends too late itself.
 */
function outOf(at: KeptState["at"], first?: string): Past | null {
  const { from, months: said = "" } = at;
  const range = from ? { from, months: countOf(said) } : isRange(said) ? asked(said) : {};
  if (!first || !range.from) return null;
  const skip = monthsAfter(first).findIndex((m) => m.slice(0, 7) === range.from);
  return skip >= 0 && (from || skip + range.months! <= REACH) ? null : { from: range.from, months: range.months };
}
/** `months`: as many as were asked for, or as many as a plan opens with. */
interface Past {
  from: string;
  months?: number;
}

export interface Fits extends Pick<KeptState, "at" | "table"> {
  /** What the columns were called that the page has not. */
  gone: string[];
  /** How many more there were whose name nobody knows: what they are called inside is never shown. */
  unnamed: number;
  /** The range that the plan does not have. */
  past: Past | null;
}
/** What of a view the page and the plan in use still have. */
export function fitted({ at, table, heads }: KeptState, columns: Head[] | null, first?: string): Fits {
  const past = outOf(at, first);
  const there = (id: string) => !columns || PERIOD.test(id) || columns.some((c) => c.id === id);
  const lost = [...named(table)].filter((id) => !there(id));
  const only = <T,>(of: Record<string, T>) => Object.fromEntries(Object.entries(of).filter(([id]) => there(id)));
  return {
    at: past ? Object.fromEntries(Object.entries(at).filter(([n]) => n !== "from" && n !== "months")) : at,
    table: {
      sort: table.sort.filter((s) => there(s.id)),
      order: table.order.filter(there),
      filters: Object.fromEntries(Object.entries(only(table.filters)).filter(([, of]) => of.length)),
      hidden: only(table.hidden),
      widths: Object.fromEntries(Object.entries(only(table.widths)).map(([id, w]) => [id, Math.round(w)])),
    },
    gone: lost.flatMap((id) => heads[id] ?? []),
    unnamed: lost.filter((id) => !heads[id]).length,
    past,
  };
}

const sorted = (of: object) => Object.entries(of).sort(([a], [b]) => (a < b ? -1 : 1));
/** Whether two are the same set-up, whichever was chosen first in it. */
export const same = (a: Pick<KeptState, "at" | "table">, b: Pick<KeptState, "at" | "table">): boolean => {
  const said = ({ at, table: { sort, order, filters, hidden, widths } }: Pick<KeptState, "at" | "table">) => JSON.stringify([sorted(at), sort, order, sorted(filters), sorted(hidden), sorted(widths)]);
  return said(a) === said(b);
};

/** What the table begins with when a view is chosen, or none. */
export const tableOf = (state?: Pick<KeptState, "table">): TableState => ({ ...emptyState, ...state?.table, page: 1 });
/** The address of a page under a view, or without one: what was chosen before goes, and so do an open row and the time that a chart was looked at (`near`). */
export const addressOf = (names: readonly string[], state?: Pick<KeptState, "at">): Record<string, string | null> => ({
  ...Object.fromEntries(names.map((n) => [n, state?.at[n] ?? null])),
  open: null,
  part: null,
  near: null,
});
