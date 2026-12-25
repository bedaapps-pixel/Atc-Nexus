/** The story of a page, on the page itself: four parts, each with the figures as they are now, and the last with the ways to what is decided. */
import { Button, IconButton, useHadi, type Format } from "hadi-ui";
import { ArrowRight, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { to } from "./addresses";
import { board, type Board, type Who } from "./api/board";
import { orders, type Orders } from "./api/orders";
import { answersOf, count, freedBy, nameOf, PARTS, partOf, type Part } from "./board";
import { useAnswer, useView } from "./hooks";
import { Lit } from "./Lit";
import { Core } from "./Models";
import { monthsIn, type Months } from "./range";
import { chapters } from "./story-of";
import { To } from "./parts";
import { ORDERS } from "./words";
import { VIEWS } from "./words/orders";
import { PART } from "./words/overview";
import { BEATS, ORDERS_STORY as SAYS, STORY, type Beat } from "./words/story";
import "./story.css";

export interface StoryProps {
  revision: number;
  /** The months a plan opens with. */
  months: number;
  onDone: () => void;
}
interface Told {
  lit: string[];
  far?: boolean;
  title: string;
  text: string;
  drawn?: ReactNode;
}
type Tale = Record<Beat, Told>;

const ORDER = Object.keys(BEATS) as Beat[];

export function StoryCard({ revision, months: usual, onDone }: StoryProps) {
  const { format } = useHadi();
  const go = useNavigate();
  const { pathname } = useLocation();
  const months = monthsIn(useView().get, usual);
  const answer = useAnswer(`${revision} ${months}`, () => Promise.all([board(revision, months), orders(revision, months)]), () => undefined);
  const [n, setN] = useState(0);
  const next = useRef<HTMLButtonElement>(null);
  const beat = ORDER[n]!;
  const last = n === ORDER.length - 1;
  const all = chapters();
  const at = all.findIndex((c) => c.href === pathname);
  const after = all[at + 1];
  const tale = answer.data && ofOrders(...answer.data, months, format);
  const told = tale?.[beat] ?? { lit: [], title: answer.error ? STORY.failed : STORY.busy, text: "" };
  const turn = (by: number) => setN(Math.max(0, Math.min(ORDER.length - 1, n + by)));

  useEffect(() => next.current?.focus(), [n]);
  return (
    <Lit className="nx-story" step={beat} lit={told.lit} far={told.far} labelledBy="nx-story-title" describedBy="nx-story-text" onEnd={onDone} onKey={turn}>
      <div className="nx-story-head">
        <Core />
        <span className="hd-note">{STORY.chapter(at + 1, all.length, all[at]?.page ?? "")}</span>
        <IconButton variant="quiet" label={STORY.close} icon={<X />} onClick={onDone} />
      </div>
      <ol className="nx-story-beats" aria-label={STORY.parts}>
        {ORDER.map((b, i) => <li key={b}><button type="button" aria-current={i === n ? "step" : undefined} data-on={i <= n || undefined} onClick={() => setN(i)}>{BEATS[b]}</button></li>)}
      </ol>
      <div className="nx-story-told" aria-live="polite">
        <h2 id="nx-story-title">{told.title}</h2>
        <p id="nx-story-text">{told.text}</p>
      </div>
      {/* The ways out of the story lead to other pages: it ends with them. */}
      <div onClick={(e) => { if ((e.target as Element).closest("a")) onDone(); }}>{told.drawn}</div>
      <div className="nx-tour-foot">
        {n > 0 && <Button variant="quiet" className="nx-tour-skip" onClick={() => turn(-1)}>{STORY.back}</Button>}
        {!last ? <Button ref={next} variant="main" onClick={() => turn(1)}>{STORY.next}</Button>
          : after ? <Button ref={next} variant="main" onClick={() => { onDone(); void go(after.href); }}>{STORY.on(after.page)}</Button>
          : <Button ref={next} variant="main" onClick={onDone}>{STORY.done}</Button>}
      </div>
    </Lit>
  );
}

// ------------------------------------------------------------------ the drawings

const Strip = ({ parts, says }: { parts: { part: Part; n: number; label: string }[]; says: (n: number) => string }) => (
  <div className="nx-story-strip">
    <span className="nx-stack" aria-hidden>{parts.map((p) => <i key={p.part} data-part={p.part} style={{ flexGrow: p.n }} />)}</span>
    <ul className="nx-key">{parts.map((p) => <li key={p.part} data-part={p.part}><i aria-hidden />{p.label} <b>{says(p.n)}</b></li>)}</ul>
  </div>
);
interface Row {
  id: string;
  label: string;
  why?: string;
  n: number;
  /** Of `n`, in green: what it frees. */
  free?: number;
  part?: Part;
  says: string;
}
const Rows = ({ rows, most, figure }: { rows: Row[]; most: number; figure: (n: number) => string }) => (
  <ul className="nx-story-rows">
    {rows.map((r) => (
      <li key={r.id} data-part={r.part}>
        <span className="hd-sr">{r.says}</span>
        <span aria-hidden><span className="hd-clip" title={r.label}>{r.label}</span>{r.why && <small>{r.why}</small>}</span>
        <b aria-hidden>{figure(r.free ?? r.n)}{r.free !== undefined && <small> / {figure(r.n)}</small>}</b>
        <span className="nx-story-bar" aria-hidden><i style={{ inlineSize: `${(r.n / most) * 100}%` }} />{!!r.free && <i data-free style={{ inlineSize: `${(r.free / most) * 100}%` }} />}</span>
      </li>
    ))}
  </ul>
);
interface Way {
  id: string;
  part: Part;
  n: number;
  says: string;
  why: string;
  href: string;
}
const Ways = ({ ways, figure }: { ways: Way[]; figure: (n: number) => string }) => (
  <ul className="nx-story-ways">
    {ways.map((w) => (
      <li key={w.id} data-part={w.part}>
        <To href={w.href}><b>{figure(w.n)}</b><span><strong>{w.says}</strong><small>{w.why}</small></span><ArrowRight aria-hidden /></To>
      </li>
    ))}
  </ul>
);

// ------------------------------------------------------------------ MO Readiness

const HELD: Part[] = ["short", "late", "confirm", "fix"];
/** The tab of a state in the bar of the page. */
const tabOf = (id: string) => `.nx-views [role="tab"]:nth-child(${VIEWS.findIndex((v) => v.id === id) + 1})`;

function ofOrders(b: Board, { rows: list }: Orders, months: Months, format: Format): Tale {
  const rows = b.orders.n.map((_, i) => i);
  const says = (n: number) => format.count(n, ORDERS);
  const figure = (n: number) => format.number(n);
  const parts = Object.fromEntries(PARTS.map((p) => [p, count(rows, (i) => partOf(b, i) === p)])) as Record<Part, number>;

  const held = HELD.filter((p) => parts[p]).sort((x, y) => parts[y] - parts[x]);
  const holds = held.reduce((sum, p) => sum + parts[p], 0);
  const worst = held[0];

  const answers = answersOf(b, rows);
  const first = answers[0];
  const three = freedBy(b, rows, new Set(answers.slice(0, 3).map((a) => a.at))).length;
  const called = (who: Who) => (who.material ? SAYS.means.buyName(who.material.code) : nameOf(who));

  /** Its delivery has a day, and that day is too late. */
  const dated = (who: Who) => !who.kinds.includes("confirm");
  const [come, old] = [list.filter((r) => r.status === "ready" && r.passed !== null).length, list.filter((r) => r.old).length];
  const { decide, means, now, asks } = SAYS;
  const ways: Way[] = [
    { id: "start", part: "ready", n: come, ...decide.start(come), href: to.orders({ view: "ready", start: "come", months }) },
    ...(first?.frees
      ? [first.who.material
        ? { id: "buy", part: "short" as Part, n: first.frees, ...decide.buy(first.who.material.code), href: first.who.material.here ? to.procurement({ view: "material", action: "purchase", months, q: first.who.material.code }) : to.material(first.who.material, months) }
        : { id: "ask", part: (dated(first.who) ? "late" : "confirm") as Part, n: first.frees, ...decide.ask(nameOf(first.who), dated(first.who)), href: to.supplier(first.who.key, months) }]
      : []),
    { id: "short", part: "short", n: parts.short, ...decide.short(), href: to.procurement({ view: "material", action: "purchase", months }) },
    { id: "old", part: "none", n: old, ...decide.old(old), href: to.orders({ view: "all", start: "old", months }) },
    { id: "fix", part: "fix", n: parts.fix, ...decide.fix(figure(parts.fix + parts.confirm)), href: to.orders({ view: "data", months }) },
  ].filter((w) => w.n) as Way[];

  return {
    asks: {
      lit: [".nx-views"],
      title: parts.ready ? asks.title(figure(parts.ready), says(rows.length)) : asks.none(says(rows.length)),
      text: asks.text(holds, figure(holds)) + (parts.covered ? asks.after(parts.covered, figure(parts.covered)) : ""),
      drawn: rows.length > 0 && <Strip says={figure} parts={PARTS.filter((p) => parts[p]).map((part) => ({ part, n: parts[part], label: HELD.includes(part) ? now.label(part) : PART[part].label }))} />,
    },
    now: {
      lit: [worst ? tabOf(worst === "confirm" || worst === "fix" ? "data" : worst) : ".nx-views"],
      title: worst ? now.title[worst](says(parts[worst]), parts[worst]) : now.none,
      text: worst ? now.text(says(holds)) : now.noneText,
      drawn: worst && <Rows figure={figure} most={parts[worst]} rows={held.map((p) => ({ id: p, part: p, n: parts[p], label: now.label(p), why: now.why[p], says: `${now.label(p)}: ${says(parts[p])}. ${now.why[p]}` }))} />,
    },
    means: {
      lit: ['.nx-list th:has([aria-label="Filter: What holds it"])', ".nx-list"],
      title: !first ? means.none : !first.frees ? means.many : first.who.material ? means.buy(first.who.material.code, says(first.frees)) : means.title(nameOf(first.who), says(first.frees)),
      text: !first ? means.noneText : !first.frees ? means.manyText : `${means.text}${answers.length > 2 ? ` ${means.three(says(three))}` : ""}`,
      drawn: first && <Rows figure={figure} most={Math.max(...answers.slice(0, 5).map((a) => a.holds))} rows={answers.slice(0, 5).map((a) => ({ id: a.who.key, n: a.holds, free: a.frees, label: called(a.who), says: means.row(called(a.who), figure(a.frees), figure(a.holds)) }))} />,
    },
    decide: {
      lit: [],
      title: ways.length ? decide.title(ways.length) : decide.none,
      text: ways.length ? decide.text : "",
      drawn: <>{ways.length > 0 && <Ways figure={figure} ways={ways} />}<p className="hd-note">{SAYS.next}</p></>,
    },
  };
}
