/** Rows over dates: the names stay on the left, the dates on top, and only the rows in sight are drawn. The timeline and the map stand in it. */
import { Failed, Loading, Segmented } from "hadi-ui";
import { memo, use, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode, type SyntheticEvent, type UIEvent } from "react";
import { flushSync } from "react-dom";
import type { Axis, Cell } from "./dates";
import { useFullList } from "./full";
import { usePaper, useRoom, useStep, Wider, type Answered } from "./hooks";
import { useTurns, Where, type Nearer } from "./nearer";
import { Excel, Waits, type ExcelProps } from "./parts";
import { useStepped } from "./steps";
import { SHAPES, SHOW_AS, type Shape } from "./words/dates";
import "./dates.css";

/** Set by a press: the bar over the list is drawn anew with the other shape, and the focus stays on what was pressed. */
let pressed = false;
/** The choice between the list of a page and its picture. */
export function Shapes({ value, other, onChange }: { value: Shape; other: Exclude<Shape, "list">; onChange: (shape: Shape) => void }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!pressed) return;
    pressed = false;
    box.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [value]);
  const choose = (next: string) => {
    if (next === value) return;
    pressed = true;
    onChange(next as Shape);
  };
  return (
    <span ref={box} className="nx-shapes">
      <Segmented label={SHOW_AS} value={value} onChange={choose} options={(["list", other] as const).map((s) => ({ value: s, label: SHAPES[s] }))} />
    </span>
  );
}

/** Columns beside the dates, by their width in px. The one after them, `none`, stays in sight at the far edge. */
interface Sides {
  names: number;
  before?: number;
  after?: number;
  none?: number;
}
interface DateRowsProps<R> {
  /** Names the whole for a screen reader. */
  label: string;
  rows: R[];
  rowKey: (r: R) => string;
  axis: Axis;
  /** Into the time and out again: the wheel over the dates on top, elsewhere with Ctrl, two fingers, + and −. */
  near?: Nearer;
  /** What one cut needs at least, in px. With more room they fill the width. */
  least: number;
  sides: Sides;
  heads: { names: string; before?: string; after?: string; none?: string };
  /** Under the name of a cut. */
  under?: (at: number) => ReactNode;
  /** The whole name of a cut, for whoever hears it. Left out: the cuts are only marks on the axis. */
  named?: (at: number) => string;
  high: number;
  /** A line over all rows, as a share of the dates. */
  now?: number;
  /** What stands in a row. The same function as long as nothing in the rows changes, or each scroll draws all of them anew. */
  draw: (r: R) => { name: ReactNode; /** What more there is to say of the row, for whoever hears it. */ says?: string; dates: ReactNode; before?: ReactNode; after?: ReactNode; none?: ReactNode };
  /** What is said of a mark, `data-mark`, or of the row where nothing is marked. */
  tell: (r: R, mark: string) => ReactNode;
  onOpen: (r: R, mark: string) => void;
  openKey?: string | null;
  leads?: (r: R) => string | undefined;
}
/** How many rows more than those in sight are drawn on each side. */
const MORE = 6;
const HEAD = 54;

