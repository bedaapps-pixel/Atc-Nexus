import { Badge, Button, Loading, Segmented, Select, Tooltip, useHadi, useMedia } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useId, useMemo, useState, type ReactNode } from "react";
import { to } from "../addresses";
import { buying as readBuying } from "../api/buying";
import { orders as readOrders, type OrderRow } from "../api/orders";
import { overview as readOverview, type Critical, type Overview } from "../api/overview";
import { useLoad, useView } from "../hooks";
import { To, Top, type PageProps } from "../parts";
import { inList } from "../quantity";
import { GROUP, NONE } from "../words";
import { ACTIONS, FIRST, TO_DO } from "../words/actions";
import { whence } from "../words/buying";
import { span, SPANS } from "../words/overview";
import { many, useWay } from "./bar";
import { answers, flowOf, freed, isFault, keysOf, lanesOf, partOf, PARTS, PLANS, type All, type Answer } from "./data";
import { Flow, type Behind } from "./Flow";
import { Morning } from "./Morning";
import { Horizon } from "./Horizon";

const ORDERS = { one: "order", other: "orders" };

export function OverviewView({ plan, active, user, onStop }: PageProps) {
  const view = useView();
  const way = useWay();
  const { format } = useHadi();
  const months = SPANS.find((m) => String(m) === view.get("months")) ?? plan.defaultMonths;
  const group = view.get("group");
  const read = useLoad(`dash ${plan.revision} ${months}`, async (): Promise<All> => {
    const [overview, buying, orders] = await Promise.all([readOverview(plan.revision, months, true), readBuying(plan.revision, months), readOrders(plan.revision, months)]);
    return { overview, buying, rows: orders.rows };
  }, onStop);
  const all = read.data;
  const rows = useMemo(() => (all?.rows ?? []).filter((r) => !group || (r.group || NONE) === group), [all, group]);
  const groups = [...new Set((all?.rows ?? []).map((r) => r.group || NONE))].sort((a, b) => Number(a === NONE) - Number(b === NONE) || a.localeCompare(b));
  return (
    <DataPage
      title="Overview"
      strip={
        <Top
          title="Overview"
          views={
            <>
              <Segmented label="Period" value={String(months)} onChange={(m) => view.set({ months: Number(m) === plan.defaultMonths ? null : m })} options={SPANS.map((m) => ({ value: String(m), label: span(m, format.month(active.cutoff).split(" ")[0]!) }))} />
              <Select className="nx-pick" aria-label="Product group" value={group} onChange={(e) => view.set({ group: e.target.value || null })} options={[{ value: "", label: GROUP.all }, ...groups.map((g) => ({ value: g, label: g === NONE ? GROUP.none : g }))]} />
            </>
          }
          plan={plan} active={active} mayPublish={user.mayPublish} months={months}
          excel={{ onWrite: () => undefined, busy: false }}
        />
      }
      table={!all ? <div className="nx-scroll"><Loading rows={12} /></div> : way === "answers" ? <ByAnswer key={months} all={all} rows={rows} cutoff={active.cutoff} months={months} /> : <ByWeek key={months} all={all} rows={rows} cutoff={active.cutoff} months={months} />}
    />
  );
}

interface Part { all: All; rows: OrderRow[]; cutoff: string; months: number }

// ------------------------------------------------------------------ 1. whose answer

