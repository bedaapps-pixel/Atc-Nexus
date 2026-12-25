import { FileText, MousePointerClick } from "lucide-react";
import { Badge, daysBetween, useHadi } from "hadi-ui";
import type { ReactNode } from "react";
import { Core, Gap, Lift, Months, Reel, Transformer } from "../Models";
import { inList, quantity } from "../quantity";
import { DAYS } from "../words";
import { LOOK } from "./orders";
import type { Sign, Share, Step, Told } from "./told";

const SIGN: Record<Sign, ReactNode> = { material: <Reel />, order: <Core />, supplier: <Lift />, plan: <Months />, shortage: <Gap />, overview: <Transformer /> };

/** One card. It says and draws what it is given, and works out nothing but where a mark stands. */
export function Card({ told: t }: { told: Told }) {
  return (
    <>
      <header className="nx-tell-head">
        {t.sign && <span className="nx-tell-sign">{SIGN[t.sign]}</span>}
        {t.tone && !t.sign && <span className="nx-tell-tone" data-look={LOOK[t.tone]}><i data-look={LOOK[t.tone]} /></span>}
        <span className="nx-tell-name"><strong>{t.title}</strong>{t.of && <small>{t.of}</small>}</span>
        {t.value && <span className="nx-tell-value" data-tone={t.value.tone}><b>{t.value.text}</b>{t.value.unit && <small>{t.value.unit}</small>}</span>}
      </header>
      {!!t.states?.length && <p className="nx-tell-states">{t.states.map((s) => <Badge key={s.label} tone={s.tone}>{s.label}</Badge>)}</p>}
      <p>{t.counts}</p>
      {t.scale && <Scale {...t.scale} />}
      {t.lines && <Steps of={t.lines} />}
      {t.shares?.map((s, i) => <Shares key={i} {...s} />)}
      {t.months && <Line {...t.months} />}
      {t.days && <Days {...t.days} />}
      {!!t.facts?.length && <dl className="nx-tell-facts">{t.facts.map((f) => <div key={`${f.label} ${f.of}`} data-look={f.tone && LOOK[f.tone]}><dt>{f.label}{f.of && <small>{f.of}</small>}</dt><dd>{f.value}{f.by && <small>{f.by}</small>}</dd></div>)}</dl>}
      {t.rule && <p className="nx-tell-more">{t.rule}</p>}
      {(t.source || t.press) && (
        <footer>
          {t.source && <span><FileText aria-hidden />{t.source}</span>}
          {t.press && <span className="nx-tell-press"><MousePointerClick aria-hidden />{t.press}</span>}
        </footer>
      )}
    </>
  );
}

/** A sum as steps: each bar begins where the one before it ended, and the last one stands on zero. */
function Steps({ of }: { of: Step[] }) {
  const last = of.length - 1;
  // Lines that do not make their total would explain it wrongly: then the figure stands alone.
  if (Math.abs(of.slice(0, -1).reduce((sum, s) => sum + s.qty, 0) - of[last]!.qty) > 0.05) return null;
  const bars = of.map((s, i) => {
    const from = i === last ? 0 : of.slice(0, i).reduce((sum, b) => sum + b.qty, 0);
    return { ...s, low: Math.min(from, from + s.qty), high: Math.max(from, from + s.qty) };
  });
  const low = Math.min(0, ...bars.map((b) => b.low)), wide = Math.max(0, ...bars.map((b) => b.high)) - low || 1;
  const share = (v: number) => `${((v - low) / wide) * 100}%`;
  return (
    <ul className="nx-tell-sum">
      {bars.map((b, i) => (
        <li key={b.label} data-total={i === last || undefined}>
          <span>{b.label}</span>
          <span className="nx-tell-track" style={{ "--zero": share(0) } as object} aria-hidden>
            <i data-look={b.look} style={{ insetInlineStart: share(b.low), inlineSize: `${((b.high - b.low) / wide) * 100}%` }} />
          </span>
          <b>{i > 0 && i < last && b.qty > 0 ? "+ " : ""}{i > 0 && i < last && b.qty < 0 ? `− ${quantity(-b.qty)}` : quantity(b.qty)}</b>
        </li>
      ))}
    </ul>
  );
}

const inked = (look: Share["look"]) => (typeof look === "string" ? { "data-look": look } : { "data-part": look.part });
/** One bar of parts, and under it what each colour is. */
function Shares({ label, of }: NonNullable<Told["shares"]>[number]) {
  const some = of.filter((s) => s.qty > 0);
  return (
    <div className="nx-tell-shares">
      {label && <span>{label}</span>}
      {some.length > 0 && <span className="nx-tell-bar" aria-hidden>{some.map((s) => <i key={s.label} {...inked(s.look)} style={{ flexGrow: s.qty }} />)}</span>}
      <ul>{of.map((s) => <li key={s.label}><i {...inked(s.look)} aria-hidden /><span>{s.label}</span><b>{quantity(s.qty)}</b></li>)}</ul>
    </div>
  );
}

