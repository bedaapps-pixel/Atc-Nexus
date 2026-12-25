/** MO Readiness as strips over dates (T140): when each order starts, when what it waits for comes, and what has no day yet. The rows and their order are those of the list. */
import { Button, useHadi, useMedia, type Format } from "hadi-ui";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { to } from "../addresses";
import { AT_ONCE, arrivals, type Mark } from "../api/arrivals";
import { ApiError } from "../api/call";
import type { OrderRow } from "../api/orders";
import { DateRows } from "../DateRows";
import { axisOf, CUTS, daysOf, shareOf, stripOf, undated, type Dot, type Strip } from "../dates";
import { useSettled, Written } from "../hooks";
import { quantity } from "../quantity";
import { DAYS, NO_SEC } from "../words";
import { STATE, WHY } from "../words/orders";
import { TIMELINE, TIMELINE_LEGEND, UNDATED, type Step } from "../words/dates";

/** The marks of the orders in sight, asked for as they come in sight, and kept for as long as the plan is this one. */
function useArrivals(revision: number, seen: OrderRow[], onStop: (e: ApiError) => void) {
  const key = `${revision} ${use(Written)}`;
  const [got, setGot] = useState({ key, by: new Map<number, Mark[]>() });
  const [failed, setFailed] = useState<{ of: string; message: string } | null>(null);
  const [turn, setTurn] = useState(0);
  const by = got.key === key ? got.by : NONE;
  const asked = useSettled(seen.filter((r) => !by.has(r.n)).slice(0, AT_ONCE).map((r) => r.n).join(","));
  const of = `${turn} ${key} ${asked}`;
  useEffect(() => {
    if (!asked) return;
    const orders = asked.split(",").map(Number);
    arrivals(revision, orders).then(
      ({ rows }) => {
        const there = new Map(rows.map((r) => [r.n, r.marks]));
        setGot((was) => ({ key, by: new Map([...(was.key === key ? was.by : []), ...orders.map((n) => [n, there.get(n) ?? []] as const)]) }));
      },
      (e: unknown) => {
        const error = e instanceof ApiError ? e : new ApiError("fault", TIMELINE.unread);
        setFailed({ of, message: error.message });
        onStop(error);
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `of` holds all that the question depends on
  }, [of]);
  return { by, failed: failed?.of === of ? failed.message : "", again: () => setTurn((t) => t + 1) };
}
const NONE = new Map<number, Mark[]>();

export interface TimelineProps {
  revision: number;
  cutoff: string;
  /** The first day of each month that is shown. */
  months: string[];
  step: Step;
  rows: OrderRow[];
  openKey?: string;
  /** `part`: a kind of what holds it, to begin at in its panel. */
  onOpen: (ref: string, part?: string) => void;
  onStop: (e: ApiError) => void;
}
/** What one cut needs to be read, in px: on a phone six months stand beside the names. */
const LEAST: Record<Step, number> = { month: 84, half: 48, week: 40, day: 26 };

export function OrdersTimeline({ revision, cutoff, months, step, rows, openKey, onOpen, onStop }: TimelineProps) {
  const { format } = useHadi();
  const phone = useMedia("(max-width: 640px)");
  const [[from, until], setSeen] = useState([0, 0]);
  const onSeen = useCallback((a: number, b: number) => setSeen([a, b]), []);
  const { by, failed, again } = useArrivals(revision, rows.slice(from, until), onStop);
  const days = useMemo(() => daysOf(months), [months]);
  const axis = useMemo(() => axisOf(months, step, format), [months, step, format]);
  const least = phone && step === "month" ? 40 : LEAST[step];
  const earlier = useMemo(() => rows.some((r) => r.start && r.start < days.first), [rows, days]);
  const later = useMemo(() => rows.some((r) => r.ready && r.ready >= days.until), [rows, days]) || [...by.values()].some((marks) => marks.some((m) => m.day && m.day >= days.until));
  // Two marks that lie on each other become one: by the narrowest the dates can be, so that it is never too few.
  const room = least * CUTS[step] * months.length;
  const wide = Math.max(room, phone ? 0 : 640);
  const strip = useCallback((r: OrderRow) => stripOf(r, by.get(r.n), days, cutoff, wide), [by, days, cutoff, wide]);
  const draw = useCallback((r: OrderRow) => {
    const s = strip(r);
    return {
      name: <Name r={r} />,
      says: inWords(r, format),
      dates: <Drawn r={r} s={s} format={format} />,
      before: s.before && <span className="nx-dates-far"><i className="nx-start" />{format.dateShort(s.before)}</span>,
      after: s.after && <button type="button" data-stop data-mark="after" tabIndex={-1} aria-label={`${TIMELINE.after}: ${format.date(s.after)}`}>{format.dateShort(s.after)}</button>,
      none: undated(r.held).map(({ kind, many }) => (
        <button key={kind} type="button" data-stop data-mark={`none ${kind}`} data-look={UNDATED[kind].look} tabIndex={-1} className="nx-undated" aria-label={`${many} ${UNDATED[kind].says}`}>
          <b>{many}</b><span>{UNDATED[kind].short}</span>
        </button>
      )),
    };
  }, [strip, format]);
  const tell = (r: OrderRow, mark: string) => <Told r={r} s={strip(r)} marks={by.get(r.n)} mark={mark} days={days} format={format} />;
  return (
    <>
      {failed && <p className="nx-dates-fault" role="alert">{TIMELINE.unread} {failed} <Button onClick={again}>{TIMELINE.again}</Button></p>}
      <DateRows
        label="Orders over dates" rows={rows} rowKey={(r) => r.ref} axis={axis} least={least} high={phone ? 52 : 46}
        sides={{ names: phone ? 116 : 236, before: earlier ? (phone ? 58 : 76) : 0, after: later ? (phone ? 58 : 76) : 0, none: phone ? 44 : 172 }}
        heads={{ names: "SEC item, order", before: TIMELINE.before, after: TIMELINE.after, none: TIMELINE.none }}
        now={cutoff >= days.first && cutoff < days.until ? shareOf(cutoff, days) : undefined}
        draw={draw} tell={tell} openKey={openKey} leads={(r) => to.order(r.ref)} onSeen={onSeen}
        onOpen={(r, mark) => onOpen(r.ref, partOf(mark, strip(r)))}
      />
    </>
  );
}
/** The part of the panel that speaks of a mark: what has to be done about it. */
function partOf(mark: string, s: Strip): string | undefined {
  const [what, which] = mark.split(" ");
  if (what === "none") return which;
  const kind = what === "dot" ? s.dots[Number(which)]?.marks.find((m) => m.kind !== "comes")?.kind : undefined;
  return kind === "comes" ? undefined : kind;
}

const Name = ({ r }: { r: OrderRow }) => (
  <>
    <strong className="nx-one">{r.sec || r.ref}</strong>
    <small className="nx-one">{r.sec ? r.ref : NO_SEC}<span className="nx-dates-state"> · {STATE[r.status].label}</span></small>
  </>
);

function Drawn({ r, s, format }: { r: OrderRow; s: Strip; format: Format }) {
  const { bar } = s;
  const style = (of: { at: number; size: number }) => ({ insetInlineStart: `${of.at * 100}%`, inlineSize: `${of.size * 100}%` });
  const late = r.status === "late" && r.lateDays ? `+${format.count(r.lateDays, DAYS)}` : "";
  return (
    <>
      {s.runs && <i className="nx-runs" style={style(s.runs)} />}
      {bar && <span className="nx-strip" data-tone={bar.tone} data-open={bar.open || undefined} data-near={(bar.at + bar.size > 0.86) || undefined} style={style(bar)}>{late && <b>{late}</b>}</span>}
      {!r.start && <span className="nx-dates-note">{TIMELINE.noStart}</span>}
      {s.start !== null && <i className="nx-start" style={{ insetInlineStart: `${s.start * 100}%` }} />}
      {s.dots.map((d, i) => (
        <button key={i} type="button" data-stop data-mark={`dot ${i}`} data-late={d.late || undefined} tabIndex={-1} className="nx-comes" style={{ insetInlineStart: `${d.at * 100}%` }} aria-label={d.marks.map((m) => lineOf(m, format)).join("; ")}>
          {d.marks.length > 1 && <span>{d.marks.length}</span>}
        </button>
      ))}
    </>
  );
}

/** “12 Jan: CW-0250, 250 KG”. */
const lineOf = (m: Mark, format: Format) => `${m.day ? `${format.dateShort(m.day)}: ` : ""}${m.code || m.name}${m.qty === null ? "" : `, ${quantity(m.qty)} ${m.uom}`}`;
/** The row for whoever hears it. */
function inWords(r: OrderRow, format: Format): string {
  const none = undated(r.held).map(({ kind, many }) => `${many} ${UNDATED[kind].says}`);
  return [
    r.sec ? `${r.sec}, ${r.ref}` : r.ref, STATE[r.status].label, r.start ? `${TIMELINE.start} ${format.date(r.start)}` : TIMELINE.noStart,
    r.ready && r.status !== "ready" && `can start ${format.date(r.ready)}`, !!r.lateDays && `${format.count(r.lateDays, DAYS)} late`, ...none,
  ].filter(Boolean).join(". ");
}
/** So many lines are read at a glance. The panel has them all. */
const MOST = 7;
function Told({ r, s, marks, mark, days, format }: { r: OrderRow; s: Strip; marks?: Mark[]; mark: string; days: { until: string }; format: Format }) {
  const [what, which] = mark.split(" ");
  const dot: Dot | undefined = what === "dot" ? s.dots[Number(which)] : undefined;
  const all = marks ?? [];
  const these = dot ? dot.marks : what === "none" ? all.filter((m) => m.kind === which) : what === "after" ? all.filter((m) => m.day && m.day >= days.until) : all;
  const free = r.ready && r.start && r.status === "covered" ? r.start > r.ready : false;
  const line = !what ? [
    r.start ? `${TIMELINE.start} ${format.date(r.start)}` : TIMELINE.noStart,
    r.status === "ready" ? "can start now" : r.ready ? `can start ${format.date(r.ready)}${r.lateDays ? `, ${format.count(r.lateDays, DAYS)} late` : free ? ", in time" : ""}` : r.why && WHY[r.why].says.toLowerCase(),
  ].filter(Boolean).join(", ") : what === "none" ? `${these.length} ${UNDATED[which as keyof typeof UNDATED].says}` : dot ? (dot.late ? `After the Start of ${format.date(r.start)}` : "In time") : TIMELINE.after;
  return (
    <>
      <b>{what ? line : `${r.sec || r.ref}: ${STATE[r.status].label}`}</b>
      {!what && <span>{line}</span>}
      {these.slice(0, MOST).map((m, i) => (
        <span key={i} className="nx-tip-line">
          <span>{m.day ? format.dateShort(m.day) : "—"}</span>
          <span>{[m.code || (m.kind === "comes" ? "" : UNDATED[m.kind as keyof typeof UNDATED]?.says), m.name].filter(Boolean).join(" ")}{m.supplier && <small>{m.supplier}{!m.day && m.due && `, was due ${format.date(m.due)}`}</small>}</span>
          <span>{m.qty === null ? "" : `${quantity(m.qty)} ${m.uom}`}</span>
        </span>
      ))}
      {these.length > MOST && <span>and {these.length - MOST} more</span>}
    </>
  );
}
export const TimelineLegend = () => (
  <ul className="hd-legend nx-dates-legend">
    {TIMELINE_LEGEND.map((l) => <li key={l.label}><i className="nx-key" data-mark-of={l.mark} data-look={l.look} aria-hidden />{l.label}</li>)}
  </ul>
);
