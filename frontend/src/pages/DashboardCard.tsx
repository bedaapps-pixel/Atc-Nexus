/** One card of a dashboard: its heading with all that can be done to it, what stands in it, and the way to what it counts. */
import { ArrowDown, ArrowUp, Check, ChartArea, ChartBarBig, ChartColumn, ChartColumnStacked, ChartLine, ChartPie, Ellipsis, GripVertical, Table2, X } from "lucide-react";
import { Button, Empty, Failed, IconButton, Loading, Menu, useHadi, useToast } from "hadi-ui";
import { useState, type ComponentProps, type PointerEvent, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { isOpen } from "../addresses";
import type { Board } from "../api/board";
import { kindsOf, said, type Chart, type InTime as Over, type Known, type Piece } from "../cards";
import type { Card as Of, Kind } from "../dashboard";
import { useLoad } from "../hooks";
import { useNearer } from "../nearer";
import { To, Way } from "../parts";
import { Plot, type Time } from "../Plot";
import { quantity } from "../quantity";
import type { Months } from "../range";
import { Lying, Ring } from "../Shapes";
import { wholeOf, written, type Sight } from "../sight";
import { Trend } from "../Trend";
import { CARD, KIND, MINE, SLICE, SLICER } from "../words/dashboard";
import { DashboardList } from "./DashboardList";
import { FlowChart, listOf, named } from "./OverviewFlow";

const ICON: Partial<Record<Kind, ReactNode>> = { bars: <ChartColumn />, stacked: <ChartColumnStacked />, lying: <ChartBarBig />, line: <ChartLine />, area: <ChartArea />, ring: <ChartPie />, table: <Table2 /> };

/** What can be done to a card. Left out: it is looked at. */
export interface Doing {
  turn: (kind: Kind) => void;
  step: (by: 1 | -1) => void;
  /** Left out where it has nothing beside it. */
  wider?: (by: 1 | -1) => void;
  higher?: (by: 1 | -1) => void;
  off: () => void;
}
export interface CardProps {
  of: Of;
  piece: Piece;
  plan: number;
  known: Known;
  /** Its figures are being read anew. */
  old: boolean;
  /** They could not be read, and those that stood there were of other choices. */
  unread: boolean;
  doing?: Doing;
  /** The dashboard is being arranged. */
  arrange: boolean;
  small: boolean;
  /** It came just now. */
  fresh: boolean;
  pulled: boolean;
  /** Where the card in the hand would stand. */
  line?: "before" | "after";
  onGrab: (e: PointerEvent) => void;
}

export function DashboardCard({ of, piece, plan, known, old, unread, doing, arrange, small, fresh, pulled, line, onGrab }: CardProps) {
  const { title, about, figure, list, chart, flow, notBy, all, part } = piece;
  const { months, board: { data: board } } = known;
  const sliced = Object.keys(known.picked).length > 0;
  const kinds = chart && kindsOf(chart);
  const kind = kinds && !kinds.includes(of.kind) ? kinds[0]! : of.kind;
  const items: ComponentProps<typeof Menu>["items"] = !doing ? [] : [
    ...(kinds ?? []).map((k) => ({ label: KIND[k], icon: k === kind ? <Check /> : ICON[k], onSelect: () => doing.turn(k) })),
    ...(kinds ? (["line"] as const) : []),
    { label: MINE.up, onSelect: () => doing.step(-1) },
    { label: MINE.down, onSelect: () => doing.step(1) },
    ...(doing.wider ? [{ label: MINE.wider, onSelect: () => doing.wider!(1) }, { label: MINE.narrower, onSelect: () => doing.wider!(-1) }] : []),
    ...(doing.higher ? [{ label: MINE.higher, onSelect: () => doing.higher!(1) }, { label: MINE.lower, onSelect: () => doing.higher!(-1) }] : []),
    "line" as const,
    { label: MINE.off, danger: true, onSelect: doing.off },
  ];
  const missed = notBy.map((x) => SLICER[x].label);
  const body = () => {
    if (piece.refused) return <Empty title={piece.refused} />;
    if (piece.failed) return <Failed title={MINE.figures} onRetry={piece.failed.again}>{piece.failed.words}</Failed>;
    if (piece.empty) return <Empty title={sliced ? CARD.emptySliced : CARD.empty} />;
    if (figure) return <FigureOf of={figure} about={about} />;
    if (list) return <DashboardList id={of.id} title={title} of={list} plan={plan} reach={known} sliced={sliced} still={arrange} />;
    if (flow && board) return <Flowing of={flow} board={board} months={months} sliced={sliced} />;
    if (chart?.time && kind !== "table" && kind !== "lying") return <InTime of={chart} time={chart.time} kind={kind} title={title} known={known} />;
    if (chart) return <Charted of={chart} kind={kind} title={title} />;
    return unread ? <Empty title={MINE.figures} /> : <Loading rows={of.kind === "figure" ? 1 : 5} />;
  };
  const legend = chart && (chart.series.length > 1 || chart.parts) && kind !== "table";
  return (
    <section className="nx-over-box nx-card" data-card={of.id} data-kind={kind} data-part={part} data-fresh={fresh || undefined} data-pulled={pulled || undefined} data-line={line} data-old={old || undefined} tabIndex={-1} aria-label={title} aria-busy={old}>
      <header onPointerDown={arrange && !small ? onGrab : undefined}>
        {arrange && !small && <GripVertical className="nx-card-grip" aria-hidden />}
        <div>
          <h2 title={title}>{figure && part && <i aria-hidden />}<span dir="auto">{title}</span></h2>
          {about && !figure && <span className="hd-note" title={about}>{about}</span>}
          {missed.length > 0 && <span className="nx-card-missed" title={SLICE.missedMeans}>{SLICE.missed(missed)}</span>}
        </div>
        {doing && (
          <span className="hd-end" onPointerDown={(e) => e.stopPropagation()}>
            {arrange && small && <><IconButton label={`${title}: ${MINE.up.toLowerCase()}`} icon={<ArrowUp />} onClick={() => doing.step(-1)} /><IconButton label={`${title}: ${MINE.down.toLowerCase()}`} icon={<ArrowDown />} onClick={() => doing.step(1)} /></>}
            <Menu trigger={<IconButton label={MINE.more(title)} icon={<Ellipsis />} />} items={items} />
            {arrange && <IconButton label={MINE.offOf(title)} icon={<X />} onClick={doing.off} />}
          </span>
        )}
      </header>
      <div className="nx-card-body" inert={arrange || undefined}>{body()}</div>
      {(legend || all) && (
        <footer inert={arrange || undefined}>
          {legend && <ul className="nx-card-legend">{chart.series.map((s) => <li key={s.name}><i data-look={s.look} aria-hidden />{s.name}</li>)}</ul>}
          {all && <To href={all.href}>{all.says}</To>}
        </footer>
      )}
    </section>
  );
}
const DAYS_ONLY = ["day"] as const;
/**
 * A chart over dates: the wheel goes into a month and out again, as in every other one (A146). What it is drawn of there
 * the server has worked out in the finer cut; until that has come, the step before stays. Of another plan, other months
 * or other choices it stays only while the right ones are on their way: when they do not come, the card shows its whole.
 */
function InTime({ of, time, kind, title, known }: { of: Chart; time: Over; kind: Kind; title: string; known: Known }) {
  const near = useNearer(wholeOf(time.days.filter(Boolean), time.by), { cuts: time.of === "below" ? DAYS_ONLY : undefined });
  const inside = near.path.length > 1;
  const { of: asked, waits, read } = known.near[time.of];
  const load = useLoad(inside && !waits ? `${asked} ${written(near.now)}` : null, async (signal) => ({ asked, sight: near.now, chart: await read(near.now, signal) }), known.onStop);
  const [seen, setSeen] = useState<{ asked: string; sight: Sight; chart: Chart } | null>(null);
  const kept = seen && (seen.asked === asked || waits || load.busy) ? seen : null;
  const now = inside ? (!load.old && load.data) || kept : null;
  if (now !== seen) setSeen(now);
  const { sight, chart } = now ?? { sight: near.whole, chart: of };
  const { days } = chart.time!;
  return (
    <Charted
      of={chart}
      kind={kind}
      title={title}
      time={{ near, drawn: written(sight), busy: load.busy || (inside && waits), at: days.find(Boolean)!, dayOf: (i) => days[i] ?? "" }}
      note={inside && load.error && !load.busy && !waits && <span role="alert">{MINE.figures}. <Button variant="quiet" onClick={load.again}>{MINE.again}</Button></span>}
    />
  );
}
function Charted({ of, kind, title, time, note }: { of: Chart; kind: Kind; title: string; time?: Time; note?: ReactNode }) {
  const go = useNavigate();
  if (kind === "table") return <TableOf of={of} title={title} />;
  if (kind === "ring") return <Ring of={of} title={title} />;
  if (kind === "lying") return <Lying of={of} title={title} />;
  const as = kind === "line" || kind === "area" ? kind : "bar";
  const ways = of.hrefs?.map((href) => href && isOpen(href) && href);
  return (
    <Plot
      bare
      grow
      height={60}
      title={title}
      unit={of.unit}
      names={of.names}
      labels={of.labels}
      series={of.series.map((s) => ({ ...s, as, stack: kind === "stacked" && of.series.length > 1 ? "all" : undefined }))}
      time={time}
      note={note}
      onOpen={ways?.some(Boolean) ? (i) => ways[i] && void go(ways[i]) : undefined}
    />
  );
}

function TableOf({ of, title }: { of: Chart; title: string }) {
  const head = (name: string) => (of.unit ? `${name}, ${of.unit}` : name);
  return (
    <div className="hd-scroll nx-card-table" tabIndex={0} role="group" aria-label={title}>
      <table className="hd-table hd-table-auto">
        <thead><tr><th scope="col"><span className="hd-sr">{title}</span></th>{of.series.map((s) => <th key={s.name} scope="col" data-kind="number">{head(s.name)}</th>)}</tr></thead>
        <tbody>
          {of.labels.map((l, i) => {
            const href = of.hrefs?.[i];
            return <tr key={i}><th scope="row">{href ? <To href={href} or={l}>{l}</To> : l}</th>{of.series.map((s) => <td key={s.name} data-kind="number">{quantity(s.values[i])}</td>)}</tr>;
          })}
        </tbody>
      </table>
    </div>
  );
}

function FigureOf({ of, about }: { of: NonNullable<Piece["figure"]>; about: string }) {
  const { format } = useHadi();
  const beside = [
    ...(of.unit ? [of.unit] : []),
    ...(of.of === undefined ? [] : [CARD.of(format.number(of.of), of.noun)]),
    ...of.beside.map((b) => `${b.head}: ${said(b.value, b.kind, format)}`),
    ...(of.without ? [CARD.without(format.number(of.without))] : []),
  ].join(", ");
  return (
    <div className="nx-figure">
      <p title={about}><Way className="nx-figure-n" href={of.href}><strong>{said(of.value, of.kind, format)}</strong></Way> <span className="hd-note">{beside}</span></p>
      {of.trend && of.trend.length > 1 && <Trend of={of.trend.map((p) => ({ day: p.cutoff, n: p.value }))} />}
    </div>
  );
}
/** The flow of the first view. A press opens the list of MO Readiness that holds the very orders of a name, where it has one. */
function Flowing({ of: { flow, found }, board, months, sliced }: { of: NonNullable<Piece["flow"]>; board: Board; months: Months; sliced: boolean }) {
  const { format } = useHadi();
  const go = useNavigate();
  const toast = useToast();
  const single = found.filter((a) => a.frees).length;
  const open = (id: string) => {
    const node = flow.columns.flat().find((n) => n.id === id);
    const href = node && !sliced && listOf(node, board.cutoff, months, "");
    if (href && isOpen(href)) void go(href);
    else toast(CARD.noWay);
  };
  return <FlowChart flow={flow} freed={[]} open={null} onOpen={open} words={(n) => named(n, single, board.cutoff, format.month)} title={CARD.flow} least={640} />;
}
