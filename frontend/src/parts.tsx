/** What the pages share, so that one thing has one form on each of them. What a single page needs stands in its own file. */
import { ChevronLeft, Copy, Download, FunnelX } from "lucide-react";
import { Button, DataTable, daysBetween, Empty, IconButton, Link as HadiLink, Notice, PageBar, Tabs, Tooltip, useHadi, useMedia, useToast, type Column, type DataTableProps, type Format, type Tab } from "hadi-ui";
import { use, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { Link, useLocation, useNavigate, useNavigationType } from "react-router";
import { isOpen, to, type Thing } from "./addresses";
import type { ApiError } from "./api/call";
import type { Batch, Data } from "./api/data";
import type { User } from "./api/session";
import { asked, countOf, inAddress, isMonth, isWithin, lastOf, type Months } from "./range";
import { copy, larger, TakesFiles, useAct, useAfterBar, useSpot, useWider, Wider, type Answered, type ListState, type Begins } from "./hooks";
import { Chooser } from "./Chooser";
import { useEdge } from "./edge";
import { FullBeside, useFullList } from "./full";
import { Mark } from "./Mark";
import { Files } from "./Models";
import { useOffer, type Offers } from "./ring/offers";
import { useFollow } from "./steps";
import { StorySign } from "./Story";
import { shown } from "./table";
import { ofPlan } from "./tells/plan";
import { byRow, telling, useTells, type Answer } from "./tells/told";
import { CLEAR, COPIED, DAYS, EXCLUDED, NO_FILTERS, NO_SEC, NOT_COPIED, TOO_WIDE } from "./words";
import { asksIn } from "./words/buying";
import { COMPARE_WORDS } from "./words/compare";
import { TAKEN } from "./words/data";
import { MAP } from "./words/map";
import { EXPORT } from "./words/menu";
import { OUTSIDE } from "./words/periods";

/** What the frame gives to a page. It is opened only when there is a plan. */
export interface PageProps {
  plan: Data;
  /** The plan in use. The days of a page are counted from its `cutoff`, the day of the files. */
  active: Batch;
  user: User;
  /** Every refusal goes here: the frame then asks who is signed in, or reads the plan again. */
  onStop: (e: ApiError) => void;
  /** Something that every page counts with was changed here, such as the list of excluded materials: the frame reads the plan again. */
  onChange: () => void;
}

/** From here down a panel takes the place of the list, and the filters wait behind their button. */
const useSmall = () => useMedia("(max-width: 900px)");

// ------------------------------------------------------------------ above the list

export interface TopProps {
  /** Names the bar for a screen reader: “Orders”. */
  title: string;
  views: ReactNode;
  /** The same as in the `Bar` of the table. Here they stand on a small screen, behind their button. */
  filters?: ReactNode;
  /** How many of them are on: the button says it. */
  on?: number;
  /** The same as in the `Bar` of the table. On a small screen it stands beside the button of the filters. */
  clear?: ClearProps;
  /** The page has no table whose bar holds the filters, so they stand here on a desk too. */
  noTable?: boolean;
  plan: Data;
  active: Batch;
  mayPublish: boolean;
  /** What the page shows of all there is, in the words of its Excel file: the head of the sheet on paper says them. */
  shows?: string;
  /** What is ticked in the heads of its table. It stands on paper, and is not in the address of the page. */
  ticks?: string[];
  months?: Months;
  /** Which of its rows a sheet of paper has, where the page shows a part of them. */
  part?: string;
  /** What went wrong with something that was asked for on this page. */
  fault?: string;
  /** From `useKept`: what of a kept view is not there any more. */
  notice?: ReactNode;
}
/** How small a list is drawn on paper, at most and as a rule, and the room of a sheet that lies on its side, less its edges. */
const [SMALLEST, USUAL, SHEET] = [0.32, 0.62, 1050];
/** On paper the bar is gone, and a list without its day is worth nothing: the head of the sheet says what it is of. The widest list of the page says how small it is drawn (app.css). */
export function Paper({ title, plan, active, shows, ticks = [], months, part }: Pick<TopProps, "title" | "plan" | "active" | "shows" | "ticks" | "months" | "part">) {
  const { format } = useHadi();
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const print = window.matchMedia("print");
    // Every row stands there by now, in the letters and columns of the sheet: as narrow as they go, that is what has to fit.
    const measure = () => {
      if (!print.matches) return;
      const drawn = document.documentElement.style;
      drawn.setProperty("--nx-paper", "1"); // measured as large as it is, whatever was printed before
      const widest = Math.max(0, ...[...document.querySelectorAll<HTMLElement>(".hd-scroll table")].map((t) => {
        t.classList.add("nx-narrow");
        const { width } = t.getBoundingClientRect();
        t.classList.remove("nx-narrow");
        return width;
      }));
      const fits = widest ? SHEET / widest : USUAL;
      drawn.setProperty("--nx-paper", String(Math.min(USUAL, Math.max(SMALLEST, fits))));
      if (line.current) line.current.dataset.cut = fits < SMALLEST ? ` · ${TOO_WIDE}` : "";
    };
    print.addEventListener("change", measure);
    return () => print.removeEventListener("change", measure);
  }, []);
  useOffer("shows", { title, shows: shows || "" });
  const says = ["Nexus", title, [shows, ...ticks].filter(Boolean).join(", "), typeof months === "number" ? `${months} ${months === 1 ? "month" : "months"}` : months && spanOf(months, format), `files of ${format.date(active.cutoff)}`, `plan ${plan.revision}`, part];
  return <p className="nx-paper" ref={line} data-says={says.filter(Boolean).join(" · ")} aria-hidden><Mark size={18} moves="still" /></p>;
}
/** The one line over a page: its views, and which plan it shows. Beside it, in the corner, stand Ask AI and the bell (App.tsx). */
export function Top({ title, views, filters, on, clear, noTable, plan, active, mayPublish, shows, ticks, months, part, fault, notice }: TopProps) {
  const small = useSmall();
  return (
    <>
      <Paper {...{ title, plan, active, shows, ticks, months, part }} />
      <PageBar
        label={`${title}: views and filters`}
        views={<>{views}{small && clear && <Clear {...clear} />}<FullBeside /></>}
        filters={small || noTable ? filters : undefined}
        on={on}
        actions={
          <>
            <PlanLine plan={plan} active={active} mayPublish={mayPublish} />
            <StorySign phone />
          </>
        }
      />
      {fault && <Notice tone="danger">{fault}</Notice>}
      {notice}
    </>
  );
}

