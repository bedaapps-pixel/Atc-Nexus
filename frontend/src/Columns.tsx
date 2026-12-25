import { Button, Checkbox, IconButton, Popover, emptyState, type Column, type TableState } from "hadi-ui";
import { ArrowDown, ArrowUp, Columns3 } from "lucide-react";
import { use, type KeyboardEvent, type PointerEvent } from "react";
import { Wider } from "./hooks";
import { shown } from "./table";
import { COLUMNS_OF } from "./words/panel";

/**
 * What `DataTable` lets a person do with its columns, for a table that Nexus draws itself (Procurement): hide them, put
 * them in another order, and pull them wider. It keeps the same `TableState`, so that a kept view holds it too.
 */
export type Head = Pick<Column<never>, "id" | "header"> & { width: number };
export interface SetUp<H extends Head> {
  state: TableState;
  onState: (next: TableState) => void;
  /** All that can be moved, in the order they have at first. */
  heads: H[];
}
const asColumns = <H extends Head>(heads: H[]): (H & Column<never>)[] => heads.map((h) => ({ value: () => null, ...h }));
/** Those that are seen, in the person's order, each as wide as they made it. */
export const seen = <H extends Head>({ state, heads }: Omit<SetUp<H>, "onState">): H[] =>
  shown<never>([], asColumns(heads), state).columns.map((c) => ({ ...heads.find((h) => h.id === c.id)!, width: widthOf(state, c as Head) }));
const LEAST = 48;
const widthOf = (state: TableState, { id, width }: Head) => Math.max(LEAST, state.widths[id] ?? width);

/** “Columns”, in the bar of the table. `stays`: the first column, which is always there. */
export function ColumnsButton<H extends Head>({ state, onState, heads, stays }: SetUp<H> & { stays: string }) {
  const all = shown<never>([], asColumns(heads), { ...state, hidden: Object.fromEntries(heads.map((h) => [h.id, false])) }).columns;
  const on = seen({ state, heads }).map((h) => h.id);
  const move = (id: string, by: 1 | -1) => {
    const order = all.map((c) => c.id);
    const at = order.indexOf(id);
    if (order[at + by] === undefined) return;
    [order[at], order[at + by]] = [order[at + by]!, id];
    onState({ ...state, order });
  };
  return (
    <Popover label={COLUMNS_OF.title} align="end" trigger={<Button variant="quiet" className="nx-columns" icon={<Columns3 />} aria-label={COLUMNS_OF.title} title={COLUMNS_OF.title}><span>{COLUMNS_OF.title}</span></Button>}>
      <div className="hd-columns">
        <div><Checkbox label={stays} checked disabled onChange={() => undefined} /></div>
        {all.map(({ id, header }, i) => (
          <div key={id}>
            <Checkbox label={header} checked={on.includes(id)} disabled={on.length === 1 && on[0] === id} onChange={() => onState({ ...state, hidden: { ...state.hidden, [id]: on.includes(id) } })} />
            <span className="hd-row">
              <IconButton tip={false} label={COLUMNS_OF.earlier(header)} icon={<ArrowUp />} disabled={!i} onClick={() => move(id, -1)} />
              <IconButton tip={false} label={COLUMNS_OF.later(header)} icon={<ArrowDown />} disabled={i === all.length - 1} onClick={() => move(id, 1)} />
            </span>
          </div>
        ))}
        <Button variant="quiet" onClick={() => onState({ ...emptyState, sort: state.sort, filters: state.filters })}>{COLUMNS_OF.reset}</Button>
      </div>
    </Popover>
  );
}

/**
 * At the end of a head, as in `DataTable`: pulled, moved by the arrow keys, and pressed twice for the first width.
 * `size`: how large the table is drawn. A `width` of 0 is of a column that takes what the others leave: it is pulled
 * from as wide as it stands there.
 */
export function Pull({ state, onState, head, size, least = LEAST }: Pick<SetUp<Head>, "state" | "onState"> & { head: Head; size: number; least?: number }) {
  const wider = use(Wider); // it is kept for the letters of the beginning, as in every table
  const set = (width: number) => onState({ ...state, widths: { ...state.widths, [head.id]: Math.max(least, Math.round(width)) } });
  const standing = (el: HTMLElement) => head.width || el.parentElement!.getBoundingClientRect().width / size / wider;
  const pull = (e: PointerEvent<HTMLElement>) => {
    if (e.button) return;
    e.preventDefault();
    const was = standing(e.currentTarget);
    const [el, from, turn] = [e.currentTarget, e.clientX, getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1];
    el.setPointerCapture(e.pointerId);
    const move = (m: globalThis.PointerEvent) => set(was + ((m.clientX - from) * turn) / size / wider);
    const end = () => {
      el.removeEventListener("pointermove", move);
      for (const over of ["pointerup", "pointercancel", "lostpointercapture"]) el.removeEventListener(over, end);
    };
    el.addEventListener("pointermove", move);
    for (const over of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(over, end);
  };
  const press = (e: KeyboardEvent<HTMLElement>) => {
    const turn = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
    const by = { ArrowRight: 16 * turn, ArrowLeft: -16 * turn }[e.key];
    if (!by) return;
    e.preventDefault();
    set(standing(e.currentTarget) + by);
  };
  const usual = () => onState({ ...state, widths: Object.fromEntries(Object.entries(state.widths).filter(([id]) => id !== head.id)) });
  return <span className="hd-grip" role="separator" aria-orientation="vertical" aria-label={COLUMNS_OF.width(head.header)} aria-valuenow={head.width || least} aria-valuemin={least} tabIndex={0} onPointerDown={pull} onDoubleClick={usual} onKeyDown={press} />;
}