function ByAnswer({ all, rows, cutoff, months }: Part) {
  const { format } = useHadi();
  const small = useMedia("(max-width: 900px)");
  const found = useMemo(() => answers(rows), [rows]);
  const flow = useMemo(() => flowOf(rows, cutoff, format), [rows, cutoff, format]);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [behind, setBehind] = useState<(Behind & { id: string }) | null>(null);
  const free = useMemo(() => freed(rows, ticked), [rows, ticked]);
  const now = rows.filter((r) => partOf(r) === "ready").length;
  const one = rows.filter((r) => r.alone).length;
  const best = found.slice(0, 3);
  const tick = (key: string) => { const next = new Set(ticked); if (!next.delete(key)) next.add(key); setTicked(next); };
  const n = (x: number) => x * many;
  return (
    <div className="nx-scroll db">
      <Morning />
      <Band all={all} rows={rows} now={now} more={free.length} months={months} />
      <div className="db-main">
        {!small && (
          <Flow
            flow={flow} times={many} freed={new Set(free.map((r) => r.n))} open={behind?.id ?? null}
            onOpen={(id, b) => setBehind(behind?.id === id ? null : { ...b, id })}
            title={one ? `${format.count(n(one), { one: "order waits", other: "orders wait" })} for one answer each. ${best[0]!.name} alone holds ${format.number(n(best[0]!.frees))} of them` : "No order waits for one answer alone"}
            note="A ribbon is as thick as it has orders. Press a name to see its orders. Each order stands once in every column."
          />
        )}
        {behind ? <List behind={behind} months={months} onBack={() => setBehind(null)} /> : <Answers found={found} rows={rows} ticked={ticked} free={free.length} onTick={tick} onNone={() => setTicked(new Set())} onBest={() => setTicked(new Set(best.map((a) => a.key)))} months={months} />}
      </div>
      <Below all={all} rows={rows} months={months} onGroup={setBehind} />
    </div>
  );
}