/** What it is, on two lines where it takes them, and one line under it. What is cut is whole in its title. */
export const Two = ({ first, then, more }: { first: string; then?: string; more?: ReactNode }) => (
  <span className="nx-two">
    <span className="nx-lines-2" title={first}>{first}</span>
    {(then || more) && <span className="hd-note nx-tail"><span className="nx-one" title={then}>{then}</span>{more}</span>}
  </span>
);
/** The filters in the bar of the table: `toolbar={<Bar clear={clear}>{filters}</Bar>}`. On a small screen they are in `Top`. */
export const Bar = ({ children, clear }: { children: ReactNode; clear?: ClearProps }) => (useSmall() ? null : <>{children}{clear && <Clear {...clear} />}</>);
export interface ClearProps {
  /** How many choices hide rows: the filters and the search, and neither the view nor the period. */
  on: number;
  onClear: () => void;
}
/** A page is found as it was left, so nobody may take what is left of a list for all of it: this says how many filters are on, and takes them off with one press. */
export const Clear = ({ on, onClear }: ClearProps) => on > 0 && <Button variant="quiet" className="nx-clear" icon={<FunnelX />} title={NO_FILTERS} aria-label={`${CLEAR(on)}: ${NO_FILTERS.toLowerCase()}`} onClick={onClear}>{CLEAR(on)}</Button>;

/** Which plan a page shows: the day of its files, and under it “Plan 12”. Files that are too old turn it amber, with their days and the way to newer ones (P011). */
export function PlanLine({ plan, active, mayPublish }: { plan: Data; active: Batch; mayPublish: boolean }) {
  const { format } = useHadi();
  const days = daysBetween(active.cutoff, plan.today);
  const old = days > plan.staleAfter;
  /** Then its second line has no room for what the files are. */
  const more = plan.excluded > 0 || !!plan.takenOff || plan.judging !== "ready";
  return (
    <span ref={telling(() => ofPlan(plan, active, days, old, format))} className="hd-age nx-plan" data-tone={old ? "warning" : undefined} data-more={more || undefined}>
      <Files />
      <span className="nx-plan-says">
        <span>
          {more && <span className="hd-sr">Files of </span>}<b className="nx-plan-day">{format.date(active.cutoff)}</b>
          {old && <> <span className="nx-bit">· {format.count(days, DAYS)} old{mayPublish && <> <Link to="/data" title="Upload new files">Upload</Link></>}</span></>}
        </span>{" "}
        <span>
          <span className="nx-bit">{more ? "Plan" : "Odoo files · plan"} {plan.revision}</span>
          <LeftOut plan={plan} />
          <TakenOnce plan={plan} />
        </span>
      </span>
    </span>
  );
}

