/** MO Readiness as strips over dates (T140): when each order starts, when what it waits for comes, and what has no day yet. The rows and their order are those of the list. */
import { Button, useHadi, useMedia, type Format } from "hadi-ui";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { to } from "../addresses";
import { AT_ONCE, arrivals, type Mark } from "../api/arrivals";
import { ApiError } from "../api/call";
import type { By } from "../api/materials";
import type { OrderRow } from "../api/orders";
import { DateRows, share } from "../DateRows";
import { axisOf, daysOf, shareOf, stripOf, undated, type Beside, type Strip } from "../dates";
import { useSettled, Written } from "../hooks";
import { useNearer } from "../nearer";
import { quantity } from "../quantity";
import { monthsOf } from "../sight";
import { DAYS, NO_SEC } from "../words";
import { TIMELINE, TIMELINE_LEGEND, UNDATED } from "../words/dates";
import { STATE, WHY } from "../words/orders";

const NONE = new Map<number, Mark[]>();
/** The marks of the orders: first of those in sight, then of the others, for paper has them all. Kept for as long as the plan is this one. */
function useArrivals(revision: number, rows: OrderRow[], [from, until]: readonly number[], onStop: (e: ApiError) => void) {
  const key = `${revision} ${use(Written)}`;
  const [got, setGot] = useState({ key, by: NONE });
  const [failed, setFailed] = useState({ of: "", message: "" });
  const [turn, setTurn] = useState(0);
  const by = got.key === key ? got.by : NONE;
  const missing = (some: OrderRow[]) => some.filter((r) => !by.has(r.n)).slice(0, AT_ONCE).map((r) => r.n).join(",");
  const asked = useSettled(missing(rows.slice(from, until)) || missing(rows));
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
  return { by, all: !asked, failed: failed.of === of ? failed.message : "", again: () => setTurn((t) => t + 1) };
}

export interface TimelineProps {
  revision: number;
  cutoff: string;
  /** The first day of each month that is shown. */
  months: string[];
  /** Which part of them is in sight, as the address has it. */
  near: { said: string; say: (sight: string | null) => void };
  rows: OrderRow[];
  openKey?: string | null;
  /** `part`: a kind of what holds it, to begin at in its panel. */
  onOpen: (ref: string, part?: string) => void;
  onStop: (e: ApiError) => void;
}
/** What one cut needs to be read, in px: on a phone six months stand beside the names. */
const LEAST: Record<By, number> = { month: 84, half: 64, week: 64, day: 24 };

