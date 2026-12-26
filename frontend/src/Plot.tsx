import { Button, useHadi } from "hadi-ui";
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useRoom } from "./hooks";
import { useTurns, Where, type Nearer } from "./nearer";
import { inList, quantity } from "./quantity";
import { monthOf } from "./range";

/**
 * What a colour says. `need` grey, `comes` blue, `unsure` amber, `rest` that of the words, `less` red. Those of the states of
 * page 12: `good` green, `ahead` their blue, `check` violet. The others say nothing: they tell apart what has no meaning of its own.
 */
export type Look = "need" | "comes" | "unsure" | "rest" | "less" | "good" | "ahead" | "check" | `plain${0 | 1 | 2 | 3 | 4 | 5}`;
/** One thing that is drawn. What is not known is null: a gap, and never 0. */
export interface Drawn {
  name: string;
  values: (number | null)[];
  /** The bars of one `stack` stand on each other. Left out: a bar of its own. */
  as: "bar" | "line" | "area";
  stack?: string;
  look: Look;
  /** A colour of its own for each bar: the labels are states. */
  looks?: Look[];
  /** What of it lies below zero is red. */
  alarm?: boolean;
}
interface Props {
  /** Says the finding. */
  title: string;
  labels: string[];
  series: Drawn[];
  /** Left out: things are counted. */
  unit?: string;
  /** Opens what stands behind a label. */
  onOpen?: (at: number) => void;
  /** The labels are names and no periods: none is left out, and a long one is cut. */
  names?: boolean;
  note?: ReactNode;
  height?: number;
  /** Takes the height that the card beside it leaves. */
  grow?: boolean;
  /** Stands over the whole width of a page of two columns. */
  whole?: boolean;
  /** Inside a card that says the title and has the table: the drawing alone, as high as its room, with the figures over the bars. */
  bare?: boolean;
  /** The place that stands in the frame when there is no room for all of them. The first one, unless said. */
  sees?: number;
  /** The labels are periods, and one goes into them (nearer.tsx). */
  time?: Time;
}
export interface Time {
  near: Nearer;
  /** The first day of a label. Empty: it has none, and nobody goes into it. */
  dayOf: (at: number) => string;
  /** Another one for each step that is drawn: the figures of a step come after the press. */
  drawn: string;
  busy: boolean;
  /** The day that the button goes to, when none in sight was pointed at. */
  at: string;
  /** The day that the drawing begins at. */
  start?: string;
}
/** As wide as a finger, however many there are: then they move in their own frame. */
const FINGER = 44;
/** So many letters of a name stand under its bar: a code whole, and the beginning of a supplier. */
const NAME = 10;
/** The place of a name, with the space to the next one: codes are capitals, which are wide. */
const wide = (letters: number) => letters * 8 + 12;
const FOOT = 24;
/** In a card a period of a line needs no more: it is read as a whole, and each has its figure under the mouse. */
const CLOSE = 26;
/** On paper no finger presses, so all periods stand in this width, and the drawing with its axis grows to the width of the sheet. */
const PAPER = 900;

/** Round steps for an axis from `low` to `high`, with zero on it. `least`: no step is smaller, as 1 where things are counted. */
export function ticksOf(low: number, high: number, least = 0): number[] {
  const [from, to] = [Math.min(0, low), Math.max(0, high)];
  const raw = (to - from || 1) / 4;
  const ten = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(least, ([1, 2, 5].find((m) => m * ten >= raw) ?? 10) * ten);
  const first = Math.floor(from / step);
  return Array.from({ length: Math.max(1, Math.ceil(to / step)) - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)));
}

const ON_PAPER = 190;
/**
 * Until the Chart of Hadi has what it lacks for this (docs/design.md, Material Explorer); then it goes.
 * Bars and lines over one axis, in the shape of the charts of Hadi. Its own part, because theirs has no line over bars,
 * writes figures in another way than our tables, and presses many periods into the width of a panel. It draws what it is
 * given and works out nothing; the same figures stand as a table, in the words of every other page.
 */