/** What page 17 asks for, in one line: the one large figure, then the others. */
function Band({ all, rows, now, more, months }: { all: All; rows: OrderRow[]; now: number; more: number; months: number }) {
  const { format } = useHadi();
  const { pairs, needed } = all.overview;
  // A product group chooses orders. What a material needs is always that of the whole plant, and the page says so.
  const [total, part] = [rows.length, rows.length !== all.rows.length];
  const plant = part ? " (whole plant)" : "";
  const n = (x: number) => format.number(x * many);
  const before = part ? Math.round((PLANS.at(-1)![1] * now) / 86) : PLANS.at(-1)![1];
  const cells: { id: string; name: string; n: number; says: string; href: string; tone: string }[] = [
    { id: "short", name: "Uncovered Shortage", n: rows.filter((r) => partOf(r) === "short").length, says: "orders, something is not ordered", href: to.orders({ view: "short", months }), tone: "short" },
    { id: "purchase", name: "Purchase required", n: pairs.purchase, says: `materials on no open delivery${plant}`, href: to.procurement({ view: "material", action: "purchase", months }), tone: "short" },
    { id: "late", name: "Late delivery", n: pairs.late, says: `materials past their day, orders need ${n(needed)}${plant}`, href: to.procurement({ view: "material", action: "late", months }), tone: "late" },
    { id: "expedite", name: "Expedite delivery", n: pairs.expedite, says: `materials come after a Start${plant}`, href: to.procurement({ view: "material", action: "expedite", months }), tone: "covered" },
    { id: "hold", name: "QC hold review", n: pairs.hold, says: `materials on hold could help${plant}`, href: to.procurement({ view: "material", action: "hold", months }), tone: "none" },
  ];
  return (
    <section className="db-band" aria-label="Where we stand">
      <div className="db-hero">
        <div>
          <h2>Ready Now</h2>
          <p><To href={to.orders({ view: "ready", months })}><strong>{n(now)}</strong></To><span>of {n(total)} orders</span></p>
          <p className="hd-note" aria-live="polite">{more ? <b className="db-more">{n(more)} more would wait for nothing else</b> : <>{now >= before ? `${n(now - before)} more` : `${n(before - now)} fewer`} than in the plan of {format.date(PLANS.at(-1)![0])}</>}</p>
        </div>
        <Trend now={now} />
      </div>
      <ul>{cells.map((c) => (
        <li key={c.id} data-state={c.tone}>
          <h2><i aria-hidden />{c.name}</h2>
          <To href={c.href}><strong>{n(c.n)}</strong></To>
          <span className="hd-note">{c.says}</span>
        </li>
      ))}</ul>
    </section>
  );
}
/** Ready Now in the plans that are kept. */
function Trend({ now }: { now: number }) {
  const { format } = useHadi();
  const v = [...PLANS.map(([day, n]) => ({ day, n: Math.round((n * now) / 86) })), { day: "2026-12-20", n: now }];
  const [w, h] = [190, 58];
  const [low, high] = [Math.min(...v.map((x) => x.n)) * 0.9, Math.max(...v.map((x) => x.n))];
  const x = (i: number) => 5 + (i / (v.length - 1)) * (w - 12);
  const y = (n: number) => h - 6 - ((n - low) / (high - low || 1)) * (h - 14);
  const line = v.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.n).toFixed(1)}`).join("");
  return (
    <figure className="db-trend">
      <svg viewBox={`0 0 ${w} ${h}`} width={w} role="img" aria-label={`Ready Now in the last ${v.length} plans: ${v.map((p) => p.n * many).join(", ")}`}>
        <path d={`${line}L${x(v.length - 1)} ${h}L${x(0)} ${h}Z`} data-area />
        <path d={line} />
        <circle cx={x(v.length - 1)} cy={y(now)} r={4.5} />
        {v.map((p, i) => <rect key={p.day} x={x(i) - 9} width={18} y={0} height={h} fill="transparent"><title>{`${format.date(p.day)}: ${p.n * many}`}</title></rect>)}
      </svg>
      <figcaption className="hd-note">The last {v.length} plans</figcaption>
    </figure>
  );
}

function Answers({ found, rows, ticked, free, onTick, onBest, onNone, months }: { found: Answer[]; rows: OrderRow[]; ticked: ReadonlySet<string>; free: number; onTick: (key: string) => void; onBest: () => void; onNone: () => void; months: number }) {
  const id = useId();
  const { format } = useHadi();
  const [every, setEvery] = useState(false);
  const shown = every ? found : found.slice(0, 9);
  const most = Math.max(1, ...found.map((a) => a.holds));
  const n = (x: number) => format.number(x * many);
  return (
    <section className="db-pane db-answers" aria-labelledby={id}>
      <header><h2 id={id}>What if they answered?</h2><span className="hd-end">{ticked.size ? <Button variant="quiet" onClick={onNone}>Clear</Button> : <Button onClick={onBest}>Tick the best three</Button>}</span></header>
      <p className="db-sum" data-on={ticked.size > 0 || undefined} aria-live="polite">
        {ticked.size ? <><strong>+{n(free)}</strong> <span>{format.count(ticked.size, { one: "answer", other: "answers" })} would free {format.count(free * many, ORDERS)}. Nothing else holds them</span></> : <span>Tick who might answer, and see which orders nothing else holds.</span>}
      </p>
      <ol>
        {shown.map((a) => {
          const on = ticked.has(a.key);
          const gain = on ? null : freed(rows, new Set([...ticked, a.key])).length - free;
          return (
            <li key={a.key} data-on={on || undefined}>
              <label>
                <input type="checkbox" checked={on} onChange={() => onTick(a.key)} />
                <span className="db-who"><b title={a.name}>{a.kind === "buy" ? `Buy ${a.name}` : a.name}</b><small title={a.ask}>{a.kind === "buy" ? a.ask : a.ask}</small></span>
                <span className="db-meter" aria-hidden><i style={{ inlineSize: `${(100 * a.holds) / most}%` }} /><i data-free style={{ inlineSize: `${(100 * a.frees) / most}%` }} /></span>
                <span className="db-gain">{gain === null ? "Ticked" : `+${n(gain)}`}<small>of {n(a.holds)}</small></span>
              </label>
              <Tooltip words={a.kind === "buy" ? "Open what to buy" : "Open the message to send"}><To href={a.kind === "buy" ? to.procurement({ view: "material", action: "purchase", months, q: a.name }) : to.supplier(a.key, months)}><span className="hd-sr">{a.name}: </span>{a.kind === "buy" ? "Buy" : "Ask"}</To></Tooltip>
            </li>
          );
        })}
      </ol>
      <footer className="hd-note">
        {found.length > 9 && <Button variant="quiet" onClick={() => setEvery(!every)}>{every ? "Show the first nine" : `Show all ${found.length}`}</Button>}
        <span>Green: orders that nothing else holds. The day they can start follows from the date that is given.</span>
      </footer>
    </section>
  );
}

/** The orders behind a figure of the page. */
function List({ behind, months, onBack }: { behind: Behind; months: number; onBack: () => void }) {
  const id = useId();
  const { format } = useHadi();
  const rows = behind.rows.toSorted((a, b) => (a.start ?? "9999").localeCompare(b.start ?? "9999"));
  return (
    <section className="db-pane db-list" aria-labelledby={id}>
      <header><h2 id={id}>{behind.title}</h2><span className="hd-note">{format.count(rows.length * many, ORDERS)}, the earliest Start first</span><span className="hd-end"><Button variant="quiet" onClick={onBack}>Close</Button></span></header>
      <ul>{rows.slice(0, 60).map((r) => <Row key={r.n} of={r} months={months} />)}</ul>
      <footer className="hd-note"><To href={to.orders({ view: "all", months })}>Open MO Readiness</To></footer>
    </section>
  );
}
function Row({ of: r, months }: { of: OrderRow; months: number }) {
  const { format } = useHadi();
  const part = partOf(r);
  const keys = keysOf(r);
  const first = r.held[0];
  return (
    <li data-state={part}>
      <i aria-hidden title={PARTS[part].label} />
      <span className="db-who"><To href={to.order(r.ref, months)}><b title={r.product}>{r.sec || r.ref}</b></To>{first ? <small>{r.sec && `${r.ref}. `}{first.kind === "start" ? "Its part starts later" : isFault(first) ? "Files to put right" : `Waits for ${first.kind === "buy" ? first.material : first.supplier || "a supplier not named"}${keys.length > 1 ? ` and ${keys.length - 1} more` : ""}`}</small> : <small>{r.sec && r.ref}</small>}</span>
      <span className="db-day">{r.start ? format.date(r.start) : "No Start"}</span>
    </li>
  );
}

// ------------------------------------------------------------------ what both pages stand on

function Below({ all, rows, months, onGroup }: { all: All; rows: OrderRow[]; months: number; onGroup: (b: Behind & { id: string }) => void }) {
  const { format } = useHadi();
  const ids = [useId(), useId(), useId()];
  const { critical, suppliers } = all.overview;
  const plant = rows.length !== all.rows.length ? ", whole plant" : "";
  const n = (x: number) => format.number(x * many);
  const names = [...new Set(rows.map((r) => r.group))].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b));
  const SHOW = 8;
  return (
    <div className="db-below">
      <section className="db-pane" aria-labelledby={ids[0]}>
        <header><h2 id={ids[0]}>Critical materials</h2><span className="hd-note">most affected orders first{plant}</span><span className="hd-end"><To href={to.shortages({ months })}>All {critical.count}</To></span></header>
        <div className="hd-scroll"><table className="hd-table hd-table-auto" aria-labelledby={ids[0]}>
          <thead><tr><th scope="col">Material</th><th scope="col">What to do</th><th scope="col" data-kind="number">Orders</th><th scope="col" data-kind="number">Needed by</th></tr></thead>
          <tbody>{critical.rows.slice(0, SHOW).map((m) => (
            <tr key={m.code}><th scope="row"><To href={to.short(m, months)}><span className="db-code" title={m.code}>{m.code}</span></To><small className="nx-one" title={m.name}>{m.name}</small></th><td><What of={m} /></td><td data-kind="number"><b>{n(m.orders)}</b></td><td data-kind="number">{format.date(m.first)}</td></tr>
          ))}</tbody>
        </table></div>
      </section>
      <section className="db-pane" aria-labelledby={ids[1]}>
        <header><h2 id={ids[1]}>Overdue suppliers</h2><span className="hd-note">most late lines first{plant}</span><span className="hd-end"><To href={to.procurement({ action: "late", months })}>All {suppliers.count}</To></span></header>
        <div className="hd-scroll"><table className="hd-table hd-table-auto" aria-labelledby={ids[1]}>
          <thead><tr><th scope="col">Supplier</th><th scope="col" data-kind="number">Late lines</th><th scope="col" data-kind="number">Oldest</th><th scope="col" data-kind="number" title="Orders that wait for his late lines">Orders</th></tr></thead>
          <tbody>{suppliers.rows.slice(0, SHOW).map((s) => (
            <tr key={s.key}><th scope="row"><To href={to.supplier(s.key, months)}><span className="db-code" title={s.supplier}>{s.key.startsWith("supplier:") ? s.supplier : `${s.supplier}, ${s.key.slice(s.key.indexOf(":") + 1)}`}</span></To><small>{whence(s.origin, s.country)}</small></th><td data-kind="number"><b>{n(s.lines)}</b></td><td data-kind="number">{s.oldest} days</td><td data-kind="number">{n(s.ordersForLate)}</td></tr>
          ))}</tbody>
        </table></div>
      </section>
      <section className="db-pane db-groups" aria-labelledby={ids[2]}>
        <header><h2 id={ids[2]}>Product groups</h2><span className="hd-note">where their orders stand</span></header>
        <ul>{names.map((g) => {
          const mine = rows.filter((r) => r.group === g);
          const ready = mine.filter((r) => partOf(r) === "ready");
          return (
            <li key={g}>
              <button type="button" onClick={() => onGroup({ id: `g:${g}`, title: g || GROUP.none, rows: mine })}>
                <span><b>{g || GROUP.none}</b><span>{n(ready.length)} of {n(mine.length)} ready</span></span>
                <span className="db-seg">{(Object.keys(PARTS) as (keyof typeof PARTS)[]).map((p) => { const k = mine.filter((r) => partOf(r) === p).length; return k > 0 && <i key={p} data-state={p} style={{ flexGrow: k }} title={`${PARTS[p].label}: ${k * many}`} />; })}</span>
              </button>
            </li>
          );
        })}</ul>
        <ul className="db-key">{(Object.keys(PARTS) as (keyof typeof PARTS)[]).map((p) => <li key={p} data-state={p}><i aria-hidden />{PARTS[p].label}</li>)}</ul>
      </section>
    </div>
  );
}
function What({ of }: { of: Critical }) {
  const [first, ...more] = of.actions.toSorted((a, b) => Number(a.qty === 0) - Number(b.qty === 0) || FIRST.indexOf(a.kind) - FIRST.indexOf(b.kind));
  if (!first) return null;
  return <><span className="nx-actions"><Badge tone={TO_DO[first.kind].tone}>{TO_DO[first.kind].label}</Badge>{more.length > 0 && <span className="nx-more hd-note">+{more.length}</span>}</span><small>{first.qty === null ? "See its data" : `${inList(first.qty)} ${of.uom}`}</small></>;
}

// ------------------------------------------------------------------ 2. week by week

function ByWeek({ all, rows, cutoff, months }: Part) {
  const { format } = useHadi();
  const id = useId();
  const lanes = useMemo(() => lanesOf(rows, cutoff, months, format), [rows, cutoff, months, format]);
  const [at, setAt] = useState(() => lanes.weeks.findIndex((w) => cutoff <= w.last));
  const [behind, setBehind] = useState<(Behind & { id: string }) | null>(null);
  const small = useMedia("(max-width: 900px)");
  const { weeks, due, able } = lanes;
  const worst = due.map((d, i) => d - able[i]!);
  const last = weeks.length - 1;
  const here = Math.min(at, last);
  return (
    <div className="nx-scroll db" data-way="weeks">
      <div className="db-main">
        <section className="db-pane db-weeks" aria-labelledby={id}>
          <header>
            <h2 id={id}>By {format.date(weeks[last]!.last)}, {format.number(due[last]! * many)} orders are due and {format.number(able[last]! * many)} have their material</h2>
            <span className="hd-note">{format.number(worst[0]! * many)} of them have been waiting since before {format.date(weeks[1]!.first)}</span>
          </header>
          <Horizon lanes={lanes} at={here} onAt={(i) => { setAt(i); setBehind(null); }} months={all.overview.months.orders} noStart={rows.filter((r) => !r.start).length} tight={small} />
        </section>
        {behind ? <List behind={behind} months={months} onBack={() => setBehind(null)} /> : <OneWeek lanes={lanes} at={here} months={months} onAll={(b) => setBehind({ ...b, id: "week" })} onAt={setAt} />}
      </div>
      <Below all={all} rows={rows} months={months} onGroup={setBehind} />
    </div>
  );
}
function OneWeek({ lanes, at, months, onAll, onAt }: { lanes: ReturnType<typeof lanesOf>; at: number; months: number; onAll: (b: Behind) => void; onAt: (i: number) => void }) {
  const id = useId();
  const { format } = useHadi();
  const week = lanes.weeks[at]!;
  const starts = lanes.starts[at]!;
  const held = starts.filter((r) => !["ready", "covered", "none"].includes(partOf(r)));
  const asked = answers(held).sort((a, b) => b.holds - a.holds || b.frees - a.frees);
  const block = (title: string, n: number, none: string, children: ReactNode) => <div className="db-block-of"><h3>{title}<b>{format.number(n)}</b></h3>{n ? children : <p className="hd-note">{none}</p>}</div>;
  return (
    <section className="db-pane db-week-of" aria-labelledby={id}>
      <header><h2 id={id}>{week.name}</h2><span className="hd-end"><Button variant="quiet" disabled={at === 0} onClick={() => onAt(at - 1)}>Earlier</Button><Button variant="quiet" disabled={at === lanes.weeks.length - 1} onClick={() => onAt(at + 1)}>Later</Button></span></header>
      {block("Start without all their material", held.length, starts.length ? `All ${starts.length} that start have it` : "No order starts", <><ul>{held.slice(0, 5).map((r) => <Row key={r.n} of={r} months={months} />)}</ul><Button variant="quiet" onClick={() => onAll({ title: `Start ${week.before ? week.name.toLowerCase() : `from ${week.name}`}`, rows: starts })}>{starts.length === held.length ? `See all ${starts.length}` : `See all ${starts.length} that start`}</Button></>)}
      {block("Who can free them", asked.length, held.length ? "The files have to be put right first" : "Nobody has to answer", <ul className="db-few">{asked.slice(0, 5).map((a) => <li key={a.key}><span className="db-who"><b title={a.name}>{a.kind === "buy" ? `Buy ${a.name}` : a.name}</b></span><span className="db-meter" aria-hidden><i style={{ inlineSize: `${(100 * a.holds) / held.length}%` }} /><i data-free style={{ inlineSize: `${(100 * a.frees) / held.length}%` }} /></span><span className="db-day">holds {a.holds} of {held.length}</span></li>)}</ul>)}
      {block("Deliveries that arrive", lanes.arrives[at]!.length, "No delivery has a day in this week", <ul className="db-plain">{lanes.arrives[at]!.map((d, i) => <li key={i}><b className="db-code">{d.code}</b><small>{d.from}</small></li>)}</ul>)}
      {block("Materials that stop being covered", lanes.falls[at]!.length, "None more than the week before", <ul className="db-plain">{lanes.falls[at]!.slice(0, 5).map((m) => <li key={m.code}><To href={to.short(m, months)}><span className="db-code">{m.code}</span></To><small className="nx-one">{m.name}</small></li>)}</ul>)}
    </section>
  );
}
export type { Overview };
export const Names = ACTIONS;