/** On every page: how many materials are excluded, with the way to them, and that the plan waits to be judged with the list as it is now (R042). */
function LeftOut({ plan: { excluded, judging } }: { plan: Data }) {
  const { format } = useHadi();
  return (
    <>
      {excluded > 0 && <>{" "}<span className="nx-bit">· <To href={to.settings()} or={EXCLUDED.many(format.number(excluded))}><span title={EXCLUDED.means}>{EXCLUDED.many(format.number(excluded))}</span></To></span></>}
      {(judging === "pending" || judging === "never") && <> · <span title={EXCLUDED[judging].means}>{EXCLUDED[judging].says}</span></>}
    </>
  );
}
/** On every page: how many needs were written twice and count once, with the way to them, and that the plan is worked out again after such a decision (R046). */
function TakenOnce({ plan: { takenOff = 0, judging } }: { plan: Data }) {
  const { format } = useHadi();
  const many = TAKEN.many(format.number(takenOff));
  return (
    <>
      {takenOff > 0 && <>{" "}<span className="nx-bit">· <To href={to.twice()} or={many}><span title={TAKEN.manyMeans}>{many}</span></To></span></>}
      {judging === "due" && <> · <span title={TAKEN.due.means}>{TAKEN.due.says}</span></>}
    </>
  );
}
/** In a list, beside a material whose need is less than its orders ask for: something of it was written twice. */
export const Taken = ({ off }: { off?: number }) => (off ? <span className="nx-taken" title={TAKEN.all(off)}>{TAKEN.short(off)}</span> : null);

/** The views of a page with their numbers. `null`: not known yet. Its room is kept, so that nothing moves when it comes. */
export function Views({ tabs, ref, ...rest }: { ref?: Ref<HTMLDivElement>; label: string; value: string; onChange: (view: string) => void; tabs: (Omit<Tab, "count"> & { count?: number | null })[] }) {
  const box = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => box.current!);
  // Where they have no room for all, the one that is on is moved into sight, whichever link led to it.
  useEffect(() => {
    const strip = box.current?.querySelector<HTMLElement>("[role=tablist]");
    if (!strip) return;
    const place = () => {
      const [all, on] = [strip, strip.querySelector("[aria-selected=true]")].map((e) => e?.getBoundingClientRect());
      if (all && on) strip.scrollLeft += Math.min(0, on.left - all.left - EDGE) + Math.max(0, on.right - all.right + EDGE);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(strip);
    return () => watch.disconnect();
  }, [rest.value]);
  return (
    <div ref={box} className="nx-views" data-late={tabs.some((t) => t.count === null) || undefined} data-many={tabs.length > 6 || undefined}>
      <Tabs {...rest} tabs={tabs.map((t) => ({ ...t, count: t.count ?? undefined }))} />
    </div>
  );
}
/** The shade that says that there is more. */
const EDGE = 18;

/** The same where each view is a page of its own. The chosen tab is another one then, and takes the focus of the one that was pressed. */
export function Ways({ tabs, ...rest }: { label: string; value: string; tabs: { value: string; label: string; href: string; count?: number | null }[] }) {
  const go = useNavigate();
  const { state } = useLocation();
  const pressed = useNavigationType() !== "POP"; // Back puts the focus where it was pressed (`useBack`)
  const box = useRef<HTMLDivElement>(null);
  const came = pressed && !!(state as { tab?: boolean } | null)?.tab;
  useEffect(() => {
    if (came && document.activeElement === document.body) box.current?.querySelector<HTMLElement>("[role=tab][aria-selected=true]")?.focus();
  }, [came]);
  return <Views ref={box} {...rest} onChange={(next) => void go(tabs.find((t) => t.value === next)!.href, { state: { tab: true, begins: true } satisfies Begins & { tab: true } })} tabs={tabs.map(({ value, label, count }) => ({ value, label, count }))} />;
}