export function Plot({ title, labels, series, unit, onOpen, names, note, height: least = ON_PAPER, grow, whole, bare, sees = 0, time }: Props) {
  const TOP = bare ? 22 : 8;
  const { t } = useHadi();
  const id = useId();
  const [table, setTable] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  /** The one that Tab comes to; the arrows go from there. */
  const [stop, setStop] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  const { w: room, h: high } = useRoom(frame, { w: 300, h: least }, table);
  const svg = useRef<SVGSVGElement>(null);
  const [seen, setSeen] = useState(0);
  const [paper, setPaper] = useState(false);
  useEffect(() => {
    // Drawn anew before the sheet is: a browser does not wait for the next turn.
    const [on, off] = [() => flushSync(() => setPaper(true)), () => setPaper(false)];
    addEventListener("beforeprint", on);
    addEventListener("afterprint", off);
    return () => {
      removeEventListener("beforeprint", on);
      removeEventListener("afterprint", off);
    };
  }, []);
  // In a card of a dashboard the least is that of a small picture: a sheet has the usual height.
  const height = grow && !paper ? Math.max(least, high) : paper && bare ? Math.max(least, ON_PAPER) : least;
  const bars = series.filter((s) => s.as === "bar");
  const lines = series.filter((s) => s.as !== "bar");
  const stacks = [...new Set(bars.map((s) => s.stack ?? s.name))];
  const tops = labels.flatMap((_, i) => [
    ...stacks.map((k) => bars.filter((s) => (s.stack ?? s.name) === k).reduce((sum, s) => sum + (s.values[i] ?? 0), 0)),
    ...lines.map((s) => s.values[i] ?? 0),
  ]);
  const ticks = ticksOf(Math.min(0, ...tops), Math.max(0, ...tops), unit ? 0 : 1);
  const [floor, top] = [ticks[0]!, ticks.at(-1)!];
  const y = (v: number) => TOP + ((top - v) / (top - floor)) * (height - TOP - FOOT);
  const longest = Math.max(...labels.map((l) => l.length));
  const width = paper ? PAPER : Math.max(room, labels.length * (names ? Math.max(FINGER, wide(Math.min(longest, NAME))) : bare && !bars.length ? CLOSE : FINGER));
  const edge = paper ? Math.max(...ticks.map((v) => inList(v).length)) * 7 + 8 : 0;
  const step = width / Math.max(1, labels.length);
  const mid = (i: number) => step * (i + 0.5);
  useLayoutEffect(() => {
    // In the middle of the frame, or as near to it as the ends allow.
    if (frame.current && sees) frame.current.scrollLeft = step * (sees + 0.5) - frame.current.clientWidth / 2;
  }, [sees, step, table]);
  const bar = Math.min(stacks.length > 1 ? 20 : 40, (step * 0.64) / Math.max(1, stacks.length));
  // A label that has no room for its letters is left out, and stands in what is said of its place. The first and the last one stay inside.
  const every = names ? 1 : Math.ceil((longest * 7 + 8) / step);
  const letters = Math.max(3, Math.floor((step - 12) / 8));
  const short = (l: string) => (names && l.length > letters ? `${l.slice(0, letters - 1).trimEnd()}…` : l);
  const word = (l: string, i: number) => {
    const half = l.length * 4;
    return mid(i) < half ? { x: 0, textAnchor: "start" as const } : mid(i) + half > width ? { x: width, textAnchor: "end" as const } : { x: mid(i), textAnchor: "middle" as const };
  };
  // Into the month under the pointer, and it stays there: `from` is its place, for the movement.
  const [from, setFrom] = useState(0.5);
  /** Told on the way down: the step is taken before the key comes up here again. */
  const byKey = useRef(false);
  const pointed = useRef(time?.start ?? "");
  /** Where the next label began: what was pointed at reaches so far. */
  const until = useRef("");
  /** The label that holds the day pointed at, in this cut; −1: the day is not in sight. */
  const held = () => labels.findLastIndex((_, i) => !!time?.dayOf(i) && monthOf(time.dayOf(i)) === monthOf(pointed.current) && time.dayOf(i) <= pointed.current);
  const monthAt = (x: number | null) => {
    const left = svg.current?.getBoundingClientRect().left ?? 0;
    const i = x === null ? Math.min(at ?? stop, labels.length - 1) : Math.floor((x - left) / step);
    if (!time?.dayOf(i) || i < 0 || i >= labels.length) return undefined;
    setFrom((i + 0.5) / labels.length);
    until.current = !labels[i + 1] || !time.dayOf(i + 1) ? `${time.dayOf(i).slice(0, 7)}-99` : time.dayOf(i + 1);
    return monthOf((pointed.current = time.dayOf(i)));
  };
  useTurns(frame, time?.near, monthAt, { busy: time?.busy, again: table });
  const drawn = time?.drawn;
  const [last, setLast] = useState(drawn);
  if (last !== drawn) {
    setLast(drawn);
    setAt(null);
    setStop(0);
  }
  const settle = useEffectEvent(() => {
    const i = Math.max(0, held());
    const beyond = labels.findIndex((_, k) => k > i && !!time && time.dayOf(k) >= until.current);
    const all = (beyond < 0 ? labels.length : beyond) - i;
    // What was pointed at stands in the middle; and where it is wider than the frame, from its beginning.
    if (frame.current) frame.current.scrollLeft = i * step - Math.max(0, (frame.current.clientWidth - all * step) / 2);
    // What the keyboard stood on is gone with the step before.
    if (byKey.current) svg.current?.querySelectorAll<SVGRectElement>(".hd-hit")[i]?.focus();
    byKey.current = false;
  });
  useLayoutEffect(() => {
    if (drawn) settle();
  }, [drawn]);
  const one = (i: number) => series.map((s) => `${s.name} ${quantity(s.values[i])}${unit && s.values[i] !== null ? ` ${unit}` : ""}`).join(", ");

  const go = (e: KeyboardEvent, i: number) => {
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: labels.length - 1 }[e.key];
    if (next !== undefined && labels[next] !== undefined) {
      e.preventDefault();
      setStop(next);
      svg.current?.querySelectorAll<SVGRectElement>(".hd-hit")[next]?.focus();
    } else if (onOpen && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      onOpen(i);
    }
  };
  /** Over a bar, or over all that stands on each other, where one series or one stack is drawn. */
  const over = bare && stacks.length === 1 && !lines.length;
  const line = (values: Drawn["values"]) => values.map((v, i) => (v === null ? "" : `${i && values[i - 1] !== null ? "L" : "M"}${mid(i).toFixed(1)} ${y(v).toFixed(1)}`)).join("");

  return (
    <figure className="hd-chart hd-block nx-plot" data-grow={grow || undefined} data-whole={whole || undefined} data-bare={bare || undefined} style={{ "--least": `${least}px` } as CSSProperties} aria-labelledby={bare ? undefined : id} aria-label={bare ? title : undefined}>
      {!bare && (
        <figcaption>
          <strong id={id}>{title}</strong>
          <Button variant="quiet" onClick={() => { setTable(!table); setSeen(0); }}>{table ? t.showChart : t.showTable}</Button>
        </figcaption>
      )}
      {table ? (
        <div className="hd-scroll" tabIndex={0} role="region" aria-label={title}>
          <table className="hd-table hd-table-auto">
            <thead><tr><th scope="col">{unit && `In ${unit}`}</th>{series.map((s) => <th key={s.name} scope="col" data-kind="number">{s.name}</th>)}</tr></thead>
            <tbody>{labels.map((l, i) => <tr key={i}><th scope="row">{l}</th>{series.map((s) => <td key={s.name} data-kind="number">{quantity(s.values[i])}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <>
          {/* The title names the one that stands alone. */}
          {series.length > 1 && !bare && <ul className="hd-legend">{series.map((s) => <li key={s.name}><i data-look={s.look} data-as={s.as} aria-hidden />{s.name}</li>)}</ul>}
          <div className="nx-plot-body" onPointerLeave={() => setAt(null)}>
            {!paper && <ol className="nx-plot-axis" aria-hidden style={{ blockSize: height }}>
              {ticks.map((v) => <li key={v} style={{ insetBlockStart: y(v) }}>{inList(v)}</li>)}
              {/* It takes the room of the longest one: the others are placed. */}
              {ticks.map((v) => <li key={`room ${v}`} data-room>{inList(v)}</li>)}
            </ol>}
            <div className="nx-plot-frame" ref={frame} data-time={time && true} aria-busy={time?.busy || undefined} onKeyDownCapture={(e) => { byKey.current = ["+", "=", "-", "−"].includes(e.key); }} onScroll={(e) => setSeen(e.currentTarget.scrollLeft)}>
              <svg key={drawn} ref={svg} data-turned={time?.near.turned ?? undefined} style={{ "--from": `${from * 100}%` } as CSSProperties} viewBox={`${-edge} 0 ${width + edge} ${height}`} width={width + edge} height={height} data-paper={paper || undefined} role="group" aria-label={title}>
                <defs>
                  <clipPath id={`${id}over`}><rect x={0} y={0} width={width} height={y(0)} /></clipPath>
                  <clipPath id={`${id}under`}><rect x={0} y={y(0)} width={width} height={height} /></clipPath>
                </defs>
                {ticks.map((v) => <line key={v} x1={0} x2={width} y1={y(v)} y2={y(v)} className={v === 0 ? "hd-axis" : "hd-grid"} />)}
                {paper && ticks.map((v) => <text key={v} x={-8} y={y(v)} textAnchor="end" dominantBaseline="middle">{inList(v)}</text>)}
                {labels.map((l, i) => {
                  const up = new Map<string, number>();
                  return (
                    <g key={i}>
                      {bars.map((s) => {
                        const v = s.values[i];
                        const k = s.stack ?? s.name;
                        const from = up.get(k) ?? 0;
                        if (!v) return null;
                        up.set(k, from + v);
                        const [a, b] = [y(Math.max(from, from + v)), y(Math.min(from, from + v))];
                        return <rect key={s.name} data-look={s.looks?.[i] ?? (s.alarm && v < 0 ? "less" : s.look)} x={mid(i) + bar * (stacks.indexOf(k) - stacks.length / 2) + 1} width={Math.max(1, bar - 2)} y={a} height={Math.max(1, b - a - (from ? 1 : 0))} />;
                      })}
                      {over && tops[i]! > 0 && <text x={mid(i)} y={y(tops[i]!) - 6} textAnchor="middle" className="nx-plot-n">{inList(tops[i]!)}</text>}
                      {i % every === 0 && <text {...word(short(l), i)} y={height - 6}>{short(l)}</text>}
                    </g>
                  );
                })}
                {lines.map((s) => (
                  <g key={s.name}>
                    {s.as === "area" && s.values.every((v) => v !== null) && <path className="nx-plot-area" data-look={s.look} d={`${line(s.values)}L${mid(labels.length - 1).toFixed(1)} ${y(0)}L${mid(0).toFixed(1)} ${y(0)}Z`} />}
                    <path className="nx-plot-line" data-look={s.look} d={line(s.values)} clipPath={s.alarm ? `url(#${id}over)` : undefined} />
                    {s.alarm && <path className="nx-plot-line" data-look="less" d={line(s.values)} clipPath={`url(#${id}under)`} />}
                    {s.values.map((v, i) => v !== null && <circle key={i} data-look={s.alarm && v < 0 ? "less" : s.look} cx={mid(i)} cy={y(v)} r={at === i ? 5 : 3.5} />)}
                  </g>
                ))}
                {labels.map((l, i) => (
                  <rect
                    key={i} className="hd-hit" x={mid(i) - step / 2} y={0} width={step} height={height}
                    tabIndex={i === Math.min(stop, labels.length - 1) ? 0 : -1} role={onOpen ? "button" : "img"} aria-label={`${l}: ${one(i)}`}
                    onPointerEnter={() => setAt(i)} onFocus={() => { setAt(i); setStop(i); }} onBlur={() => setAt(null)} onClick={() => onOpen?.(i)} onKeyDown={(e) => go(e, i)}
                  />
                ))}
              </svg>
            </div>
            {at !== null && labels[at] !== undefined && (
              <div className="hd-tip nx-plot-tip" aria-hidden style={{ "--at": `${mid(at) - seen}px` } as CSSProperties}>
                <b>{labels[at]}{unit && `, ${unit}`}</b>
                {series.map((s) => <span key={s.name}><i data-look={s.look} data-as={s.as} />{s.name}<b>{quantity(s.values[at])}</b></span>)}
              </div>
            )}
          </div>
        </>
      )}
      {/* Under the drawing: what stands beside the pointer covers what is over it. */}
      {time && <Where near={time.near} month={() => monthOf(held() < 0 ? time.at : pointed.current)} />}
      {note && <p className="hd-note">{note}</p>}
    </figure>
  );
}