export function OrdersTimeline({ revision, cutoff, months, near: kept, rows, openKey, onOpen, onStop }: TimelineProps) {
  const { format } = useHadi();
  const phone = useMedia("(max-width: 640px)");
  const near = useNearer({ first: months[0]!, months: months.length, by: "month" }, { kept });
  const { by: cut } = near.now;
  const sight = monthsOf(near.now).join(" ");
  const days = useMemo(() => daysOf(sight.split(" ")), [sight]);
  const axis = useMemo(() => axisOf(sight.split(" "), cut, format), [sight, cut, format]);
  const [seen, setSeen] = useState([0, 0]);
  const onSeen = useCallback((a: number, b: number) => setSeen([a, b]), []);
  const { by, all, failed, again } = useArrivals(revision, rows, seen, onStop);

  const least = phone ? (cut === "month" ? 38 : LEAST[cut] / 1.4) : LEAST[cut];
  // Two marks that lie on each other become one: by the narrowest the dates can be, so that it is never too few.
  const room = Math.max(least * axis.cuts.length, phone ? 0 : 560);
  const strip = useCallback((r: OrderRow) => stripOf(r, by.get(r.n), days, cutoff, room), [by, days, cutoff, room]);
  // A part of the time has something before it and after it. The whole only where an order says so.
  const part = near.path.length > 1;
  const earlier = part || rows.some((r) => r.start && r.start < days.first);
  const later = part || rows.some((r) => r.ready && r.ready >= days.until) || [...by.values()].some((marks) => marks.some((m) => m.day && m.day >= days.until));
  const draw = useCallback((r: OrderRow) => {
    const s = strip(r);
    return {
      name: <Name r={r} />,
      says: inWords(r, format),
      dates: <Drawn r={r} s={s} format={format} />,
      before: s.before && <Far of={s.before} where="before" format={format} />,
      after: s.after && <Far of={s.after} where="after" format={format} />,
      none: undated(r.held).map(({ kind, many }) => (
        <button key={kind} type="button" data-stop data-mark={`none ${kind}`} data-look={UNDATED[kind].look} tabIndex={-1} className="nx-undated">
          <b>{many}</b><span>{UNDATED[kind].short}</span><i className="hd-sr">: {UNDATED[kind].says}</i>
        </button>
      )),
    };
  }, [strip, format]);
  const side = phone ? 68 : 82;
  return (
    <>
      {failed && <p className="nx-dates-fault" role="alert">{TIMELINE.unread} {failed} <Button onClick={again}>{TIMELINE.again}</Button></p>}
      {!all && <p className="nx-dates-unread">{TIMELINE.notAll}</p>}
      <DateRows
        label="Orders over dates" rows={rows} rowKey={(r) => r.ref} axis={axis} near={near} least={least} high={phone ? 52 : 46}
        sides={{ names: phone ? 112 : 236, before: earlier ? side : 0, after: later ? side : 0, none: phone ? 48 : 172 }}
        heads={{ names: phone ? "Order" : "SEC item, order", before: TIMELINE.before, after: TIMELINE.after, none: phone ? TIMELINE.noneShort : TIMELINE.none }}
        now={cutoff >= days.first && cutoff < days.until ? shareOf(cutoff, days) : undefined}
        draw={draw} tell={(r, mark) => <Told r={r} s={strip(r)} marks={by.get(r.n) ?? []} mark={mark} format={format} />}
        openKey={openKey} leads={(r) => to.order(r.ref)} onSeen={onSeen}
        onOpen={(r, mark) => onOpen(r.ref, partOf(mark, strip(r)))}
      />
    </>
  );
}
/** What a mark stands for. */
const marksOf = (mark: string, s: Strip): Mark[] => {
  const [what, which] = mark.split(" ");
  return (what === "dot" ? s.dots[Number(which)]?.marks : what === "before" || what === "after" ? s[what]?.marks : undefined) ?? [];
};
/** The part of the panel that speaks of a mark: what has to be done about it. */
function partOf(mark: string, s: Strip): string | undefined {
  if (mark.startsWith("none ")) return mark.slice(5);
  return marksOf(mark, s).find((m) => m.kind !== "comes")?.kind;
}

const Name = ({ r }: { r: OrderRow }) => (
  <>
    <strong className="nx-one">{r.sec || r.ref}</strong><span className="hd-sr">, </span>
    <small className="nx-one">{r.sec ? r.ref : NO_SEC}<span className="nx-dates-state" aria-hidden> · {STATE[r.status].label}</span></small>
  </>
);
/** What lies before the days in sight, or after them: the Start before all else. */
const Far = ({ of: { start, ready, marks }, where, format }: { of: Beside; where: "before" | "after"; format: Format }) => (
  <button type="button" data-stop data-mark={where} tabIndex={-1} className="nx-far" aria-label={[start && `${TIMELINE.start} ${format.date(start)}`, ready && TIMELINE.can(format.date(ready)), ...marks.map((m) => lineOf(m, format))].filter(Boolean).join("; ")}>
    {start ? <><i className="nx-begin" />{format.dateShort(start)}</> : ready ? <><i className="nx-far-end" />{format.dateShort(ready)}</> : <><i className="nx-far-dot" />{marks.length > 1 ? marks.length : format.dateShort(marks[0]!.day)}</>}
  </button>
);
function Drawn({ r, s: { runs, bar, start, dots }, format }: { r: OrderRow; s: Strip; format: Format }) {
  const over = (of: { at: number; size: number }) => ({ insetInlineStart: share(of.at), inlineSize: share(of.size) });
  return (
    <>
      {runs && <i className="nx-runs" style={over(runs)} />}
      {bar && (
        <span className="nx-strip" data-tone={bar.tone} data-open={bar.open || undefined} data-near={bar.at + bar.size > 0.86 || undefined} style={over(bar)}>
          {r.status === "late" && !!r.lateDays && <b>+{format.count(r.lateDays, DAYS)}</b>}
        </span>
      )}
      {!r.start && <span className="nx-dates-note">{TIMELINE.noStart}</span>}
      {start !== null && <i className="nx-begin" style={{ insetInlineStart: share(start) }} />}
      {dots.map((d, i) => (
        <button key={i} type="button" data-stop data-mark={`dot ${i}`} data-late={d.late || undefined} tabIndex={-1} className="nx-comes" style={{ insetInlineStart: share(d.at) }} aria-label={d.marks.map((m) => lineOf(m, format)).join("; ")}>
          {d.marks.length > 1 && <span aria-hidden>{d.marks.length}</span>}
        </button>
      ))}
    </>
  );
}

