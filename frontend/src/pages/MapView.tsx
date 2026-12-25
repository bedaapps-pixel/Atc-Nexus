import { Button, Empty, Facts, Failed, Loading, Status, useHadi, useMedia, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { use, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { useNavigationType } from "react-router";
import { to } from "../addresses";
import { nameOf } from "../board";
import { keyOf } from "../api/materials";
import { orderMap, orders, type Give, type OrderMap } from "../api/orders";
import { Chooser } from "../Chooser";
import { useAnswer, useRoom, useStep, useView, Wider } from "../hooks";
import "../map.css";
import { drawingOf, orderId, pathOf, placed, REST, todoOf, treeOf, unknownIn, wayOf, type Branch, type Drawing, type Made, type Thing, type Who } from "../order-map";
import { firstHeld, Shares, useOrderChoices, useOrderRow } from "../order-parts";
import { Excluded, outside, Period, To, Top, Up, Waits, type PageProps } from "../parts";
import { inList, quantity } from "../quantity";
import { inAddress, monthsIn, type Months } from "../range";
import { DAYS, MATERIALS, NO_SEC } from "../words";
import { asksIn } from "../words/buying";
import { MAP } from "../words/map";
import { PAGE } from "../words/menu";
import { NO_DAY, NO_START, STATE, UNCONFIRMED_SHORT, WHAT_TO_DO } from "../words/orders";
import { Entry, Starts } from "./OrderPanel";

/** One order drawn: who gives what for it, and where it is stuck (T130). */
export function MapView({ plan, active, user, onStop }: PageProps) {
  const view = useView();
  const { revision } = plan;
  const months = monthsIn(view.get, plan.defaultMonths);
  const of = view.get("of");
  const named = useOrderRow(of, revision, months, onStop); // before the list: it is there first
  const list = useAnswer(`${revision} ${months}`, () => orders(revision, months), onStop);
  const rows = list.old ? undefined : list.data?.rows;
  const row = of ? named.row : rows ? firstHeld(rows) : null;
  const ref = of || row?.ref || "";
  const drawn = useAnswer(row ? `${revision} ${row.n}` : null, () => orderMap(row!.n, revision), onStop);
  const choose = (next: string) => view.set({ of: next, open: null });

  const choices = useOrderChoices(rows, row);

  const body = () => {
    const answers = [named.answer, drawn, list];
    const waits = answers.map((x) => x.waits).find(Boolean);
    if (waits) return <Waits of={waits} mayPublish={user.mayPublish} />;
    const instead = outside(months, plan, active, list, view.set);
    if (instead) return <div className="nx-scroll">{instead}</div>;
    const failed = answers.find((a) => a.error && a.error.code !== "stale" && !a.busy);
    if (failed) return <div className="nx-scroll"><Failed title="The order could not be read" onRetry={failed.again}>{failed.error!.message}</Failed></div>;
    if (rows && !ref) return <div className="nx-scroll"><Empty title={MAP.none.title}>{MAP.none.means}</Empty></div>;
    if (named.gone) return <div className="nx-scroll"><Empty title={MAP.gone.title(ref)}>{MAP.gone.means}</Empty></div>;
    if (!drawn.data || !row || drawn.old) return <div className="nx-scroll"><Loading rows={12} /></div>;
    return <div className="nx-scroll nx-map-page" tabIndex={0} role="group" aria-label={MAP.title}><Drawn key={ref} data={drawn.data} months={months} view={view} cutoff={active.cutoff} /></div>;
  };
  return (
    <DataPage
      title={MAP.title}
      strip={
        <Top
          title={MAP.title}
          views={<><Up href={to.orders({ months })}>{PAGE.orders}</Up><b className="nx-page-name">{MAP.title}</b><Chooser className="nx-map-pick" label={MAP.choose} says={ref || "…"} value={ref} onChange={choose} options={choices} /><Period months={months} plan={plan} onChange={(m) => view.set(inAddress(m))} /></>}
          shows={ref}
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
          months={months}
        />
      }
      table={body()}
    />
  );
}

interface Shown {
  data: OrderMap;
  months: Months;
}
/** Narrower than this it is a tree: the same as in map.css. The assistant beside it takes of its room too. */
const NARROW = 868;
function Drawn({ data, months, view, cutoff }: Shown & { view: ReturnType<typeof useView>; cutoff: string }) {
  const id = useId();
  const main = useRef<HTMLDivElement>(null);
  const phone = useMedia("(max-width: 900px)");
  const small = useRoom(main, { w: phone ? 0 : NARROW + 1, h: 0 }).w <= NARROW;
  const { format, t } = useHadi();
  const [all, setAll] = useStep(`all of ${data.order.ref}`, () => false);
  const [table, setTable] = useStep(`table of ${data.order.ref}`, () => false);
  const d = useMemo(() => drawingOf(data, all), [data, all]);
  const open = view.open && [...d.whos, ...d.things, ...d.orders].some((x) => x.id === view.open) ? view.open : null;
  const press = (piece: string) => (piece === REST ? setAll(true) : open === piece ? view.close() : view.show(piece));
  const o = data.order;
  // As the panel of the order counts them: each line of the file once.
  const holding = data.lines.filter((l) => l.holds).length;
  const title = unknownIn(data) === "itself" ? MAP.blank : holding ? MAP.held(format.number(holding), holding === 1, format.number(data.lines.length)) : data.todo.length ? MAP.itself : MAP.free;
  const detail = <Detail d={d} data={data} open={open} months={months} onClose={view.close} cutoff={cutoff} />;
  return (
    <div ref={main} className="nx-over-main nx-map-main">
      <section className="nx-over-box" aria-labelledby={id}>
        <header>
          <h2 id={id}>{title}</h2>
          <span className="hd-end">
            {all && <Button variant="quiet" onClick={() => setAll(false)}>{MAP.fold}</Button>}
            <Button variant="quiet" onClick={() => setTable(!table)}>{table ? t.showChart : t.showTable}</Button>
          </span>
          {data.noStart.length > 0 && <span className="hd-note">{NO_START(data.noStart)}</span>}
        </header>
        {table ? <Table d={d} data={data} months={months} /> : small ? <Tree d={d} data={data} open={open} onPress={press} detail={detail} /> : <Chart d={d} data={data} open={open} onPress={press} label={`${MAP.title}: ${o.ref}. ${title}`} />}
        {!table && <p className="hd-note">{MAP.note}</p>}
        {!table && <Key d={d} />}
      </section>
      {!(small && open && !table) && detail}
    </div>
  );
}
/** What the colours in sight mean. */
function Key({ d }: { d: Drawing }) {
  const seen = new Set([...d.things, ...d.whos, ...d.orders, ...(d.rest ? [d.rest] : [])].map((x) => x.part));
  return <ul className="nx-key nx-map-key">{(Object.keys(MAP.key) as (keyof typeof MAP.key)[]).filter((p) => seen.has(p)).map((p) => <li key={p} data-part={p}><i aria-hidden />{MAP.key[p]}</li>)}</ul>;
}

// ------------------------------------------------------------------ the pieces

/** The same words in the drawing and in the tree of a phone. */
function whoSays({ is, gives }: Pick<Who, "is" | "gives">, things: number, format: Format): [name: string | null, says: string] {
  if (is !== "supplier") return [MAP.who[is].name, MAP.who[is].says(things)];
  const late = Math.max(0, ...gives.map((g) => g.days ?? 0));
  if (gives.some((g) => !g.usable)) return [null, late ? MAP.late(format.count(late, DAYS)) : UNCONFIRMED_SHORT];
  const slow = gives.filter((g) => g.late);
  const day = (slow.length ? slow : gives).map((g) => g.usable!).sort().at(-1);
  return [null, !day ? "" : slow.length ? MAP.tooLate(format.dateShort(day)) : MAP.inTime(format.dateShort(day))];
}

function WhoFace({ w, things }: { w: Who; things: number }) {
  const { format } = useHadi();
  const [name, says] = whoSays({ is: w.is, gives: w.judged.length ? w.judged : w.gives }, things, format);
  return <><b title={name ?? nameOf(w)}>{name ?? nameOf(w)}</b><small>{says}</small></>;
}
function ThingFace({ t }: { t: Thing }) {
  const lacks = t.holds ? t.missing || t.overdue : 0;
  return (
    <>
      <span className="nx-map-top"><b>{t.code || MAP.noCode}</b><span>{t.need === null ? "—" : `${inList(t.need)} ${t.uom}`}</span></span>
      <small title={t.name}>{t.name}</small>
      <Shares of={t} />
      <span className="hd-sr">{MAP.key[t.part]}{lacks ? `, ${quantity(lacks)} ${t.uom}` : ""}</span>
    </>
  );
}
const OrderFace = ({ o }: { o: Made }) => <><b>{o.sec || o.ref}</b><small>{o.sec ? o.ref : NO_SEC}{o.noStart && `. ${MAP.noStart}`}</small></>;
function RootFace({ data: { order: o } }: { data: OrderMap }) {
  const { format } = useHadi();
  return (
    <>
      <Status tone={STATE[o.status].tone}>{STATE[o.status].label}</Status>
      <b>{o.sec || o.ref}</b>
      <small>{o.sec ? o.ref : NO_SEC}</small>
      <small title={o.product}>{o.product}</small>
      <span>{o.start ? <>Start <b>{format.dateShort(o.start)}</b></> : MAP.noStart}</span>
      <span>{o.ready && o.status !== "ready" ? <>Can start <b>{format.dateShort(o.ready)}</b></> : o.why ? NO_DAY(o.why) : STATE[o.status].label}</span>
    </>
  );
}
const thingsOf = (d: Drawing, id: string) => d.ties.filter((e) => e.from === id).length;
const faceOf = (d: Drawing, data: OrderMap, id: string): ReactNode => {
  const [w, t, o] = [d.whos.find((x) => x.id === id), d.things.find((x) => x.id === id), d.orders.find((x) => x.id === id)];
  if (w) return <WhoFace w={w} things={thingsOf(d, id)} />;
  if (t) return <ThingFace t={t} />;
  if (o) return o.depth ? <OrderFace o={o} /> : <RootFace data={data} />;
  return <><b>{MAP.rest(String(d.rest!.things.length))}</b></>;
};

interface PiecesProps {
  d: Drawing;
  data: OrderMap;
  open: string | null;
  onPress: (id: string) => void;
}
interface PieceProps extends Pick<PiecesProps, "d" | "data" | "onPress"> {
  id: string;
  is: Branch["is"];
  on: boolean;
  dim?: boolean;
  style?: CSSProperties;
  onSeen?: (id: string | null) => void;
}
function Piece({ d, data, id, is, on, dim, style, onPress, onSeen }: PieceProps) {
  const of = [...d.whos, ...d.things, ...d.orders].find((x) => x.id === id);
  const holds = of ? ("holds" in of ? of.holds : d.ties.some((e) => e.from === id && e.holds)) : false;
  const worst = d.worst.has(id);
  return (
    <button
      type="button" className="nx-piece" data-is={is} data-part={of?.part ?? "ready"} data-holds={holds || undefined} data-worst={worst || undefined} data-dim={dim || undefined}
      aria-pressed={is === "rest" ? undefined : on} aria-expanded={is === "rest" ? false : undefined} style={style}
      onClick={() => onPress(id)} onPointerEnter={() => onSeen?.(id)} onPointerLeave={() => onSeen?.(null)} onFocus={() => onSeen?.(id)} onBlur={() => onSeen?.(null)}
    >
      {faceOf(d, data, id)}
    </button>
  );
}

// ------------------------------------------------------------------ the drawing

/** The room of the drawing: as wide as its box, and as high as the page leaves free around it. The box itself grows with what is drawn, so its height says nothing. */
const LEAST = 480; // the same as in map.css
function useFree(box: RefObject<HTMLElement | null>) {
  const [room, setRoom] = useState({ w: 1000, h: 600 });
  useLayoutEffect(() => {
    const at = box.current;
    const [main, page] = [at?.closest<HTMLElement>(".nx-map-main"), at?.closest<HTMLElement>(".nx-map-page")];
    if (!at || !main || !page) return;
    const measure = () => {
      const { paddingBlockStart, paddingBlockEnd } = getComputedStyle(page);
      const [w, free] = [at.clientWidth, page.clientHeight - (Number.parseFloat(paddingBlockStart) || 0) - (Number.parseFloat(paddingBlockEnd) || 0) - (main.offsetHeight - at.clientHeight)];
      const h = Math.max(LEAST, free);
      if (w) setRoom((was) => (was.w === w && was.h === h ? was : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const see = new ResizeObserver(measure);
    for (const one of [at, page]) see.observe(one);
    return () => see.disconnect();
  }, [box]);
  return room;
}

function Chart({ d, data, open, onPress, label }: PiecesProps & { label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const room = useFree(box);
  const by = use(Wider);
  const { boxes, columns, w, h } = useMemo(() => placed(d, room, by), [d, room, by]);
  const [over, setOver] = useState<string | null>(null);
  const at = over ?? open;
  const lit = useMemo(() => (at && boxes.has(at) ? pathOf(at, d.ties) : null), [at, d, boxes]);
  /** Every line with its way. A hover changes neither. What ends at one piece spreads along its edge, in the order in which it comes; what holds the order lies on top. */
  const drawn = useMemo(() => {
    const into = new Map<string, { i: number; y: number }[]>();
    d.ties.forEach((e, i) => {
      if (!into.has(e.to)) into.set(e.to, []);
      into.get(e.to)!.push({ i, y: boxes.get(e.from)!.y });
    });
    const ends = new Map<number, number>();
    for (const of of into.values()) of.sort((a, b) => a.y - b.y).forEach(({ i }, k) => ends.set(i, of.length === 1 ? 0.5 : 0.2 + (0.6 * k) / (of.length - 1)));
    return d.ties
      .map((e, i) => ({ ...e, i, worst: e.holds && d.worst.has(e.from) && d.worst.has(e.to), way: wayOf(boxes.get(e.from)!, boxes.get(e.to)!, ends.get(i), boxes.values()) }))
      .sort((a, b) => Number(a.holds) - Number(b.holds) || Number(a.worst) - Number(b.worst));
  }, [d, boxes]);
  const piece = (id: string, is: PieceProps["is"]) => {
    const b = boxes.get(id)!;
    return <Piece key={id} {...{ d, data, id, is, onPress }} on={open === id} dim={!!lit && !lit.has(id)} onSeen={setOver} style={{ insetInlineStart: b.x, insetBlockStart: b.y, inlineSize: b.w, blockSize: b.h }} />;
  };
  return (
    <div className="nx-map-room" ref={box}>
      <div className="nx-map" role="group" aria-label={label} style={{ inlineSize: w, blockSize: h }}>
        {columns.map((c, i) => <span key={i} className="nx-map-head" aria-hidden style={{ insetInlineStart: c.x, inlineSize: c.w }}>{MAP.columns[c.is]}</span>)}
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden data-at={lit ? "" : undefined}>
          {drawn.map(({ i, from, to: end, part, holds, worst, way }) => (
            <g key={i} data-part={part} data-holds={holds || undefined} data-worst={worst || undefined} data-lit={(lit?.has(from) && lit.has(end)) || undefined}>
              {worst && <path d={way} className="nx-tie-glow" />}
              <path d={way} className="nx-tie" />
              {part === "covered" && !holds && <path d={way} className="nx-tie-moves" />}
            </g>
          ))}
        </svg>
        {d.whos.map((x) => piece(x.id, "who"))}
        {d.things.map((x) => piece(x.id, "thing"))}
        {d.rest && piece(REST, "rest")}
        {d.orders.map((x) => piece(x.id, x.depth ? "part" : "root"))}
      </div>
    </div>
  );
}

/** On a phone from the order down: what it asks for, and under each who gives it. */
function Tree({ d, data, open, onPress, detail }: PiecesProps & { detail: ReactNode }) {
  const tree = useMemo(() => treeOf(d), [d]);
  const branch = ({ id, is, holds, part, first, below }: Branch): ReactNode => (
    <li key={id} data-holds={holds || undefined} data-part={part}>
      <Piece {...{ d, data, id, onPress, is }} on={open === id} />
      {open === id && first && detail}
      {below.length > 0 && <ul>{below.map(branch)}</ul>}
    </li>
  );
  return <ul className="nx-map-tree">{branch(tree)}</ul>;
}

// ------------------------------------------------------------------ the same as a table

function Table({ d, data, months }: Shown & { d: Drawing }) {
  const { format } = useHadi();
  const every = [...d.things, ...(d.rest?.things ?? [])];
  const whos = (t: Thing) => d.ties.filter((e) => e.to === t.id).map((e) => d.whos.find((w) => w.id === e.from)!);
  const figures = [["stock", MAP.parts.stock], ["overdue", MAP.parts.late], ["dated", MAP.parts.dated], ["missing", MAP.parts.missing]] as const;
  return (
    <div className="hd-scroll nx-over-rows nx-map-rows" tabIndex={0} role="group" aria-label={`${MAP.title}: ${data.order.ref}`}>
      <table className="hd-table hd-table-auto">
        <thead><tr><th scope="col">{MAP.table.material}</th><th scope="col" data-kind="number">{MAP.table.needs}</th>{figures.map(([of, name]) => <th key={of} scope="col" data-kind="number">{name}</th>)}<th scope="col">{MAP.table.who}</th><th scope="col">{MAP.table.for}</th></tr></thead>
        <tbody>
          {every.map((t) => (
            <tr key={t.id}>
              <th scope="row"><span className="nx-two"><strong>{t.code ? <To href={to.material(t, months)} or={t.code}>{t.code}</To> : MAP.noCode}</strong><small className="hd-note">{t.name}{t.uom && `, ${t.uom}`}{t.excluded && <>, <Excluded /></>}</small></span></th>
              <td data-kind="number">{quantity(t.need)}</td>
              {figures.map(([of]) => <td key={of} data-kind="number" data-tone={of === "missing" && t.holds && t.missing ? "danger" : undefined}>{quantity(t[of])}</td>)}
              <td>{whos(t).map((w) => { const [name, says] = whoSays({ is: w.is, gives: w.gives.filter((g) => t.lines.some((l) => l.row === g.row)) }, 1, format); return <span key={w.id} className="nx-under">{name ?? <To href={to.supplier(w.key, months)} or={nameOf(w)}>{nameOf(w)}</To>}{says && <small className="hd-note"><span className="hd-sr">, </span>{says}</small>}</span>; })}</td>
              <td>{[...new Set(t.lines.map((l) => l.via || data.order.ref))].join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------------ what is in hand

/** Beside the drawing: what to do about the order, or about the piece that was pressed. */
function Detail({ d, data, open, months, onClose, cutoff }: Shown & { d: Drawing; open: string | null; onClose: () => void; cutoff: string }) {
  const id = useId();
  const { format } = useHadi();
  const head = useRef<HTMLHeadingElement>(null);
  const [came] = useState(useNavigationType());
  const was = useRef(came === "PUSH" ? null : open);
  useEffect(() => {
    if (open && open !== was.current) head.current?.focus({ preventScroll: true });
    was.current = open;
  }, [open]);
  const root = orderId(data.order.ref);
  const whole = !open || open === root;
  const o = data.order;
  const [w, t, part] = [d.whos.find((x) => x.id === open), d.things.find((x) => x.id === open), whole ? undefined : d.orders.find((x) => x.id === open)];
  const todo = whole ? data.todo : todoOf(open, d, data.todo);
  const name = w ? (w.is === "supplier" ? nameOf(w) : MAP.who[w.is].name) : t ? t.code || MAP.noCode : part ? part.sec || part.ref : WHAT_TO_DO;
  return (
    <section className="nx-over-box nx-map-side" aria-labelledby={id} onKeyDown={(e) => e.key === "Escape" && open && onClose()}>
      <header>
        <h2 id={id} ref={head} tabIndex={-1}>{name}</h2>
        {open && <span className="hd-end"><Button variant="quiet" onClick={onClose}>{MAP.whole}</Button></span>}
        {t && <span className="hd-note">{t.name}</span>}
        {part && <span className="hd-note">{part.ref}</span>}
      </header>
      <div className="nx-map-says" tabIndex={0} role="group" aria-labelledby={id}>
        {whole && <Starts o={o} cutoff={cutoff} />}
        {part && <p><Status tone={STATE[data.parts.find((p) => p.ref === part.ref)!.status].tone}>{STATE[data.parts.find((p) => p.ref === part.ref)!.status].label}</Status></p>}
        {t && <ThingFacts t={t} />}
        {todo.length > 0 ? <ol className="hd-lines nx-lines">{todo.map((x, i) => <Entry key={i} t={x} months={months} format={format} />)}</ol> : !whole && <p className="hd-note">{MAP.nothingToDo}</p>}
        {w?.is === "supplier" && <Gives of={w.gives} data={data} />}
        <p className="nx-map-ways">
          {whole && <To href={to.order(o.ref, months)}>{MAP.list}</To>}
          {whole && data.partOf && <To href={to.map(data.partOf.ref, months)}>{`${MAP.open.order}: ${data.partOf.ref}`}</To>}
          {w?.is === "supplier" && !todo.length && <To href={to.supplier(w.key, months)}>{MAP.open.supplier}</To>}
          {t?.code && <To href={to.material(t, months)}>{MAP.open.material}</To>}
          {part && <To href={to.map(part.ref, months)}>{MAP.open.order}</To>}
        </p>
      </div>
      {whole && data.lines.length > 0 && <footer className="hd-note">{format.count(new Set(data.lines.map(keyOf)).size, MATERIALS)}{data.parts.length > 0 && `, ${MAP.made(data.parts.length)}`}</footer>}
    </section>
  );
}
const ThingFacts = ({ t }: { t: Thing }) => (
  <Facts
    items={[
      { label: MAP.table.needs, value: t.need === null ? MAP.unknown : `${quantity(t.need)} ${t.uom}` },
      { label: MAP.parts.stock, value: quantity(t.stock) },
      ...(t.overdue ? [{ label: MAP.parts.late, value: quantity(t.overdue) }] : []),
      ...(t.dated ? [{ label: MAP.parts.dated, value: quantity(t.dated) }] : []),
      ...(t.missing ? [{ label: MAP.parts.missing, value: quantity(t.missing) }] : []),
    ]}
  />
);
/** Each delivery and what this order has of it. */
function Gives({ of, data }: { of: Give[]; data: OrderMap }) {
  const { format } = useHadi();
  const line = (row: number) => data.lines.find((l) => l.row === row)!;
  return (
    <>
      <h3>{MAP.gives(of.length)}</h3>
      <ul className="hd-lines nx-lines">
        {of.map((g, i) => (
          <li key={i}>
            <span className="hd-row"><b>{line(g.row).code}</b><span className="hd-end">{quantity(g.qty)} {line(g.row).uom}</span></span>
            <span className="hd-note">{[g.po || g.transfer, g.due && `${g.days ? "was due" : "due"} ${format.date(g.due)}`, g.days ? MAP.late(format.count(g.days, DAYS)) : g.usable && `usable ${format.date(g.usable)}`].filter(Boolean).join(", ")}</span>
            <span className="hd-note">{asksIn(g.row)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