export function DateRows<R>({ label, rows, rowKey, axis, near: into, least: needs, sides: drawnAs, heads, under, named, high: tall, now, draw, tell, onOpen, openKey, leads }: DateRowsProps<R>) {
  const box = useRef<HTMLDivElement>(null);
  const { w: wide, h: room } = useRoom(box, { w: 900, h: 600 });
  /** Back finds it where it was left. */
  const [at, setAt] = useStep(`dates ${label}`, () => ({ top: 0, left: 0 }));
  /** The row that Tab comes to; the arrows go from there. */
  const [stop, setStop] = useState(0);
  const [pointed, setTip] = useState<{ row: number; mark: string; of: DOMRect; r: R; draw: typeof draw } | null>(null);
  /** Of the rows and the dates that are there now: a mark of others can be one that is gone. */
  const tip = pointed && pointed.r === rows[pointed.row] && pointed.draw === draw ? pointed : null;
  /** What the keys reached, when, and in which month it stands. */
  const reached = useRef<{ el: HTMLElement; row: number; at: number; month: string | null } | null>(null);
  const paper = usePaper();
  /** Nothing where there is no step to go into and none to come back from. */
  const near = into && (into.deeper || into.path.length > 1) ? into : undefined;
  // All of it grows with the letters that a person chose, but on paper, where they are as Nexus begins.
  const larger = use(Wider);
  const by = paper ? 1 : larger;
  const [least, high] = [needs * by, Math.round(tall * by)];
  const dates = useRef<HTMLDivElement>(null);
  const { h: headHigh } = useRoom(dates, { w: 0, h: HEAD * by });
  const sides = { names: drawnAs.names * by, before: (drawnAs.before ?? 0) * by, after: (drawnAs.after ?? 0) * by, none: (drawnAs.none ?? 0) * by };

  useLayoutEffect(() => {
    if (box.current) Object.assign(box.current, { scrollTop: at.top, scrollLeft: at.left });
    // Only when it comes in sight: afterwards the hand moves it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = Math.max(0, Math.min(rows.length - 1, Math.floor(at.top / high)));
  const last = Math.min(rows.length, Math.ceil((at.top + room) / high) + 1);
  const held = Math.min(stop, rows.length - 1);
  const [from, to] = paper ? [0, rows.length] : [Math.max(0, first - MORE), Math.min(rows.length, last + MORE)];
  const drawn = Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
  // The one with the focus stays there, or the focus would be lost with it.
  if (held >= 0 && held < from) drawn.unshift(held);
  if (held >= to) drawn.push(held);

  const whose = (target: EventTarget | null) => {
    const el = target instanceof Element ? target : null;
    const row = el?.closest<HTMLElement>("[data-row]");
    if (!row) return null;
    const mark = el!.closest<HTMLElement>("[data-mark]");
    return { row: Number(row.dataset.row), mark: mark?.dataset.mark ?? "", el: mark ?? row.querySelector<HTMLElement>(".nx-dates-name")! };
  };
  const point = (e: SyntheticEvent) => {
    const it = whose(e.target);
    if (!it) return setTip(null);
    if (tip?.row === it.row && tip.mark === it.mark) return;
    show(it);
  };
  const show = (it: { row: number; mark: string; el: HTMLElement }) => setTip({ row: it.row, mark: it.mark, of: it.el.getBoundingClientRect(), r: rows[it.row]!, draw });
  const focused = (e: FocusEvent<HTMLElement>) => {
    const it = whose(e.target);
    reached.current = it && { el: e.target, row: it.row, at: e.timeStamp, month: it.mark && e.target.closest(".nx-dates-axis") ? monthOf(e.target) : null };
    if (e.target.matches(":focus-visible")) point(e);
  };
  /** Nothing changes until another row comes in sight. */
  const moved = ({ currentTarget: { scrollTop: top, scrollLeft: left }, timeStamp }: UIEvent) => {
    if (Math.floor(top / high) !== Math.floor(at.top / high) || left !== at.left) setAt({ top, left });
    if (!tip) return;
    // What the keys reach is moved into sight, and what is said of it goes along. Moved by hand it goes.
    const keys = reached.current;
    const it = keys && timeStamp - keys.at < 250 ? whose(keys.el) : null;
    if (it) show(it);
    else setTip(null);
  };
  const press = (e: MouseEvent) => {
    const it = whose(e.target);
    const r = it && rows[it.row];
    if (!r) return;
    setTip(null);
    setStop(it.row);
    onOpen(r, it.mark);
  };
  const go = (e: KeyboardEvent) => {
    if (e.key === "Escape" && tip) {
      e.preventDefault(); // it closes what is said, and nothing under it
      return setTip(null);
    }
    const it = whose(e.target);
    if (!it || e.altKey || e.metaKey) return;
    const stops = (row: number) => [...(box.current?.querySelectorAll<HTMLElement>(`[data-row="${row}"] [data-stop]`) ?? [])];
    const col = stops(it.row).indexOf(e.target as HTMLElement);
    const page = Math.max(1, Math.floor((room - headHigh) / high) - 1);
    const far = e.ctrlKey;
    const next = {
      ArrowDown: [it.row + 1, col], ArrowUp: [it.row - 1, col], PageDown: [Math.min(rows.length - 1, it.row + page), col], PageUp: [Math.max(0, it.row - page), col],
      ArrowRight: [it.row, col + 1], ArrowLeft: [it.row, col - 1], Home: [far ? 0 : it.row, 0], End: [far ? rows.length - 1 : it.row, far ? 0 : Infinity],
    }[e.key];
    if (!next || col < 0) return;
    e.preventDefault();
    const [row, place] = next as [number, number];
    if (row < 0 || row >= rows.length || place < 0) return;
    flushSync(() => setStop(row));
    const there = stops(row);
    there[Math.min(place, there.length - 1)]?.focus();
  };

  /** Where the dates begin and end in the window. */
  const span = () => box.current!.querySelector(".nx-dates-head .nx-dates-axis")!.getBoundingClientRect();
  useStepped(openKey, (place, focus) => {
    const room = box.current;
    if (!room || !rows[place]) return;
    flushSync(() => setStop(place));
    const [top, under] = [place * high, (place + 1) * high + headHigh - room.clientHeight];
    if (room.scrollTop > top || room.scrollTop < under) room.scrollTop = room.scrollTop > top ? top : under;
    if (focus) room.querySelector<HTMLElement>(`[data-row="${place}"] [data-stop]`)?.focus({ preventScroll: true });
  });
  /** The month under a place of the window. Null: the first in sight. */
  const monthAt = (x: number | null): string => {
    const { left, width } = span();
    const at = x ?? Math.max(left, box.current!.getBoundingClientRect().left + sides.names) + 1;
    return (axis.months.findLast((m) => m.at <= (at - left) / width) ?? axis.months[0]!).key;
  };
  const monthOf = (mark: Element) => monthAt(mark.getBoundingClientRect().left + 6);
  /** The keyboard goes in where it stands. */
  useTurns(box, near, (x) => monthAt(x ?? (document.activeElement?.closest(".nx-dates-axis [data-mark]") ? document.activeElement.getBoundingClientRect().left + 6 : null)), { wheelOver: ".nx-dates-head" });
  /** The mark with the focus can be gone in another cut: then the focus goes to the one nearest to its month, or the next + or arrow would do nothing. */
  const hold = useEffectEvent(() => {
    const was = reached.current;
    if (!was || was.el.isConnected || document.activeElement !== document.body) return;
    const row = box.current!.querySelector(`[data-row="${was.row}"]`);
    const { left, width } = span();
    const goal = left + (axis.months.find((m) => m.key === was.month)?.at ?? 0) * width;
    const far = (el: Element) => Math.abs(el.getBoundingClientRect().left - goal);
    const marks = [...(row?.querySelectorAll<HTMLElement>(".nx-dates-axis [data-mark]") ?? [])];
    (marks.length ? marks.reduce((a, b) => (far(b) < far(a) ? b : a)) : row?.querySelector<HTMLElement>("[data-stop]"))?.focus();
  });
  useLayoutEffect(() => hold(), [draw]);

  const beside = sides.names + sides.before + sides.after + sides.none;
  const track = Math.max(wide - beside, least * axis.cuts.length);
  const closeBy = (cells: Cell[], needs: number) => track * Math.min(...cells.map((c) => c.size)) < needs;
  const [close, tight] = [closeBy(axis.months, 76 * by), closeBy(axis.cuts, 43 * by)];
  const size = { "--names": `${sides.names}px`, "--before": `${sides.before}px`, "--after": `${sides.after}px`, "--none": `${sides.none}px`, "--least": `${least * axis.cuts.length}px`, "--high": `${high}px`, "--head": `${headHigh}px` } as CSSProperties;
  // They stay as they are while the rows move.
  const head = useMemo(() => (
    <div ref={dates} className="nx-dates-head" role="rowgroup">
      <div role="row" className="nx-dates-row" aria-rowindex={1}>
        <div role="columnheader" className="nx-dates-name">{heads.names}</div>
        {!!drawnAs.before && <div role="columnheader" className="nx-dates-side">{heads.before}</div>}
        <div className="nx-dates-axis" {...(named ? { role: "presentation" } : { role: "columnheader", "aria-label": `${axis.months[0]!.label} to ${axis.months.at(-1)!.label}` })}>
          {axis.months.map((m) => <span key={m.key} className="nx-dates-month" data-close={close || undefined} style={over(m)} aria-hidden><b>{m.label}{m.year && <small> {m.year}</small>}</b></span>)}
          {axis.cuts.map((c, i) => <span key={c.key} className="nx-dates-cut" style={over(c)} {...(named ? { role: "columnheader", "aria-label": named(i) } : { "aria-hidden": true })}>{axis.cuts.length > axis.months.length && <span>{tight ? c.short : c.label}</span>}{under?.(i)}</span>)}
          {now !== undefined && <i className="nx-dates-now" style={{ insetInlineStart: share(now) }} aria-hidden />}
        </div>
        {!!drawnAs.after && <div role="columnheader" className="nx-dates-side">{heads.after}</div>}
        {!!drawnAs.none && <div role="columnheader" className="nx-dates-none">{heads.none}</div>}
      </div>
    </div>
  ), [axis, close, tight, drawnAs, heads, under, named, now]);
  const lines = useMemo(() => (
    <div className="nx-dates-row nx-dates-lines" aria-hidden>
      <div className="nx-dates-axis">
        {!named && axis.cuts.map((c) => <i key={c.key} data-month={axis.months.some((m) => m.key === c.key) || undefined} style={{ insetInlineStart: share(c.at) }} />)}
        {now !== undefined && <i className="nx-dates-now" style={{ insetInlineStart: share(now) }} />}
      </div>
    </div>
  ), [axis, named, now]);
  const said = tip && rows[tip.row] !== undefined ? tell(rows[tip.row]!, tip.mark) : null;
  return (
    <>
      {near && <Where near={near} month={() => monthAt(null)} />}
      <div
        ref={box} data-time={near ? "" : undefined} className="hd-scroll nx-dates" role="grid" aria-label={label} aria-rowcount={rows.length + 1} style={size}
        onScroll={moved}
        onPointerOver={(e) => { if (e.pointerType === "mouse") point(e); }} onPointerLeave={() => setTip(null)}
        onFocus={focused} onBlur={() => { reached.current = null; setTip(null); }}
        onClick={press} onKeyDown={go}
      >
        {head}
        <div className="nx-dates-body" role="rowgroup" style={paper ? undefined : { blockSize: rows.length * high }}>
          {lines}
          {drawn.map((i) => <Row key={rowKey(rows[i]!)} r={rows[i]!} i={i} top={i * high} stop={i === held} open={rowKey(rows[i]!) === openKey} leads={leads?.(rows[i]!)} before={!!sides.before} after={!!sides.after} none={!!sides.none} draw={draw as (r: unknown) => ReturnType<typeof draw>} cells={!!named} />)}
        </div>
      </div>
      {said && <Tip of={tip!.of}>{said}</Tip>}
    </>
  );
}
export const share = (of: number) => `${(of * 100).toFixed(3)}%`;
export const over = ({ at, size }: Pick<Cell, "at" | "size">): CSSProperties => ({ insetInlineStart: share(at), inlineSize: share(size) });

interface RowProps {
  r: unknown;
  i: number;
  top: number;
  stop: boolean;
  open: boolean;
  leads?: string;
  /** Which columns stand beside the dates. */
  before: boolean;
  after: boolean;
  none: boolean;
  draw: (r: unknown) => ReturnType<DateRowsProps<unknown>["draw"]>;
  /** Each cut is a cell of its own. */
  cells: boolean;
}
const Row = memo(function Row({ r, i, top, stop, open, leads, before, after, none, draw, cells }: RowProps) {
  const it = draw(r);
  return (
    <div role="row" aria-rowindex={i + 2} aria-selected={open} data-row={i} data-leads={leads} className="nx-dates-row" style={{ insetBlockStart: top }}>
      <div role="rowheader" className="nx-dates-name"><button type="button" data-stop tabIndex={stop ? 0 : -1} >{it.name}{it.says && <span className="hd-sr">. {it.says}</span>}</button></div>
      {before && <div role="gridcell" className="nx-dates-side">{it.before}</div>}
      <div role={cells ? "presentation" : "gridcell"} className="nx-dates-axis">{it.dates}</div>
      {after && <div role="gridcell" className="nx-dates-side">{it.after}</div>}
      {none && <div role="gridcell" className="nx-dates-none">{it.none}</div>}
    </div>
  );
});

/** Beside what it speaks of, and always inside the window. */
function Tip({ of, children }: { of: DOMRect; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const { width, height } = el.getBoundingClientRect();
    const under = of.bottom + 8 + height <= innerHeight - 8;
    el.style.insetBlockStart = `${Math.max(8, under ? of.bottom + 8 : of.top - 8 - height)}px`;
    el.style.insetInlineStart = `${Math.max(8, Math.min(innerWidth - width - 8, of.left + Math.min(of.width, 60) / 2 - 24))}px`;
  });
  return <div ref={box} className="hd-tip nx-dates-tip" role="presentation">{children}</div>;
}
/** What stands in place of the rows, as a list says it: they are read, they could not be read, there are none. `children` else. */
export function DateFrame({ answer, failed, instead, empty, mayPublish, toolbar, excel, legend, note, children }: {
  answer: Answered<unknown>;
  /** “The orders could not be read”. */
  failed: string;
  instead?: ReactNode;
  /** Null: there are rows. */
  empty: ReactNode;
  mayPublish: boolean;
  toolbar?: ReactNode;
  excel?: ExcelProps;
  legend: ReactNode;
  note: ReactNode;
  children: ReactNode;
}) {
  const { data, error, busy, old, again, waits } = answer;
  const full = useFullList(!waits);
  if (waits) return <Waits of={waits} mayPublish={mayPublish} />;
  const reading = busy || error?.code === "stale";
  const body = () => {
    if (instead) return instead;
    if (reading && (!data || old || error)) return <Loading rows={10} />;
    if (error) return <Failed title={failed} onRetry={again}>{error.message}</Failed>;
    return empty;
  };
  const other = body();
  return (
    <div className="nx-list nx-dated" aria-busy={reading || undefined}>
      {(toolbar || full) && <div className="hd-toolbar">{toolbar}{full}</div>}
      {other ? <div className="nx-scroll">{other}</div> : children}
      {!other && <div className="hd-table-foot nx-dates-foot">{legend}<p>{note}</p>{excel && <Excel {...excel} />}</div>}
    </div>
  );
}
