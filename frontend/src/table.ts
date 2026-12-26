import type { Column, TableState } from "hadi-ui";

/** What the table calls a cell with nothing in it. */
const NONE = "\0";
const blank = (v: unknown) => v === null || v === undefined || v === "";
const signs = new Intl.Collator(undefined, { numeric: true });

/**
 * The rows and columns that the table shows, in their order. The table gives them only to a button of its own, and
 * Export stands in the top bar: so the page holds the state of the table and asks here. It has to do as `DataTable`
 * does, and `parts.test.tsx` holds the two against each other.
 */
export function shown<T>(rows: T[], columns: Column<T>[], state: TableState): { rows: T[]; columns: Column<T>[] } {
  const by = (id: string) => columns.find((c) => c.id === id);
  const place = (c: Column<T>) => (state.order.includes(c.id) ? state.order.indexOf(c.id) : state.order.length + columns.indexOf(c));
  const ticks = Object.entries(state.filters).flatMap(([id, of]) => {
    const column = by(id);
    return column && of.length ? [{ column, of: new Set(of) }] : [];
  });
  const left = rows.filter((r) =>
    ticks.every(({ column, of }) => {
      const v = column.value(r);
      return of.has(blank(v) ? NONE : String(v));
    }),
  );
  const compare = (a: T, b: T) => {
    for (const { id, desc } of state.sort) {
      const column = by(id);
      if (!column) continue;
      const [x, y] = [column.value(a), column.value(b)];
      // A cell with nothing in it comes last, whichever way it is sorted.
      if (blank(x) || blank(y)) {
        if (blank(x) && blank(y)) continue;
        return blank(x) ? 1 : -1;
      }
      const first = typeof x === "number" && typeof y === "number" ? x - y : signs.compare(String(x), String(y));
      if (first) return desc ? -first : first;
    }
    return 0;
  };
  return {
    rows: state.sort.length ? [...left].sort(compare) : left,
    columns: [...columns].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || place(a) - place(b)).filter((c) => !(state.hidden[c.id] ?? c.hidden)),
  };
}

/** In how many heads of a table something is ticked, and the table without any of it. */
export const ticksIn = ({ filters }: TableState): number => Object.values(filters).filter((of) => of.length).length;
export const unticked = (state: TableState): TableState => ({ ...state, filters: {}, page: 1 });

/** The ticks in the heads of a table, in words: “Waiting: 2 or 3”. An Excel file says with them which rows it holds. */
export const ticked = <T>(columns: Column<T>[], state: TableState, day: (iso: string) => string): string[] =>
  Object.entries(state.filters)
    .filter(([, of]) => of.length)
    .map(([id, of]) => `${columns.find((c) => c.id === id)?.header ?? id}: ${of.map((v) => (v === NONE ? "—" : /^\d{4}-\d\d-\d\d$/.test(v) ? day(v) : v)).join(" or ")}`);