/** “12 Jan: CW-0250, 250 KG”. */
const lineOf = (m: Mark, format: Format) => `${m.day ? `${format.dateShort(m.day)}: ` : ""}${m.code || m.name}${m.qty === null ? "" : `, ${quantity(m.qty)} ${m.uom}`}`;
/** The rest of a row, for whoever hears it. */
const inWords = (r: OrderRow, format: Format) =>
  [
    STATE[r.status].label, r.start ? `${TIMELINE.start} ${format.date(r.start)}` : TIMELINE.noStart,
    r.ready && r.status !== "ready" && TIMELINE.can(format.date(r.ready)), !!r.lateDays && `${format.count(r.lateDays, DAYS)} late`,
    ...undated(r.held).map(({ kind, many }) => `${many} ${UNDATED[kind].says}`),
  ].filter(Boolean).join(". ");
/** What can be said of the day an order can start, after its Start. */
function when(r: OrderRow, format: Format): string {
  if (r.status === "ready") return TIMELINE.now;
  if (r.ready) return `${TIMELINE.can(format.date(r.ready))}${r.lateDays ? `, ${format.count(r.lateDays, DAYS)} late` : ""}`;
  return r.why ? WHY[r.why].says : "";
}
/** So many lines are read at a glance. The panel has them all. */
const MOST = 7;
function Told({ r, s, marks, mark, format }: { r: OrderRow; s: Strip; marks: Mark[]; mark: string; format: Format }) {
  const undone = mark.startsWith("none ") ? (mark.slice(5) as keyof typeof UNDATED) : null;
  const these = !mark ? marks : undone ? marks.filter((m) => m.kind === undone) : marksOf(mark, s);
  const start = r.start ? `${TIMELINE.start} ${format.date(r.start)}` : TIMELINE.noStart;
  const [title, line] = undone
    ? [`${undated(r.held).find((u) => u.kind === undone)?.many} ${UNDATED[undone].says}`, ""]
    : mark.startsWith("dot") && r.start
      ? [these[0]!.day! > r.start ? TIMELINE.late : TIMELINE.inTime, start]
      : [`${r.sec || r.ref}: ${STATE[r.status].label}`, [start, when(r, format)].filter(Boolean).join(". ")];
  return (
    <>
      <b>{title}</b>
      {line && <span>{line}</span>}
      {these.slice(0, MOST).map((m, i) => (
        <span key={i} className="nx-tip-line">
          <span>{m.day ? format.dateShort(m.day) : "—"}</span>
          <span>{[m.code || (m.kind === "comes" || m.kind === "advance" ? "" : UNDATED[m.kind].says), m.name].filter(Boolean).join(" ")}{m.supplier && <small>{m.supplier}{!m.day && m.due && `, was due ${format.date(m.due)}`}</small>}</span>
          <span>{m.qty === null ? "" : `${quantity(m.qty)} ${m.uom}`}</span>
        </span>
      ))}
      {these.length > MOST && <span>and {these.length - MOST} more</span>}
    </>
  );
}

export const TimelineLegend = () => (
  <ul className="hd-legend nx-dates-legend">
    {TIMELINE_LEGEND.map((l) => <li key={l.label}><i className="nx-sign" data-mark-of={l.mark} data-look={l.look} aria-hidden />{l.label}</li>)}
  </ul>
);
