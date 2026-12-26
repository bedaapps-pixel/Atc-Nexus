import { ofLane, ofWeek } from "../tells/overview";
import { telling } from "../tells/told";
import { addDays, Button, Failed, Loading, useHadi, type Format } from "hadi-ui";
import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { to } from "../addresses";
import { week as readWeek, weeks as readWeeks, type Board, type Week, type Weeks } from "../api/board";
import type { ApiError } from "../api/call";
import { answersOf, chosen, lacks, lanesOf, nameOf, partsOf, PARTS, setOf, shownOf, thingOf, type Lanes } from "../board";
import { dims, useLoad, useRoom, useSettled, useWindow } from "../hooks";
import { useHint, useNearer, useTurns, Where, type Nearer } from "../nearer";
import { ticksOf } from "../Plot";
import { To } from "../parts";
import { inList } from "../quantity";
import { monthOf, type Months } from "../range";
import { wholeOf } from "../sight";
import { GROUP, ORDERS } from "../words";
import { BY_DAY, ONE_WEEK, PART, WEEKS, WHOLE_PLANT } from "../words/overview";
import { cut, who, type ViewProps } from "./OverviewFlow";
import { OrderLine, OrderList, useNamed, type Behind } from "./OverviewOrders";
import { named } from "./periods";

const nameWeek = ({ first, last }: Week, format: Format): string => (first ? named({ first, last }, "week", format) : WEEKS.first(format.date(addDays(last, 1))));
const DAYS_ONLY = ["day"] as const;
const wordsOf = (days: boolean) => (days ? BY_DAY : WEEKS);
/** The first one, of what is from before the others, has no day of its own. */
const keyOf = (w: Week) => w.first ?? "before";

/** Second view (T129): what is due, what starts, what arrives and what runs out, over one line of weeks, and one week in full. */
export function ByWeek({ board: all, group, months, view, pressed, onStop }: ViewProps) {
  const { format, t } = useHadi();
  const id = useId();
  const { revision, cutoff } = all;
  const [table, setTable] = useState(false);

  // By week over all months, and from there into one of them by day.
  const pointed = useRef<string | null>(null);
  const near = useNearer(wholeOf(all.weeks.flatMap((w) => w.first ?? []), "week"), {
    cuts: DAYS_ONLY,
    // The week that was gone into is looked at by its first day, and the way out leads to the week of the day.
    kept: { said: view.get("near"), say: (sight) => view.set({ near: sight, week: sight && inside ? null : (sight && pointed.current) || keyOf(weeks[at]!), open: null }) },
  });
  const hint = useHint(near);
  const inside = near.path.length > 1;
  const month = inside ? near.now.first.slice(0, 7) : undefined;
  const of = `${revision} ${months}`;
  const { data, error, busy, old, again } = useLoad(`${of} ${month}`, () => readWeeks(revision, months, month).then((come) => ({ of, month, come })), onStop);
  // Until those of a step are there, those of the one before stay. The board is read apart, and can be of another period already.
  const fits = data?.of === of && (data.come.orders ? data.come.orders.week.length === all.orders.week.length : data.come.weeks.length === all.weeks.length);
  const read = fits ? data.come : null;
  const rows = useMemo(() => chosen(all, group), [all, group]);
  const whole = useMemo(() => lanesOf(all, rows), [all, rows]);
  const { board, lanes, come, before, left, from } = useMemo(() => shownOf(all, rows, whole, read), [all, rows, whole, read]);
  const { weeks } = board;
  const days = !!read?.orders;
  const wanted = view.get("week");
  const said = weeks.findIndex((w) => (w.first ? w.first <= wanted && wanted <= w.last : keyOf(w) === wanted));
  const at = said < 0 ? Math.max(0, weeks.findIndex((w) => w.first !== null && cutoff <= w.last)) : said;
  const last = weeks.length - 1;
  const [due, able] = [lanes.due[last]!, lanes.able[last]!];
  const starts = lanes.starts[at]!;
  const behind: Behind | null = pressed ?? (view.open === "starts" && starts.length ? { title: ONE_WEEK.start(nameWeek(weeks[at]!, format)), rows: starts } : null);
  const go = (i: number) => view.set({ week: keyOf(weeks[i]!), open: null });
  return (
    <div className="nx-over-main">
      <section className="nx-over-box nx-weeks" aria-labelledby={id}>
        <header>
          <h2 id={id}>{due ? WEEKS.title(format.date(weeks[last]!.last), format.count(due, ORDERS), due === 1, format.number(able)) : WEEKS.none}</h2>
          <span className="hd-end"><Button variant="quiet" onClick={() => setTable(!table)}>{table ? t.showChart : t.showTable}</Button></span>
          <span className="hd-note">{[before > 0 && WEEKS.before(format.number(before), before === 1, format.date(weeks[0]!.first ?? addDays(weeks[0]!.last, 1))), left > 0 && WEEKS.left(format.count(left, ORDERS), left === 1)].filter(Boolean).join(" ")}</span>
        </header>
        <Where near={near} month={() => ((pointed.current = keyOf(weeks[at]!)), monthOf(weeks[at]!.first ?? cutoff))} />
        {error && !busy ? (
          <Failed title={inside ? "The days could not be read" : "The weeks could not be read"} onRetry={again}>{error.message}</Failed>
        ) : !come ? (
          <div className="nx-hz" style={{ minBlockSize: LEAST }}><Loading rows={12} /></div>
        ) : table ? (
          <Table weeks={weeks} lanes={lanes} come={come} days={days} />
        ) : (
          <Horizon board={board} lanes={lanes} come={come} at={at} onAt={go} plant={group ? WHOLE_PLANT : ""} days={days} near={near} busy={busy && old} onPoint={(i) => { pointed.current = keyOf(weeks[i]!); }} />
        )}
        <p className="hd-note">{hint}</p>
      </section>
      {behind ? (
        <OrderList key={`${view.open} ${group} ${months} ${at}`} behind={behind} board={board} months={months} onClose={view.close} onStop={onStop} />
      ) : (
        <OneWeek board={board} starts={starts} at={at} day={days ? data?.month : undefined} from={from} months={months} late={come?.late ?? 0} plant={group ? WHOLE_PLANT : ""} ready={!!come || !!error} onAt={go} onAll={() => view.show("starts")} onStop={onStop} />
      )}
    </div>
  );
}