const [W, H, SIDE, HEAD, FOOT] = [312, 92, 16, 12, 26];
/** The balance month by month: what is over the line of zero is there, what is under it is missing. */
function Line({ label, months, values, at }: NonNullable<Told["months"]>) {
  const { format } = useHadi();
  const known = values.filter((v) => v !== null);
  if (known.length < 2) return null;
  const [low, high] = [Math.min(0, ...known), Math.max(0, ...known)];
  const x = (i: number) => SIDE + (i * (W - 2 * SIDE)) / Math.max(1, values.length - 1);
  const y = (v: number) => HEAD + ((high - v) / (high - low || 1)) * (H - HEAD - FOOT);
  // What is not known is a gap in the line, and never 0.
  const runs = values.reduce<number[][]>((all, v, i) => (v === null ? [...all, []] : [...all.slice(0, -1), [...all.at(-1)!, i]]), [[]]).filter((r) => r.length);
  const path = (r: number[]) => r.map((i, k) => `${k ? "L" : "M"}${x(i)} ${y(values[i]!)}`).join("");
  const mark = at ?? values.indexOf(Math.min(...known));
  const here = values[mark];
  const every = Math.ceil(values.length / 6);
  return (
    <figure className="nx-tell-line">
      <figcaption>{label}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: ${months.map((m, i) => `${format.monthShort(m)} ${quantity(values[i])}`).join(", ")}`}>
        <defs>
          <clipPath id="nx-tell-over"><rect width={W} height={y(0)} /></clipPath>
          <clipPath id="nx-tell-under"><rect y={y(0)} width={W} height={H - y(0)} /></clipPath>
        </defs>
        {(["over", "under"] as const).map((side) => (
          <g key={side} clipPath={`url(#nx-tell-${side})`} data-look={side === "over" ? "good" : "less"}>
            {runs.map((r) => <path key={r[0]} className="nx-tell-area" d={`${path(r)}L${x(r.at(-1)!)} ${y(0)}L${x(r[0]!)} ${y(0)}Z`} />)}
            {runs.map((r) => <path key={r[0]} className="nx-tell-stroke" d={path(r)} />)}
          </g>
        ))}
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} />
        {here != null && (
          <>
            <circle cx={x(mark)} cy={y(here)} r={4.5} data-look={here < 0 ? "less" : "good"} />
            <text className="nx-tell-here" x={Math.min(W - 30, Math.max(30, x(mark)))} y={y(here) - 9 < 11 || (here < 0 && y(here) - y(0) < 22) ? y(here) + 17 : y(here) - 9} textAnchor="middle">{inList(here)}</text>
          </>
        )}
        {months.map((m, i) => (i % every === 0 || i === mark) && !(i !== mark && Math.abs(i - mark) < every) && <text key={m} x={x(i)} y={H - 2} textAnchor="middle" data-here={i === mark || undefined}>{format.monthShort(m)}</text>)}
      </svg>
    </figure>
  );
}

/** The states of page 12 side by side, and the one it is in. */
const Scale = ({ steps, at }: NonNullable<Told["scale"]>) => (
  <div className="nx-tell-scale" aria-hidden>
    <ol>{steps.map((s, i) => <li key={s.label} data-look={s.look} data-on={i === at || undefined}><i /></li>)}</ol>
    <p><small>{steps[0]!.label}</small><small>{steps.at(-1)!.label}</small></p>
  </div>
);

/** The Start of an order and the day it can start, on one line. Between them stands how long it waits. */
function Days({ files, start, ready, late }: NonNullable<Told["days"]>) {
  const { format } = useHadi();
  const look = late ? "unsure" : "good";
  const all = [files, start, ready].toSorted();
  const wide = daysBetween(all[0]!, all[2]!) || 1;
  const at = (day: string) => (daysBetween(all[0]!, day) / wide) * 100;
  const [low, high] = [Math.min(at(start), at(ready)), Math.max(at(start), at(ready))];
  return (
    <div className="nx-tell-days">
      <span className="nx-tell-way" aria-hidden>
        <i className="nx-tell-between" data-look={look} style={{ insetInlineStart: `${low}%`, inlineSize: `${high - low}%` }} />
        <i className="nx-tell-dot" style={{ insetInlineStart: `${at(files)}%` }} />
        <i className="nx-tell-dot" data-look="rest" style={{ insetInlineStart: `${at(start)}%` }} />
        <i className="nx-tell-dot" data-look={look} style={{ insetInlineStart: `${at(ready)}%` }} />
      </span>
      <ul>
        <li><i data-look="rest" aria-hidden /><span>Start</span><b>{format.date(start)}</b></li>
        <li><i data-look={look} aria-hidden /><span>Can start</span><b>{format.date(ready)}{!!late && `, ${format.count(late, DAYS)} late`}</b></li>
      </ul>
    </div>
  );
}