export const MONTHS = [3, 6, 9, 12];
/** The months of the address, or those a plan opens with. */
export const monthsOf = (there: string, plan: Data) => countOf(there) ?? plan.defaultMonths;
/** “Jan to Mar 2027” */
export function spanOf(months: Months, format: Format): string {
  const { from = "", months: count } = asked(months);
  if (!isMonth(from)) return "Other months";
  const [first, last] = [`${from}-01`, lastOf(`${from}-01`, count)];
  const [year, then] = [first.slice(0, 4), last.slice(0, 4)];
  return first === last ? `${format.monthShort(first)} ${year}` : `${format.monthShort(first)}${year === then ? "" : ` ${year}`} to ${format.monthShort(last)} ${then}`;
}
/** `null`: the months a plan opens with, so the address leaves them out. Any other number, and a range of one's own, is a choice only where a link led to it, such as one of Overview (p17). */
export function Period<Of extends Months>({ months, plan, onChange }: { months: Of; plan: Data; onChange: (months: string | null) => void }) {
  const { format } = useHadi();
  const counts = typeof months === "number" ? [...new Set([...MONTHS, months])].sort((a, b) => a - b) : MONTHS;
  return (
    <Chooser
      label="Period"
      value={String(months)}
      onChange={(v) => onChange(Number(v) === plan.defaultMonths ? null : v)}
      options={[...(typeof months === "number" ? [] : [{ value: months as string, label: spanOf(months, format) }]), ...counts.map((m) => ({ value: String(m), label: m === 1 ? "1 month" : `${m} months` }))]}
    />
  );
}

/** In place of what a page would show: the address asks for months that this plan does not have, and trying again brings none. Null: that is not what is wrong. */
export function outside(months: Months, plan: Data, active: Batch, { error, busy }: Pick<Answered<unknown>, "error" | "busy">, set: (change: Record<string, string | null>) => void): ReactNode {
  if (busy || error?.code !== "bad_request" || isWithin(months, active.cutoff)) return null;
  return <Empty title={OUTSIDE.says} action={<Button onClick={() => set(inAddress(null))}>{OUTSIDE.back(plan.defaultMonths)}</Button>}>{error.message}</Empty>;
}

export interface ExcelProps {
  onWrite: () => void;
  busy: boolean;
}
/** Export, in one place on every list: in its foot, beside the number of what it writes. A page without a list has it at the end of its first line. */
export const Excel = (props: ExcelProps) => use(TakesFiles) && <Export {...props} />;
function Export({ onWrite, busy }: ExcelProps) {
  useOffer("excel", () => { if (!busy) onWrite(); });
  return <Button variant="quiet" className="nx-excel" icon={<Download />} busy={busy} title="An Excel file of what this page shows" onClick={onWrite}><span>{EXPORT}</span></Button>;
}
/** Writes a file once, however often it is pressed, and says how much is in it. */
export function useExcel(onStop: (e: ApiError) => void) {
  const { format } = useHadi();
  const toast = useToast();
  const { busy, fault, act } = useAct(onStop);
  const write = (count: number, noun: { one: string; other: string }, send: () => Promise<void>) => {
    if (busy) return;
    if (!count) return toast(`No ${noun.one} is on the page, so there is nothing to write.`);
    void act(send, () => toast(`${format.count(count, noun)} written to Excel.`));
  };
  return { busy, fault, write };
}

// ------------------------------------------------------------------ the list

