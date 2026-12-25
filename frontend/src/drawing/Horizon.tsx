import { useHadi } from "hadi-ui";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { OrderRow } from "../api/orders";
import { ticksOf } from "../Plot";
import { ORDER, PARTS, partOf, type Lanes, type Part } from "./data";

const STEPS = [0, 0.25, 0.5, 0.75];
interface Props { lanes: Lanes; at: number; onAt: (i: number) => void; months: string[]; noStart: number; tight: boolean }

/** Five questions over one line of weeks: what is due, what starts, what arrives, what runs out, and where. One mark runs through all of them. */
export function Horizon({ lanes, at, onAt, noStart, tight }: Props) {
  const { format } = useHadi();
  const box = useRef<HTMLDivElement>(null);
  const [{ room, height }, setRoom] = useState({ room: 1200, height: 660 });
  const [SIDE, PEN, OVER] = tight ? [0, 62, 44] : [184, 74, 0];
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => {
    const see = new ResizeObserver(([e]) => e!.contentRect.width > 0 && setRoom({ room: Math.floor(e!.contentRect.width), height: Math.floor(e!.contentRect.height) }));
    see.observe(box.current!);
    return () => see.disconnect();
  }, []);
  const { weeks, due, able, starts, arrives, below, groups, undated } = lanes;
  const width = Math.max(room, SIDE + PEN + weeks.length * 22 + 66);
  const step = (width - SIDE - PEN - 66) / weeks.length;
  const x = (i: number) => SIDE + PEN + step * i;
  const mid = (i: number) => x(i) + step / 2;
  const row = tight ? 40 : 21;
  const cell = tight ? 20 : row - 3;
  const heat = groups.length * row;
  const rest = height - 34 - heat - 5 * (26 + OVER) + 18;
  const [H1, H2, H3, H4] = [rest * 0.42, rest * 0.27, rest * 0.14, rest * 0.17];
  let y = 34;
  const lane = (h: number, over = OVER) => { const top = y + over; y = top + h + 26; return top; };
  const [Y1, Y2, Y3, Y4, Y5] = [lane(H1), lane(H2), lane(H3), lane(H4), lane(heat, 0)];
  const top = ticksOf(0, due.at(-1)!);
  const most = top.at(-1)!;
  const cum = (v: number) => Y1 + H1 - (v / most) * H1;
  const maxStart = Math.max(1, ...starts.map((s) => s.length));
  const maxIn = Math.max(undated, ...arrives.map((a) => a.length));
  const maxLow = Math.max(1, ...below);
  const bar = Math.min(24, step - 6);
  const line = (v: number[]) => v.map((n, i) => `${i ? "L" : "M"}${mid(i).toFixed(1)} ${cum(n).toFixed(1)}`).join("");
  const area = `${line(due)}${able.map((n, i) => [n, i] as const).reverse().map(([n, i]) => `L${mid(i).toFixed(1)} ${cum(n).toFixed(1)}`).join("")}Z`;
  const shown = over ?? at;
  const key = (e: KeyboardEvent) => {
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: weeks.length - 1 }[e.key];
    if (next === undefined || !weeks[next]) return;
    e.preventDefault();
    onAt(next);
  };
  const tone = (share: number) => STEPS.findLastIndex((s) => share > s) + 1;
  const last = weeks.length - 1;
  const head = (name: string, n: string, says: string, at: number, state?: Part | "plain") => (
    tight ? <g><text x={0} y={at - 26} className="db-lane-title">{name}</text><text x={0} y={at - 10} className="db-under"><tspan className="db-n">{n}</tspan><tspan dx={6}>{says.replace("\n", " ")}</tspan></text></g> :
    <g className="db-lane-name">
      <text x={0} y={at + 10} className="db-lane-title">{name}</text>
      <text x={0} y={at + 36} className="db-lane-n" data-state={state}>{n}</text>
      {says.split("\n").map((s, i) => <text key={s} x={0} y={at + 55 + i * 15} className="db-under">{s}</text>)}
    </g>
  );
  return (
    <>
    <div className="db-hz" ref={box}>
      <svg
        width={width} height={y - 8} role="slider" tabIndex={0} aria-label="Week" aria-valuemin={0} aria-valuemax={last} aria-valuenow={at}
        aria-valuetext={`${weeks[at]!.name}: ${starts[at]!.length} orders start, ${due[at]} due by its end, ${able[at]} of them with their material`}
        onKeyDown={key} onPointerLeave={() => setOver(null)}
      >
        {weeks.map((w, i) => !w.before && (i === 1 || w.month !== weeks[i - 1]!.month) && <g key={w.month}><text className="db-col" x={x(i) + 2} y={12}>{format.monthShort(w.month)}</text>{i > 1 && <line className="db-month" x1={x(i)} x2={x(i)} y1={2} y2={y - 14} />}</g>)}
        <text className="db-col" x={x(0) + step - 4} y={12} textAnchor="end">Before</text>
        <text className="db-col" x={SIDE + (tight ? 0 : 8)} y={tight ? 28 : 12}>No date</text>
        <rect className="db-now" x={x(shown)} width={step} y={18} height={y - 34} rx={6} data-over={over !== null || undefined} />

        {top.map((v) => <g key={v}><line x1={x(0)} x2={x(last) + step} y1={cum(v)} y2={cum(v)} className={v ? "hd-grid" : "hd-axis"} /><text x={x(0) - 8} y={cum(v)} textAnchor="end" dominantBaseline="central" className="db-under">{format.number(v)}</text></g>)}
        <path d={area} className="db-gap" />
        <path d={line(due)} className="db-due" />
        <path d={line(able)} className="db-able" />
        {[[due, "db-due"], [able, "db-able"]].map(([v, c]) => <circle key={c as string} className={c as string} cx={mid(shown)} cy={cum((v as number[])[shown]!)} r={5} />)}
        {shown < last && <><text className="db-n db-halo" x={mid(shown) + 9} y={cum(due[shown]!) - 9}>{due[shown]}</text><text className="db-n db-halo" x={mid(shown) + 9} y={Math.min(cum(able[shown]!) + 17, Y1 + H1 - 3)}>{able[shown]}</text></>}
        <text className="db-end" x={mid(last) + 14} y={cum(due[last]!)} dominantBaseline="central"><tspan className="db-n">{format.number(due[last]!)}</tspan><tspan dx={5}>due</tspan></text>
        <text className="db-end" x={mid(last) + 14} y={cum(able[last]!)} dominantBaseline="central"><tspan className="db-n">{format.number(able[last]!)}</tspan><tspan dx={5}>ready</tspan></text>
        {head("Due, and able to start", `${format.number(due[last]! - able[last]!)}`, "orders due by the end will\nstill lack material then", Y1)}
        {noStart > 0 && <><text x={SIDE + PEN / 2 - 6} y={Y2 + H2 - 14} textAnchor="middle" className="db-n">{noStart}</text><text x={SIDE + PEN / 2 - 6} y={Y2 + H2} textAnchor="middle" className="db-under">no Start</text></>}

        {starts.map((s, i) => { let up = 0; return ORDER.map((p) => { const n = s.filter((r: OrderRow) => partOf(r) === p).length; if (!n) return null; const h = (n / maxStart) * H2; up += h; return <rect key={`${i}${p}`} className="db-block" data-state={p} x={mid(i) - bar / 2} width={bar} y={Y2 + H2 - up} height={Math.max(1, h - 1.5)} rx={1.5} />; }); })}
        <line x1={x(0)} x2={x(last) + step} y1={Y2 + H2} y2={Y2 + H2} className="hd-axis" />
        {head("Orders by their Start", format.number(starts.reduce((s, r) => s + r.length, 0)), "each in its state", Y2)}

        {arrives.map((a, i) => a.length > 0 && <rect key={i} className="db-block" data-state="covered" x={mid(i) - bar / 2} width={bar} y={Y3 + H3 - (a.length / maxIn) * H3} height={(a.length / maxIn) * H3} rx={2} />)}
        <rect className="db-block" data-state="late" x={SIDE + PEN / 2 - 6 - bar / 2} width={bar} y={Y3 + H3 - (undated / maxIn) * H3} height={(undated / maxIn) * H3} rx={2} />
        <text x={SIDE + PEN / 2 - 6 + bar / 2 + 5} y={Y3 + H3 - 6} className="db-n">{undated}</text>
        <line x1={SIDE} x2={x(last) + step} y1={Y3 + H3} y2={Y3 + H3} className="hd-axis" />
        {head("Deliveries", format.number(arrives.flat().length + undated), `${undated} late, without a new day`, Y3)}

        {below.map((n, i) => { const now = lanes.falls[i]!.length; const h = (v: number) => (v / maxLow) * H4; return <g key={i}>{n > now && <rect className="db-block" data-old data-state="short" x={mid(i) - bar / 2} width={bar} y={Y4 + H4 - h(n - now)} height={h(n - now)} />}{now > 0 && <rect className="db-block" data-state="short" x={mid(i) - bar / 2} width={bar} y={Y4 + H4 - h(n)} height={Math.max(2, h(now) - 1.5)} rx={1.5} />}</g>; })}
        <line x1={x(0)} x2={x(last) + step} y1={Y4 + H4} y2={Y4 + H4} className="hd-axis" />
        <text className="db-end" x={mid(last) + 14} y={Y4 + 6} dominantBaseline="central"><tspan className="db-n">{below[last]}</tspan></text>
        {head("Materials not covered", format.number(below[last]!), "solid: new in that week", Y4)}

        {groups.map((g, r) => (
          <g key={g.name}>
            <text x={0} y={tight ? Y5 + r * row + 8 : Y5 + r * row + row / 2} dominantBaseline="central" className="db-group">{g.name}{tight && `: ${g.open}`}</text>
            {!tight && <text x={SIDE + PEN - 14} y={Y5 + r * row + row / 2} dominantBaseline="central" textAnchor="end" className="db-n">{g.open}</text>}
            {g.cells.map((c, i) => c.n > 0 && <rect key={i} className="db-heat" data-step={tone(c.open / c.n)} x={x(i) + 1} width={step - 2} y={Y5 + r * row + (tight ? 17 : 1)} height={cell} rx={3} />)}
          </g>
        ))}
        {weeks.map((w, i) => <rect key={w.first} className="db-week" x={x(i)} width={step} y={18} height={y - 34} onPointerEnter={() => setOver(i)} onClick={() => onAt(i)}><title>{`${w.name}: ${format.count(starts[i]!.length, { one: "order starts", other: "orders start" })}`}</title></rect>)}
      </svg>
    </div>
      <ul className="db-key db-hz-key" aria-label="What the colours mean">
        {ORDER.filter((p) => starts.flat().some((r) => partOf(r) === p)).map((p) => <li key={p} data-state={p}><i aria-hidden />{PARTS[p].label}</li>)}
        <li className="db-scale"><span>Orders without all their material: none</span>{[0, 1, 2, 3, 4].map((s) => <i key={s} data-step={s} aria-hidden />)}<span>nearly all</span></li>
      </ul>
    </>
  );
}