function Table({ weeks, lanes, come, days }: { weeks: Week[]; lanes: Lanes; come: Weeks; days: boolean }) {
  const words = wordsOf(days);
  const { format } = useHadi();
  return (
    <div className="hd-scroll nx-over-rows nx-hz" tabIndex={0} role="group" aria-label={words.week}>
      <table className="hd-table hd-table-auto">
        <thead><tr>{words.heads.map((h, i) => <th key={h} scope="col" data-kind={i ? "number" : undefined}>{h}</th>)}</tr></thead>
        <tbody>
          {weeks.map((w, i) => (
            <tr key={w.last}>
              <th scope="row">{nameWeek(w, format)}</th>
              {[lanes.starts[i]!.length, lanes.due[i]!, lanes.able[i]!, come.deliveries[i]!, come.below[i] ?? null].map((n, k) => <td key={k} data-kind="number">{n === null ? "—" : format.number(n)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------------ the drawing

/** Each quarter of the orders makes a square one step darker. */
const STEPS = [0, 1, 2, 3, 4];
const stepOf = (share: number) => Math.ceil(share * 4);
/** Over the lanes stand the months; between two lanes is room for the next one's words. */
const [HEAD, BETWEEN] = [34, 26];
/** What the name of a month takes, and the word over what is older. */
const [MONTH, OLDER] = [30, 42];
/** Where the name of a month has room. One that has none beside the name before it is left out. */
function roomFor(places: number[], from: number): ReadonlySet<number> {
  const out = new Set<number>();
  let free = from;
  for (const at of places) {
    if (at < free) continue;
    out.add(at);
    free = at + MONTH;
  }
  return out;
}
/** The drawing is as high as the one of the other view, so that nothing under it moves when it comes. */
const LEAST = 600;
/** No week is narrower, however many there are: then they move in their own frame. A month by day stands whole on a computer. */
const [NARROW, NARROW_DAY] = [22, 14];
/** Where the number of each day has room; else every other one stands there. */
const NUMBER = 18;

interface HorizonProps {
  board: Board;
  lanes: Lanes;
  come: Weeks;
  at: number;
  onAt: (i: number) => void;
  /** Said beside what no product group chooses. */
  plant: string;
  days: boolean;
  near: Nearer;
  busy: boolean;
  /** One that is gone into. */
  onPoint: (i: number) => void;
}
function Horizon({ board, lanes, come, at, onAt, plant, days, near, busy, onPoint }: HorizonProps) {
  const words = wordsOf(days);
  const { format } = useHadi();
  const tight = useWindow("(max-width: 900px)");
  const box = useRef<HTMLDivElement>(null);
  const { w: room, h: high } = useRoom(box, { w: 1200, h: 660 });
  const { weeks } = board;
  // Which one the pointer rests on: of these, and not of the step before.
  const [rests, setRests] = useState<{ on: number; of: Week[] } | null>(null);
  const over = rests?.of === weeks ? rests.on : null;
  const { due, able, starts, never, groups } = lanes;
  const last = weeks.length - 1;

  // Left of the weeks: the names of the lanes, then what has no date and the axis. On a phone the names stand over their lanes.
  const [SIDE, PEN, OVER] = tight ? [0, 62, 44] : [184, 74, 0];
  const row = tight ? 40 : 21;
  const heat = groups.length * row;
  const fixed = HEAD + heat + 4 * (BETWEEN + OVER) + 4;
  // Right of the last week stand its figures: a digit is 8 wide.
  const END = 46 + 8 * format.number(due[last]).length;
  const least = Math.max(LEAST, fixed + 330);
  const height = Math.max(high, least);
  const rest = height - fixed;
  const width = Math.max(room, SIDE + PEN + weeks.length * (days && !tight ? NARROW_DAY : NARROW) + END);
  const step = (width - SIDE - PEN - END) / weeks.length;
  const x = (i: number) => SIDE + PEN + step * i;
  const mid = (i: number) => x(i) + step / 2;
  const wide = Math.min(24, step - 6);
  const [first, end] = [x(0), x(last) + step];
  const tops: number[] = [];
  const highs = [rest * 0.42, rest * 0.27, rest * 0.14, rest * 0.17, heat];
  highs.reduce((y, h, i) => {
    tops.push(y + (i < 4 ? OVER : 0));
    return tops[i]! + h + BETWEEN;
  }, HEAD);
  const [H1, H2, H3, H4] = highs as [number, number, number, number, number];
  const [Y1, Y2, Y3, Y4, Y5] = tops as [number, number, number, number, number];
  const foot = Y5 + heat;

  const ticks = ticksOf(0, due[last]!, 1);
  const sum = (v: number) => Y1 + H1 - (v / ticks.at(-1)!) * H1;
  const [mostStart, mostCome, mostBelow] = [Math.max(1, ...starts.map((s) => s.length)), Math.max(1, come.late, ...come.deliveries), Math.max(1, ...come.below.map((n) => n ?? 0))];
  const line = (v: number[]) => v.map((n, i) => `${i ? "L" : "M"}${mid(i).toFixed(1)} ${sum(n).toFixed(1)}`).join("");
  const between = `${line(due)}${able.map((n, i) => `L${mid(i).toFixed(1)} ${sum(n).toFixed(1)}`).toReversed().join("")}Z`;
  const shown = over ?? at;
  // Where the weeks move in their frame, the one that is chosen is moved into sight: also by the arrows, a link or the way back.
  const chosenAt = x(at);
  useLayoutEffect(() => {
    const frame = box.current!;
    const [from, sight] = [frame.scrollLeft + first, frame.clientWidth - first];
    if (chosenAt < from || chosenAt + step > from + sight) frame.scrollLeft = chosenAt - first - (sight - step) / 2;
  }, [chosenAt, step, first, room]);
  // Into the month under the pointer: `from` is its place, for the movement. What is from before the files has none.
  const [from, setFrom] = useState(0);
  useTurns(box, near, (place) => {
    const i = place === null ? at : Math.floor((place - box.current!.getBoundingClientRect().left + box.current!.scrollLeft - first) / step);
    if (!weeks[i]) return undefined;
    onPoint(i);
    setFrom(mid(i));
    return monthOf(weeks[i].first ?? board.cutoff);
  }, { busy });
  // Over the weeks the months, and over the days their numbers, with a line where a week of R040 begins.
  const months = weeks.flatMap(({ first: day }, i) => {
    if (!day) return [];
    if (days) return [{ day, i, name: String(Number(day.slice(8))), line: /-(08|15|22)$/.test(day) }];
    return i === 0 || day.slice(0, 7) !== weeks[i - 1]!.first?.slice(0, 7) ? [{ day, i, name: format.monthShort(day), line: true }] : [];
  });
  const fits = days ? new Set(months.filter(({ i }) => step >= NUMBER || i % 2 === 0).map(({ i }) => x(i))) : roomFor(months.map(({ i }) => x(i)), weeks[0]!.first ? 0 : x(0) + OLDER);
  const pen = SIDE + PEN / 2 - 6;
  const parts = useMemo(() => starts.map((rows) => partsOf(board, rows)), [board, starts]);
  const says = (i: number) => `${nameWeek(weeks[i]!, format)}. ${WEEKS.says(format.count(starts[i]!.length, ORDERS), format.number(due[i]), format.number(able[i]))}. ${WEEKS.also(format.number(come.deliveries[i]), come.below[i] == null ? "—" : format.number(come.below[i]))}`;

  const key = (e: KeyboardEvent) => {
    const next = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, Home: 0, End: last }[e.key];
    if (next === undefined || !weeks[next]) return;
    e.preventDefault();
    onAt(next);
  };
  const sums = { parts, late: come.late, dated: come.deliveries.reduce((a, b) => a + b, 0), due: due[last]!, able: able[last]! };
  const lane = (of: keyof typeof WEEKS.lanes, n: number) => ({ ref: telling(() => ofLane(of, n, sums, format, days ? "day" : "week")), className: "nx-lane-of" });
  const head = (of: keyof typeof WEEKS.lanes, count: number, y: number, whose = "", said?: string) => {
    const [name, means] = days && of === "below" ? BY_DAY.lanes.below : WEEKS.lanes[of];
    const [note, n]: [string, string] = [said ?? means, format.number(count)];
    return tight ? (
      <g {...lane(of, count)}><text x={0} y={y - 26} className="nx-lane">{name}{whose && <tspan dx={6} className="nx-says">{whose}</tspan>}</text><text x={0} y={y - 10} className="nx-says"><tspan className="nx-n">{n}</tspan><tspan dx={6}>{note.replace(/\n(?=[A-Z])/g, ". ").replaceAll("\n", " ")}</tspan></text></g>
    ) : (
      <g {...lane(of, count)}>
        <text x={0} y={y + 10} className="nx-lane">{name}</text>
        <text x={0} y={y + 36} className="nx-lane-n">{n}</text>
        {[...note.split("\n"), whose].filter(Boolean).map((s, i) => <text key={s} x={0} y={y + 55 + i * 15} className="nx-says">{s}</text>)}
      </g>
    );
  };
  const bar = (i: number, top: number, h: number, high: number) => ({ x: mid(i) - wide / 2, width: wide, y: top + h - high, height: high });
  return (
    <>
      <div className="nx-hz" ref={box} data-time aria-busy={busy || undefined} style={{ minBlockSize: least, "--nx-shape": width / height, "--nx-side": first / width } as CSSProperties}>
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="slider" tabIndex={0} aria-label={words.week} aria-valuemin={0} aria-valuemax={last} aria-valuenow={at} aria-valuetext={says(at)} onKeyDown={key} onPointerLeave={() => setRests(null)}>
          <g key={days ? weeks[0]!.first : "whole"} data-turned={near.turned ?? undefined} style={{ "--from": `${from}px` } as CSSProperties}>
          {months.map(({ day, i, name, line }) => (
            <g key={day}>{fits.has(x(i)) && (days ? <text className="nx-says" x={mid(i)} y={12} textAnchor="middle">{name}</text> : <text className="nx-says" x={x(i) + 2} y={12}>{name}</text>)}{i > 1 && line && <line className="nx-month" x1={x(i)} x2={x(i)} y1={2} y2={foot} />}</g>
          ))}
          {!weeks[0]!.first && <text className="nx-says" x={x(0) + 2} y={12}>{WEEKS.head}</text>}
          <rect className="nx-now" x={x(shown)} width={step} y={18} height={foot - 14} rx={6} />

          {ticks.map((v) => <g key={v}><line x1={first} x2={end} y1={sum(v)} y2={sum(v)} className={v ? "nx-rule" : "nx-axis"} /></g>)}
          <path d={between} className="nx-lack" />
          {([[due, "due"], [able, "able"]] as const).map(([v, of]) => <g key={of} className="nx-sum" data-of={of}><path d={line(v)} /><circle cx={mid(shown)} cy={sum(v[shown]!)} r={5} /></g>)}
          {shown < last && <><text className="nx-n nx-halo" x={mid(shown) + 9} y={sum(due[shown]!) - 9}>{format.number(due[shown])}</text><text className="nx-n nx-halo" x={mid(shown) + 9} y={Math.min(sum(able[shown]!) + 17, Y1 + H1 - 3)}>{format.number(able[shown])}</text></>}
          {([[due, WEEKS.due, -1], [able, WEEKS.able, 1]] as const).map(([v, name, way]) => {
            // Two ends that are nearly one stand apart, so that both can be read.
            const apart = Math.max(0, 16 - (sum(able[last]!) - sum(due[last]!))) / 2;
            return <text key={name} x={mid(last) + 14} y={sum(v[last]!) + way * apart} dominantBaseline="central"><tspan className="nx-n">{format.number(v[last])}</tspan><tspan dx={5}>{name}</tspan></text>;
          })}

          {parts.map((of, i) => {
            let up = 0;
            return of.map(({ part, n }) => {
              if (!n) return null;
              const h = (n / mostStart) * H2;
              up += h;
              return <rect key={`${i} ${part}`} className="nx-block" data-part={part} {...bar(i, Y2, H2 - up + h, Math.max(1, h - 1.5))} rx={1.5} />;
            });
          })}
          <line x1={first} x2={end} y1={Y2 + H2} y2={Y2 + H2} className="nx-axis" />

          {come.deliveries.map((n, i) => n > 0 && <rect key={i} className="nx-block" data-part="covered" {...bar(i, Y3, H3, (n / mostCome) * H3)} rx={2} />)}
          <line x1={first} x2={end} y1={Y3 + H3} y2={Y3 + H3} className="nx-axis" />

          {come.below.map((n, i) => {
            if (!n) return null;
            const fresh = come.fresh[i] ?? 0;
            const h = (v: number) => (v / mostBelow) * H4;
            return (
              <g key={i}>
                {n > fresh && <rect className="nx-block" data-old data-part="short" {...bar(i, Y4, H4, h(n - fresh))} />}
                {fresh > 0 && <rect className="nx-block" data-part="short" {...bar(i, Y4, H4 - h(n - fresh), Math.max(2, h(fresh) - 1.5))} rx={1.5} />}
              </g>
            );
          })}
          <line x1={first} x2={end} y1={Y4 + H4} y2={Y4 + H4} className="nx-axis" />
          <text x={mid(last) + 14} y={Y4 + 6} dominantBaseline="central" className="nx-n">{format.number(come.below[last] ?? 0)}</text>

          {groups.map(({ group, weeks: cells }, r) => (
            <g key={group}>{cells.map((c, i) => c.rows.length > 0 && <rect key={i} className="nx-heat" data-step={stepOf(c.lack / c.rows.length)} x={x(i) + 1} width={step - 2} y={Y5 + r * row + (tight ? 17 : 1)} height={tight ? 20 : row - 3} rx={3} />)}</g>
          ))}
          {weeks.map((w, i) => <rect key={w.last} className="nx-week" x={x(i)} width={step} y={18} height={foot - 14} onPointerEnter={() => setRests({ on: i, of: weeks })} onClick={() => onAt(i)} ref={telling(() => ofWeek(nameWeek(w, format), { due: due[i]!, able: able[i]!, parts: parts[i]!, deliveries: come.deliveries[i]!, below: come.below[i] ?? null }, format, days ? "day" : "week"))}><title>{says(i)}</title></rect>)}
          </g>
        </svg>
        {/* What has no week stays in sight where the weeks move under it. */}
        <div className="nx-hz-side" aria-hidden>
          <svg width={first} height={height} viewBox={`0 0 ${first} ${height}`}>
            <rect className="nx-hz-under" width={first - 1} height={height} />
            <text className="nx-says" x={SIDE + (tight ? 0 : 8)} y={tight ? 28 : 12}>{WEEKS.noDate}</text>
            {head("due", due[last]! - able[last]!, Y1)}
            {ticks.map((v) => <text key={v} x={first - 8} y={sum(v)} textAnchor="end" dominantBaseline="central" className="nx-says">{format.number(v)}</text>)}
            {head("starts", starts.reduce((n, s) => n + s.length, 0), Y2)}
            {never.length > 0 && <><text x={pen} y={Y2 + H2 - 14} textAnchor="middle" className="nx-n">{format.number(never.length)}</text><text x={pen} y={Y2 + H2} textAnchor="middle" className="nx-says">{WEEKS.noStart}</text></>}
            {head("deliveries", sums.dated + come.late, Y3, plant, WEEKS.late(format.number(come.late)))}
            {come.late > 0 && <><rect className="nx-block" data-part="late" x={pen - wide / 2} width={wide} y={Y3 + H3 - (come.late / mostCome) * H3} height={(come.late / mostCome) * H3} rx={2} /><text x={pen + wide / 2 + 5} y={Y3 + H3 - 6} className="nx-n">{format.number(come.late)}</text></>}
            <line x1={SIDE} x2={first} y1={Y3 + H3} y2={Y3 + H3} className="nx-axis" />
            {head("below", come.below[last] ?? 0, Y4, plant)}
            {groups.map(({ group, lack }, r) => {
              const [y, name] = [Y5 + r * row, group || GROUP.none];
              return (
                <g key={group}>
                  <text x={0} y={y + (tight ? 8 : row / 2)} dominantBaseline="central">{tight ? `${name}: ${format.number(lack)}` : cut(name, 26)}<title>{name}</title></text>
                  {!tight && <text x={first - 14} y={y + row / 2} dominantBaseline="central" textAnchor="end" className="nx-n">{format.number(lack)}</text>}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
      <ul className="nx-key">
        {PARTS.filter((p) => parts.some((of) => of.some((x) => x.part === p && x.n))).map((p) => <li key={p} data-part={p}><i aria-hidden />{PART[p].label}</li>)}
        <li className="nx-scale"><span>{WEEKS.scale[0]}</span>{STEPS.map((s) => <i key={s} data-step={s} aria-hidden />)}<span>{WEEKS.scale[1]}</span></li>
      </ul>
    </>
  );
}

// ------------------------------------------------------------------ one week

/** So many of each stand in the panel at first. */
const FEW = 5;

interface OneWeekProps {
  board: Board;
  /** The orders that start in it. */
  starts: number[];
  at: number;
  /** It is a day of this month, 2027-02. */
  day?: string;
  /** So many periods the server has before the first one here. */
  from: number;
  months: Months;
  late: number;
  plant: string;
  /** The weeks have come. This one is worked out with them, so it is not asked for beside them. */
  ready: boolean;
  onAt: (i: number) => void;
  onAll: () => void;
  onStop: (e: ApiError) => void;
}
function OneWeek({ board, starts, at, day, from, months, late, plant, ready, onAt, onAll, onStop }: OneWeekProps) {
  const id = useId();
  const { format } = useHadi();
  const { weeks } = board;
  const held = useMemo(() => starts.filter((i) => lacks(board, i)), [board, starts]);
  const asked = useMemo(() => answersOf(board, held).sort((a, b) => b.holds - a.holds || b.frees - a.frees), [board, held]);
  // Whoever goes through the weeks asks for the one they stop at.
  const now = useMemo(() => ({ board, held, months, at, day, from }), [board, held, months, at, day, from]);
  const then = useSettled(now);
  const names = useNamed(then.board, then.held, FEW, onStop);
  const week = useLoad(ready ? `${then.board.revision} ${then.months} ${then.day} ${then.at}` : null, () => readWeek(then.board.revision, then.months, then.at + then.from, then.day), onStop);
  const { data, error, busy, again } = week;
  const code = (m: { code: string; uom: string }, wanted = true) => (wanted ? <To href={to.short(m, months)} or={<b>{m.code}</b>}><b>{m.code}</b></To> : <b>{m.code}</b>);
  const before = !weeks[at]!.first;
  return (
    <section className="nx-over-box nx-over-side nx-week-of" data-scrolls aria-labelledby={id}>
      <header>
        <h2 id={id}>{nameWeek(weeks[at]!, format)}</h2>
        <span className="hd-end"><Button variant="quiet" disabled={at === 0} onClick={() => onAt(at - 1)}>{WEEKS.earlier}</Button><Button variant="quiet" disabled={at === weeks.length - 1} onClick={() => onAt(at + 1)}>{WEEKS.later}</Button></span>
      </header>
      <div className="nx-over-rows" tabIndex={0} role="group" aria-labelledby={id} aria-busy={busy} data-old={dims(week) || dims(names) || then !== now || undefined}>
        <Block title={ONE_WEEK.held} n={held.length} under={starts.length > 0 && <Button variant="quiet" onClick={onAll}>{ONE_WEEK.see(starts.length)}</Button>} none={starts.length ? ONE_WEEK.allHave(starts.length) : ONE_WEEK.noneStart}>
          {names.error && !names.busy ? <Failed title="The orders could not be read" onRetry={names.again}>{names.error.message}</Failed> : names.data ? <ul>{names.data.map((r) => <OrderLine key={r.n} of={r} months={months} />)}</ul> : <Loading rows={3} />}
        </Block>
        <Block title={ONE_WEEK.who} n={asked.length} none={held.some((i) => board.orders.fault[i] || !setOf(board, i).length) ? ONE_WEEK.files : ONE_WEEK.nobody}>
          <ul>
            {asked.slice(0, FEW).map((a) => (
              <li key={a.who.key} data-meter ref={telling(() => thingOf(a.who))}>
                <span className="nx-over-who"><b title={nameOf(a.who)}>{who(a)}</b></span>
                <span className="nx-meter" aria-hidden><i style={{ inlineSize: `${(100 * a.holds) / held.length}%` }} /><i data-free style={{ inlineSize: `${(100 * a.frees) / held.length}%` }} /></span>
                <span className="nx-over-day">{ONE_WEEK.holds(format.number(a.holds), format.number(held.length))}</span>
              </li>
            ))}
          </ul>
        </Block>
        {error && !busy ? (
          <Failed title={day ? "The day could not be read" : "The week could not be read"} onRetry={again}>{error.message}</Failed>
        ) : !data ? (
          <Loading rows={3} />
        ) : (
          <>
            <Block title={ONE_WEEK.deliveries} plant={plant} n={data.deliveries.count} none={ONE_WEEK.noDelivery(!!day)} foot={late > 0 && <To href={to.procurement({ action: "late", months })}>{ONE_WEEK.late(format.number(late))}</To>}>
              <Few key={at} of={data.deliveries}>{(d) => <li key={d.n}><span className="nx-over-who">{code(d, d.asked)}<small title={d.supplier}>{d.supplier || d.name}</small></span><span className="nx-over-day">{d.qty === null ? "—" : `${inList(d.qty)} ${d.uom}`}<small>{format.date(d.usable)}</small></span></li>}</Few>
            </Block>
            <Block title={ONE_WEEK.below} plant={plant} n={data.below.count} none={before ? ONE_WEEK.unknown : ONE_WEEK.noneBelow} unknown={before}>
              <Few key={at} of={data.below}>{(m) => <li key={`${m.code}|${m.uom}`}><span className="nx-over-who">{code(m)}<small title={m.name}>{m.name}</small></span><span className="nx-over-day">{`${inList(m.closing)} ${m.uom}`}{m.fresh && <small>{ONE_WEEK.isNew}</small>}</span></li>}</Few>
            </Block>
          </>
        )}
      </div>
    </section>
  );
}
function Block({ title, plant, n, none, unknown, foot, under, children }: { title: string; plant?: string; n: number; none: string; unknown?: boolean; foot?: ReactNode; under?: ReactNode; children: ReactNode }) {
  const { format } = useHadi();
  return (
    <div className="nx-week-block">
      <h3>{title}{plant && <span className="hd-note"> {plant}</span>}<b>{unknown ? "—" : format.number(n)}</b></h3>
      {n ? children : <Quiet>{none}</Quiet>}
      {foot && <p className="hd-note">{foot}</p>}
      {under}
    </div>
  );
}
const Quiet = ({ children }: { children: ReactNode }) => <p className="hd-note">{children}</p>;
/** The first five, and all that came when they are asked for. */
function Few<Row>({ of: { count, rows }, children }: { of: { count: number; rows: Row[] }; children: (row: Row) => ReactNode }) {
  const { format } = useHadi();
  const [all, setAll] = useState(false);
  return (
    <>
      <ul>{(all ? rows : rows.slice(0, FEW)).map(children)}</ul>
      {rows.length > FEW && <Button variant="quiet" onClick={() => setAll(!all)}>{all ? ONE_WEEK.few : ONE_WEEK.every(rows.length)}</Button>}
      {count > rows.length && all && <Quiet>{ONE_WEEK.first(rows.length, format.number(count))}</Quiet>}
    </>
  );
}