export interface ListProps<T> extends Omit<DataTableProps<T>, "name" | "state" | "onState" | "fill" | "loading" | "busy" | "error"> {
  /** From `useList`. */
  list: ListState;
  /** From `useAnswer`: what the rows were read from. */
  answer: Answered<unknown>;
  /** “The orders could not be read”. */
  failed: string;
  mayPublish: boolean;
  /** From `outside`: it stands in place of the rows. */
  instead?: ReactNode;
  /** Writes what is shown to Excel: from `useExcel`. */
  excel?: ExcelProps;
  /** How many there are, where the page has only the first of them. */
  total?: number;
  /** Without Views and Columns over it, for a list that is the same for everyone. */
  plain?: boolean;
  /** The address of what a row speaks of, from `to` in addresses.ts, for the action ring. The same function each time, or the table is drawn anew. */
  leads?: (row: T) => string | undefined;
  /** What the card over a cell says (src/tells), by the head of its column. Left out, or nothing: what the column means. */
  tells?: (row: T, column: string) => Answer;
  /** What a column means, by its head, where src/words/tells.ts does not know it. */
  means?: (column: string) => Answer;
}
/** The rows of a table say nothing of what they are, so the first cell of each does: the column that stays, or the first one. */
export function led<T>(columns: Column<T>[], leads: ListProps<T>["leads"], keyOf: (row: T) => string): Column<T>[] {
  const first = columns.find((c) => c.pinned) ?? columns[0];
  return columns.map((c) => (c === first ? { ...c, cell: (r) => <>{c.cell?.(r) ?? c.value(r) ?? "—"}<i hidden data-leads={leads?.(r)} data-row={keyOf(r)} /></> } : c));
}
/**
 * What stands in a cell is made once for each row. The table draws all that is in sight anew at every step it is moved,
 * and what is the very same as before costs React nothing: it is only the rows that come which are work. A cell says
 * the same for the same row as long as the columns are the same, so a page that makes them anew has new ones.
 */
export function cellsOnce<T>(columns: Column<T>[]): Column<T>[] {
  return columns.map((c) => {
    const { cell } = c;
    if (!cell) return c;
    const made = new WeakMap<object, { is: ReactNode }>();
    return {
      ...c,
      cell: (r) => {
        if (typeof r !== "object" || r === null) return cell(r);
        let it = made.get(r);
        if (!it) made.set(r, (it = { is: cell(r) }));
        return it.is;
      },
    };
  });
}
/** Lends the list of the page, and says how far it is: rows that are still read again are not yet those that were asked for. `first`: nothing of what the address asks for can be shown yet. */
export function useListOffer({ data, error, busy, old, waits }: Answered<unknown>, instead: ReactNode, list: Omit<Offers["list"], "at" | "state">) {
  // The plan is another one by now: the frame reads it, and the list follows.
  const reading = busy || error?.code === "stale";
  const first = reading && (!data || old || !!error);
  const here = useLocation();
  useOffer("list", { ...list, at: here.pathname + here.search, state: waits || reading ? "reading" : error && !instead ? "fault" : "ready" });
  return { reading, first };
}
/**
 * The table of a page, in every state: it is being read, it could not be read, the steps are not there yet, nothing
 * is in it. A list wider than its room fades at its edge (edge.ts), it can fill the window (full.tsx), and Back finds it as it was left.
 */
export function List<T>({ list, answer, failed, mayPublish, total, plain, instead, leads, tells, means, columns, excel, ...table }: ListProps<T>) {
  const { rowKey, rows } = table;
  // The key of a row is the same however its function was made.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const drawn = useWider(useMemo(() => cellsOnce(led(columns, leads, rowKey)), [columns, leads]));
  const by = use(Wider);
  const box = useRef<HTMLDivElement>(null);
  useTells(box, (tells || means) && ((key, column) => (key === null ? means?.(column) : byRow(rows, rowKey, tells)(key, column))));
  useEdge(box);
  useSpot(box, list.spot);
  useAfterBar(box);
  useFollow(box, table.openKey);
  const { error, again, waits } = answer;
  const full = useFullList(!waits);
  const { format } = useHadi();
  const { server, noun } = table;
  const count = () => {
    if (instead) return 0;
    if (server) return server.total;
    const here = shown(rows, columns, list.state).rows.length;
    return here === rows.length ? (total ?? here) : here;
  };
  const { reading, first } = useListOffer(answer, instead, {
    count,
    says: () => (noun ? format.count(count(), noun) : ""),
    sort: (id, desc) => {
      const there = columns.some((c) => c.id === id && c.sortable !== false);
      if (there) list.onState({ ...list.state, sort: [{ id, desc }], page: 1 });
      return there;
    },
    clear: () => {
      const { sort, filters } = list.state;
      if (sort.length || Object.values(filters).some((of) => of.length)) list.onState({ ...list.state, sort: [], filters: {}, page: 1 });
    },
  });
  if (waits) return <Waits of={waits} mayPublish={mayPublish} />;
  return (
    <div ref={box} className="nx-list">
      <DataTable
        {...table}
        toolbar={table.toolbar || full ? <>{table.toolbar}{full}</> : undefined}
        columns={drawn}
        note={excel ? <>{table.note && <span className="nx-foot-says">{table.note}</span>}<Excel {...excel} /></> : table.note}
        fill
        name={plain ? undefined : list.name}
        state={larger(list.state, by)}
        onState={(next) => list.onState(larger(next, 1 / by))}
        loading={first}
        busy={reading}
        {...(instead && { rows: [], empty: instead, note: undefined })}
        error={error && !reading && !instead ? { title: failed, body: error.message, onRetry: again } : undefined}
      />
    </div>
  );
}

