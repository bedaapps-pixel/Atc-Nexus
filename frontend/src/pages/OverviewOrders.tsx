import { Button, Failed, Loading, useHadi } from "hadi-ui";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { to } from "../addresses";
import { ordersNamed, type Board } from "../api/board";
import type { ApiError } from "../api/call";
import type { OrderRow } from "../api/orders";
import { partIn } from "../board";
import { useLoad } from "../hooks";
import { To } from "../parts";
import type { Months } from "../range";
import { ORDERS } from "../words";
import { HELD } from "../words/orders";
import { FLOW, LISTED, PART } from "../words/overview";
import { PAGE } from "../words/menu";

/** Some orders of the page, by their places in the board, and the list that opens on the very same ones where MO Readiness has one. */
export interface Behind {
  title: string;
  rows: number[];
  href?: string;
}
/** So many names come in one answer. */
const SOME = 60;

/** Reads the names of the first so many. What was read stands there while the next ones come. */
export function useNamed(board: Board, rows: number[], first: number, onStop: (e: ApiError) => void) {
  const n = rows.slice(0, first).map((i) => board.orders.n[i]!);
  const parts = Array.from({ length: Math.ceil(n.length / SOME) }, (_, i) => n.slice(i * SOME, (i + 1) * SOME));
  return useLoad(n.length ? `${board.revision} ${n.join()}` : null, () => Promise.all(parts.map((p) => ordersNamed(board.revision, p))).then((all) => all.flatMap((a) => a.rows)), onStop);
}

/** The orders behind a figure of the page, beside it. The heading takes the keyboard when somebody opened it, and Escape gives it back. */
export function OrderList({ behind, board, months, onClose, onStop }: { behind: Behind; board: Board; months: Months; onClose: () => void; onStop: (e: ApiError) => void }) {
  const id = useId();
  const { format } = useHadi();
  const [first, setFirst] = useState(SOME);
  const { title, rows, href } = behind;
  const { data, error, busy, again } = useNamed(board, rows, first, onStop);
  const head = useRef<HTMLHeadingElement>(null);
  const from = useRef<Element | null>(null);
  useEffect(() => {
    const now = document.activeElement;
    if (!now || now === document.body) return; // it came with the address
    if (now !== head.current) from.current = now;
    head.current?.focus();
  }, []);
  const close = () => {
    onClose();
    if (from.current?.isConnected) (from.current as HTMLElement).focus();
  };
  const left = rows.length - first;
  return (
    <section className="nx-over-box nx-over-side" data-scrolls aria-labelledby={id} onKeyDown={(e: KeyboardEvent) => e.key === "Escape" && close()}>
      <header>
        <h2 id={id} ref={head} tabIndex={-1}>{title}</h2>
        <span className="hd-end"><Button variant="quiet" onClick={close}>{LISTED.close}</Button></span>
        <span className="hd-note">{format.count(rows.length, ORDERS)}, {LISTED.order}</span>
      </header>
      <div className="nx-over-rows" tabIndex={0} role="group" aria-labelledby={id} aria-busy={busy}>
        {data && <ul>{data.map((r) => <OrderLine key={r.n} of={r} months={months} />)}</ul>}
        {error && !busy ? <Failed title="The orders could not be read" onRetry={again}>{error.message}</Failed> : !data && rows.length > 0 && <Loading rows={8} />}
        {data && left > 0 && <Button variant="quiet" busy={busy} onClick={() => setFirst(first + SOME)}>{LISTED.more(Math.min(SOME, left))}</Button>}
      </div>
      {href && <footer className="hd-note"><To href={href}>{LISTED.open(PAGE.orders)}</To></footer>}
    </section>
  );
}

const waitsFor = (r: OrderRow): string => {
  const [first] = r.held;
  if (!first) return "";
  if (first.kind === "check") return LISTED.files;
  if (first.kind === "start") return HELD.start;
  return LISTED.waits(first.kind === "buy" ? first.material : first.supplier || HELD.unnamed.toLowerCase(), new Set(r.held.map((h) => h.key)).size - 1);
};
/** An order in one line: its state, its name as people say it, what holds it, and its Start. */
export function OrderLine({ of: r, months, end }: { of: OrderRow; months: Months; end?: ReactNode }) {
  const { format } = useHadi();
  const { label } = PART[partIn(r)];
  const says = [r.sec && r.ref, waitsFor(r)].filter(Boolean).join(". ");
  return (
    <li data-part={partIn(r)}>
      <i title={label} aria-hidden />
      <span className="nx-over-who">
        <To href={to.order(r.ref, months)} or={<b>{r.sec || r.ref}</b>}><b title={r.product}>{r.sec || r.ref}</b></To>
        <span className="hd-sr">{label}. </span>
        <small title={says}>{says}</small>
      </span>
      <span className="nx-over-day">{end ?? (r.start ? format.date(r.start) : FLOW.never)}</span>
    </li>
  );
}