/** A table of a few rows inside something else, with room for the letters of this person. */
export const SmallTable = <T,>(props: DataTableProps<T>) => <DataTable {...props} columns={useWider(props.columns)} zoom={false} />;

/** Around a `List` whose rows have nothing to press. On a phone, where each is a card, they would leave the keyboard nothing to move them with: so this takes it. */
export const Record = ({ label, children }: { label: string; children: ReactNode }) =>
  useMedia("(max-width: 640px)") ? <div className="nx-scroll nx-record" role="region" aria-label={label} tabIndex={0}>{children}</div> : children;

/** The plan is there, and what its orders wait for is not. */
export function Waits({ of, mayPublish }: { of: "pending" | "never"; mayPublish: boolean }) {
  return (
    <div className="nx-scroll" role="status">
      {of === "pending" ? (
        <Empty title="Nexus works out what each order waits for">This takes about a minute, once after an update. The page shows it by itself when it is there.</Empty>
      ) : (
        <Empty title="What the orders of this plan wait for cannot be worked out" action={mayPublish && <Link className="hd-btn hd-btn-main" to="/data">Upload the Odoo files</Link>}>
          {mayPublish ? "Nexus tried, and does not try again. Upload new files, and it shows here." : "Nexus tried, and does not try again. It shows here when new files are published."}
        </Empty>
      )}
    </div>
  );
}

export const NoPlan = ({ title, mayPublish, may, reads }: { /** The name of the page. */ title: string; mayPublish: boolean; /** What Nexus does with the files. */ may: string; /** What shows here once there is a plan. */ reads: string }) => (
  <div className="nx-scroll">
    <h1 className="hd-sr">{title}</h1>
    <Empty title="No plan yet" action={mayPublish && <Link className="hd-btn hd-btn-main" to="/data">Upload the Odoo files</Link>}>
      {mayPublish ? may : reads}
    </Empty>
  </div>
);

// ------------------------------------------------------------------ in a row, in a panel

/** “12 days ago”, counted from the day of the files. Empty: it is that day, or still to come. */
export function ago(format: Format, day: string | null, from: string): string {
  const passed = day ? daysBetween(day, from) : 0;
  return passed > 0 ? `${format.count(passed, DAYS)} ago` : "";
}
/** A day, with how long ago it was under it. `from` is the day of the files: `active.cutoff`. */
export function Day({ day, from }: { day: string | null; from: string }) {
  const { format } = useHadi();
  const said = ago(format, day, from);
  if (!said) return <span className="nx-day">{format.date(day)}</span>;
  return (
    <span className="nx-two nx-day">
      <span>{format.date(day)}</span>
      <span className="hd-note">{said}</span>
    </span>
  );
}

/** The button of a row. It names what is to be done and opens the panel there: `onOpen={() => view.show(ref, "buy")}`. */
export const Do = ({ children, of, more = [], onOpen }: { children: string; /** The row, for who hears it: “P/MO/00012”. */ of: string; /** What else is to be done, in words. */ more?: string[]; onOpen: () => void }) => (
  <span className="nx-do">
    <Button aria-label={`${children}: ${of}`} onClick={onOpen}>{children}</Button>
    {more.length > 0 && <span className="nx-more" title={more.join(", ")}>+{more.length}</span>}
  </span>
);

/** A code with its copy button, which opens nothing. Not in the first column of a table: that whole cell is a button. */
export const Code = ({ children }: { children: string }) => (
  <span className="nx-code">
    <span>{children}</span>
    <CopyButton>{children}</CopyButton>
  </span>
);
/** The button alone, for Material Explorer: beside a code that is itself a button. */
export function CopyButton({ children }: { children: string }) {
  const toast = useToast();
  return (
    <IconButton
      variant="quiet"
      label={`Copy ${children}`}
      icon={<Copy />}
      onClick={(e) => {
        e.stopPropagation();
        void copy(children).then((done) => toast(done ? COPIED(children) : NOT_COPIED(children)));
      }}
    />
  );
}

/** The button that copies a text to be sent, and under it the text: that can be some hundred lines. When the browser refuses, the text is marked, to be copied by hand. */
export function CopyText({ text, label, done, onCopied }: { text: string; /** “Copy the message”. */ label: string; /** “The message is copied.” */ done: string; onCopied?: () => void }) {
  const toast = useToast();
  const words = useRef<HTMLParagraphElement>(null);
  const [refused, setRefused] = useState(false);
  const press = async () => {
    const went = await copy(text);
    setRefused(!went);
    if (went) {
      toast(done);
      onCopied?.();
    } else if (words.current) getSelection()?.selectAllChildren(words.current);
  };
  return (
    <div className="nx-copy">
      <Button variant="main" icon={<Copy />} onClick={() => void press()}>{label}</Button>
      {refused && <Notice tone="warning">The browser did not copy it. The text is marked: copy it by hand.</Notice>}
      <p ref={words} className="nx-words">{text}</p>
    </div>
  );
}

/** A code in a row, with what has to be known beside it also where the other columns are out of sight. */
export const Named = ({ code, under, off }: { code: string; under?: ReactNode; /** What was taken off its need. */ off?: number }) =>
  under || off ? <span className="nx-two"><strong>{code}</strong><small className="hd-note">{under}{!!off && under && ", "}<Taken off={off} /></small></span> : <strong>{code}</strong>;

/** The way back to the page it stands under, first in the strip. On a phone the arrow alone. */
export const Up = ({ href, children }: { href: string; children: string }) => <HadiLink className="hd-link nx-up" href={href} aria-label={children}><ChevronLeft aria-hidden /><span>{children}</span></HadiLink>;
/** A link to another page. While that page is not released there is none: `or` stands there, such as the number itself. */
export const To = ({ href, children, or = null }: { /** From `to` in addresses.ts. */ href: string; children: ReactNode; or?: ReactNode }) =>
  isOpen(href) ? <HadiLink className="hd-link" href={href}>{children}</HadiLink> : or;

/** What can be pressed as one whole. Nothing behind it, or its page not released: the same without a link. */
export const Way = ({ href, className, words, children }: { href: string | null | undefined; className: string; words?: string; children: ReactNode }) => {
  if (!href || !isOpen(href)) return <span className={className}>{children}</span>;
  const link = <HadiLink className={className} href={href}>{children}</HadiLink>;
  return words ? <Tooltip words={words}>{link}</Tooltip> : link;
};

/** In a panel, under what it says first: the drawing of an order, and the way to hold what it is about against another one of its kind. */
export const Beside = ({ kind, of, months }: { kind: Thing["kind"]; /** Its key, as in an address. */ of: string; months?: Months }) => (
  <p className="nx-beside">
    {kind === "order" && <To href={to.map(of, months)}>{MAP.see}</To>}
    <To href={to.compare(kind, of, undefined, months)}>{COMPARE_WORDS.see}</To>
  </p>
);

/**
 * An order in a list (p18): its SEC item first, by which people know it, and its number small under it, as MO Readiness
 * has it. One without a SEC item keeps its place: by its number, and it says so.
 */
export const OrderName = ({ of }: { of: { ref: string; sec: string } }) => (
  <span className="nx-mo"><strong>{of.sec || of.ref}</strong> <small>{of.sec ? of.ref : NO_SEC}</small></span>
);
/** The same as the way to the order. `row`: where it asks for the material in the file, told quietly under it (C4). */
export const ToOrder = ({ of, months, row }: { of: { ref: string; sec: string }; months?: Months; row?: number }) => (
  <span className="nx-two">
    <To href={to.order(of.ref, months)} or={<OrderName of={of} />}><OrderName of={of} /></To>
    {row !== undefined && <small className="hd-note" title={asksIn(row)}>row {row}</small>}
  </span>
);
