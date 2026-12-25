import { Badge, Button, Empty, Failed, Loading, SearchInput, useHadi, useMedia, type Column } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useEffect, useEffectEvent, useId, useMemo, useState } from "react";
import { to } from "../addresses";
import type { ApiError } from "../api/call";
import { keyOf } from "../api/materials";
import { materialPlans, plansExcel, plansOf, waitsIn, type Plans, type PlansRow } from "../api/plans";
import { dims, useAnswer, useList, useLoad, useView, useWhileSeen } from "../hooks";
import { Bar, List, monthsOf, Named, Period, To, Top, useExcel, Views, type PageProps } from "../parts";
import { lasts, MOVES, moveOf, namesOf, stepsOf, type Move, type Step } from "../plans";
import { hour } from "../moment";
import { SidePanel, withSteps } from "../Panel";
import { Plot } from "../Plot";
import { inList, quantity } from "../quantity";
import { finder } from "../search";
import { among, either, partsOf } from "../several";
import { shown, ticked, ticksIn, unticked } from "../table";
import { MATERIALS, NO_FILTERS } from "../words";
import { EMPTY, HEADS, LASTS, MOVE, NOTE, PANEL, STRIP, TABS } from "../words/plans";
import { PlanSteps, StepsKey, Than } from "./PlanSteps";
import { Among, ShortagesOf } from "./ShortagesOf";

/** Long enough to read the figure of one plan before the next one comes. */
const PACE = 1600;

/** The shortages of each plan that is kept, against the one before it (T142). The slider chooses the plan, and the list is that of the chosen one. */
export function EarlierPlans({ plan, active, user, onStop }: PageProps) {
  const { format } = useHadi();
  const view = useView();
  const { get, set, typed, type } = view;
  const excel = useExcel(onStop);
  const phone = useMedia("(max-width: 640px)");
  const months = monthsOf(get("months"), plan);
  const [text, category] = [get("q"), get("category")];
  const wanted = Object.hasOwn(MOVE, get("moved")) ? (get("moved") as Move) : "";
  const answer = useAnswer(`${plan.revision} ${months}`, () => plansOf(plan.revision, months), onStop);
  const { data } = answer;
  const last = (data?.plans.length ?? 1) - 1;
  const said = data?.plans.findIndex((p) => p.publishedAt === get("plan")) ?? -1;
  const at = said < 0 ? last : said;
  // The orders of a plan are still judged with the list of excluded materials of now.
  useWhileSeen(() => { if (!answer.busy) answer.again(); }, data && waitsIn(data) ? 30_000 : null);

  const steps = useMemo(() => (data ? stepsOf(data) : []), [data]);
  /** What the filters leave, with what the most orders wait for on top. */
  const found = useMemo(() => {
    const has = finder(text);
    return (data?.rows ?? []).filter(has).sort((a, b) => (b.orders[at] ?? 0) - (a.orders[at] ?? 0) || a.code.localeCompare(b.code) || a.uom.localeCompare(b.uom));
  }, [data, text, at]);
  const fits = useMemo(() => { const inCategory = among(category); return found.filter((r) => inCategory(r.category)); }, [found, category]);
  const of = useMemo(() => {
    const by: Record<Move | "", PlansRow[]> = { "": fits.filter((r) => r.shortage[at]), new: [], worse: [], same: [], better: [], solved: [], open: [], unknown: [] };
    for (const r of fits) {
      const move = moveOf(r, at);
      if (move) by[move].push(r);
    }
    return by;
  }, [fits, at]);
  /** Those that this plan has at all, whatever is searched for. */
  const moves = useMemo(() => [...(at ? MOVES : []), ...(["open", "unknown"] as const).filter((m) => (at || m === "unknown") && data?.rows.some((r) => moveOf(r, at) === m))], [data, at]);
  // The oldest plan has no plan before it, and another one nothing that is not known: what was chosen counts again where it is there.
  const tab = wanted && (!data || moves.includes(wanted)) ? wanted : "";
  const list = useList("plans", plan.revision, JSON.stringify([months, text, category, tab, at]));
  const rows = of[tab];
  const columns = useMemo(() => (data ? columnsOf(data, at, phone, namesOf(data.plans, format.dateShort, hour)) : []), [data, at, phone, format]);
  const goTo = (i: number) => set({ plan: i === last ? null : (data?.plans[i]?.publishedAt ?? null) });

  const day = data && namesOf(data.plans, format.date, hour)[at]!;
  const shows = [day && STRIP.of(day), tab ? MOVE[tab].label : TABS.all, category && `Category ${either(partsOf(category))}`, text && `“${text}”`, ...ticked(columns, list.state, format.date)].filter(Boolean).join(", ");
  const write = () => {
    const now = shown(rows, columns, list.state).rows;
    excel.write(now.length, MATERIALS, () => plansExcel(plan.revision, months, now.map((r) => [r.code, r.uom]), shows));
  };
  const period = <Period months={months} plan={plan} onChange={(m) => set({ months: m })} />;
  const filters = (
    <>
      <SearchInput label="Search the materials" placeholder="Code, name, category" value={typed} onChange={type} />
      <Among label="Category" several="categories" all="All categories" value={category} of={(data?.rows ?? []).map((r) => r.category)} many={(v) => { const inCategory = among(v); return found.filter((r) => inCategory(r.category) && (tab ? moveOf(r, at) === tab : r.shortage[at])).length; }} onChange={(v) => set({ category: v })} />
    </>
  );
  const clear = () => set({ q: null, category: null });
  const off = { on: [text, category].filter(Boolean).length + ticksIn(list.state), onClear: () => { clear(); list.onState(unticked(list.state)); } };
  const alone = data?.plans.length === 1;
  const opened = view.open ? data?.rows.find((r) => keyOf(r) === view.open) : undefined;
  return (
    <DataPage
      title="Shortage Analysis"
      strip={
        <>
          <Top title="Shortage Analysis" views={<><ShortagesOf />{period}</>} filters={filters} shows={shows} months={months} on={[text, category].filter(Boolean).length} clear={off} plan={plan} active={active} mayPublish={user.mayPublish} fault={excel.fault} />
          {data && !alone && data.rows.length > 0 && <Strip data={data} steps={steps} at={at} onAt={goTo} small={phone} />}
        </>
      }
      table={
        data && (alone || !data.rows.length) ? (
          <div className="nx-scroll"><Empty title={alone ? EMPTY.first : EMPTY.none}>{alone && EMPTY.firstMeans}</Empty></div>
        ) : (
          <div className="nx-tight">
            <List
              list={list}
              answer={answer}
              failed="The earlier plans could not be read"
              mayPublish={user.mayPublish}
              plain
              label={`Shortages, ${tab ? MOVE[tab].label : TABS.all}`}
              toolbar={
                <>
                  <Views label={HEADS.state} value={tab || "all"} onChange={(v) => set({ moved: v === "all" ? null : v })} tabs={[{ value: "all", label: TABS.all, count: data ? of[""].length : null }, ...moves.map((m) => ({ value: m, label: MOVE[m].label, count: of[m].length }))]} />
                  <Bar clear={off}>{filters}</Bar>
                </>
              }
              columns={columns}
              rows={rows}
              rowKey={keyOf}
              excel={{ onWrite: write, busy: excel.busy }}
              leads={to.short}
              noun={MATERIALS}
              onOpen={(r) => view.show(keyOf(r))}
              note={data && NOTE(months, data.plans.length)}
              empty={text || category ? <Empty title="No material fits" action={<Button onClick={clear}>{NO_FILTERS}</Button>} /> : <Empty title={EMPTY.here(tab ? MOVE[tab].label : TABS.all)} />}
            />
          </div>
        )
      }
      panel={withSteps(
        opened && data && <OverPlans key={`${data.revision} ${view.open}`} of={opened} data={data} months={months} at={at} onAt={goTo} onStop={onStop} onClose={view.close} />,
        view.open,
        () => shown(rows, columns, list.state).rows.map(keyOf),
        (key) => view.show(key),
      )}
    />
  );
}

interface StripProps {
  data: Plans;
  steps: Step[];
  at: number;
  onAt: (at: number) => void;
  small: boolean;
}
/** What the chosen plan says, and the plans beside each other with the slider under them. */
function Strip({ data: { plans }, steps, at: there, onAt, small }: StripProps) {
  const { format } = useHadi();
  // The address, and the list with it, follow a moment later. The slider and its figures do not wait for them, so that quick steps all count.
  const [held, setHeld] = useState<number | null>(null);
  if (held === there) setHeld(null);
  const at = held ?? there;
  const move = (i: number) => {
    setHeld(i);
    onAt(i);
  };
  const id = useId();
  const [plays, setPlays] = useState(false);
  const last = plans.length - 1;
  const next = useEffectEvent(() => {
    if (at < last) move(at + 1);
    if (at + 1 >= last) setPlays(false);
  });
  useEffect(() => {
    if (!plays) return;
    const timer = setInterval(() => next(), PACE);
    return () => clearInterval(timer);
  }, [plays]);
  const go = (i: number) => {
    setPlays(false);
    move(i);
  };
  const play = () => {
    if (!plays && at === last) move(0);
    setPlays(!plays);
  };
  const now = plans[at]!;
  const [first, end] = [plans[0]!.short, plans[last]!.short];
  const n = format.number;
  return (
    <section className="nx-strip" aria-labelledby={id}>
      <div className="nx-strip-says">
        <p className="hd-note">{STRIP.of(namesOf(plans, format.date, hour)[at]!)}{at === last && `, ${STRIP.inUse}`}</p>
        <h2 id={id} aria-live={plays ? "off" : "polite"}><strong>{n(now.short)}</strong> {STRIP.short(now.short === 1)}</h2>
        <Than plans={plans} at={at} />
        <p className="hd-note">{[now.orders && STRIP.orders(n(now.orders.short), n(now.orders.all)), now.unknown > 0 && STRIP.unknown(n(now.unknown), now.unknown === 1)].filter(Boolean).map((x) => `${x}.`).join(" ")}</p>
      </div>
      <div className="nx-strip-plans">
        <header>
          <b data-tone={end > first ? "danger" : end < first ? "success" : undefined}>{STRIP.trend(first, end, plans.length, n)}</b>
          <StepsKey />
          <span className="hd-end">
            <Button variant="quiet" icon={<ChevronLeft />} aria-label={STRIP.earlier} title={STRIP.earlier} disabled={!at} onClick={() => go(at - 1)} />
            <Button variant="quiet" icon={plays ? <Pause /> : <Play />} onClick={play}>{plays ? STRIP.pause : STRIP.play}</Button>
            <Button variant="quiet" icon={<ChevronRight />} aria-label={STRIP.later} title={STRIP.later} disabled={at === last} onClick={() => go(at + 1)} />
          </span>
        </header>
        <PlanSteps plans={plans} steps={steps} at={at} onAt={go} height={small ? 150 : 164} />
      </div>
    </section>
  );
}

/** A figure of the row in each plan as a small bar, the chosen plan marked. What is not known is a gap. */
function Small({ of, at }: { of: (number | null)[]; at: number }) {
  const most = Math.max(...of.map((q) => q ?? 0)) || 1;
  const [w, h] = [11, 24];
  return (
    <svg className="nx-small-bars" width={of.length * w} height={h} aria-hidden>
      {of.map((q, i) => (q === null ? <text key={i} x={i * w + 4} y={h - 2} textAnchor="middle">?</text> : <rect key={i} data-at={i === at || undefined} data-none={!q || undefined} x={i * w} width={w - 3} y={q ? h - Math.max(3, (q / most) * h) : h - 1.5} height={q ? Math.max(3, (q / most) * h) : 1.5} rx={q ? 1.5 : 0} />))}
    </svg>
  );
}

function columnsOf({ plans }: Plans, at: number, phone: boolean, days: string[]): Column<PlansRow>[] {
  const last = plans.length - 1;
  const amount = { kind: "number", filterable: false } as const;
  const change = (r: PlansRow) => (at && r.shortage[at] !== null && r.shortage[at - 1] !== null ? Number((r.shortage[at]! - r.shortage[at - 1]!).toFixed(6)) : null);
  const move: Column<PlansRow> = { id: "move", header: HEADS.state, value: (r) => { const m = moveOf(r, at); return m && MOVE[m].label; }, cell: (r) => { const m = moveOf(r, at); return m && <span title={MOVE[m].means}><Badge tone={MOVE[m].tone}>{MOVE[m].label}</Badge></span>; }, width: 112, filterable: false };
  const small: Column<PlansRow> = { id: "all", header: HEADS.all, value: () => null, cell: (r) => <><Small of={r.shortage} at={at} /><span className="hd-sr">{r.shortage.map((q, i) => `${days[i]}: ${quantity(q)}`).join(", ")}</span></>, width: Math.max(96, plans.length * 11 + 22), filterable: false, sortable: false };
  return [
    { id: "code", header: "Code", value: (r) => r.code, cell: (r) => <Named code={r.code} under={phone ? r.uom : undefined} />, width: phone ? 126 : 132, pinned: true, filterable: false },
    ...(phone && at ? [move] : []),
    { id: "name", header: "Description", value: (r) => r.name, cell: (r) => <span className="nx-two" title={r.name}><span className="nx-one">{r.name}</span><span className="nx-one hd-note">{r.uom}</span></span>, width: 210, filterable: false },
    { ...amount, id: "shortage", header: `${HEADS.shortage} ${days[at]}`, value: (r) => r.shortage[at], cell: (r) => <b data-tone={r.shortage[at] ? "danger" : undefined}>{inList(r.shortage[at])}</b>, width: 104 },
    ...(at
      ? [
          { ...amount, id: "before", header: `${HEADS.before}, ${days[at - 1]}`, value: (r: PlansRow) => r.shortage[at - 1], cell: (r: PlansRow) => inList(r.shortage[at - 1]), width: 110 },
          { ...amount, id: "change", header: HEADS.change, value: change, cell: (r: PlansRow) => { const q = change(r); return q === null ? "—" : q ? <span data-tone={q > 0 ? "danger" : "success"}>{q > 0 ? "+" : ""}{inList(q)}</span> : ""; }, width: 96 },
        ]
      : []),
    ...(at < last ? [{ ...amount, id: "now", header: HEADS.now, value: (r: PlansRow) => r.shortage[last], cell: (r: PlansRow) => (r.shortage[last] === 0 ? <span data-tone="success">{MOVE.solved.label}</span> : inList(r.shortage[last])), width: 104 }] : []),
    small,
    { ...amount, id: "lasts", header: HEADS.lasts, value: (r) => lasts(r, at) || null, cell: (r) => { const n = lasts(r, at); return n ? LASTS(n, n === at + 1) : ""; }, width: 118 },
    { ...amount, id: "orders", header: HEADS.orders, value: (r) => r.orders[at], cell: (r) => <b>{quantity(r.orders[at])}</b>, width: 96 },
    ...(phone || !at ? [] : [move]),
  ];
}

interface PanelProps {
  of: PlansRow;
  data: Plans;
  months: number;
  at: number;
  onAt: (at: number) => void;
  onStop: (e: ApiError) => void;
  onClose: () => void;
}
/** One material over the plans: what is missing, and out of what that came. */
function OverPlans({ of, data, months, at, onAt, onStop, onClose }: PanelProps) {
  const { format } = useHadi();
  const loaded = useLoad(`${data.revision} ${months} ${keyOf(of)}`, () => materialPlans(data.revision, months, of), onStop);
  const { data: found, error, busy, again } = loaded;
  const days = namesOf(data.plans, format.dateShort, hour);
  return (
    <SidePanel title={of.code} sub={of.name} onClose={onClose} panelKey={keyOf(of)}>
      <Plot title={PANEL.chart} labels={days} unit={of.uom} series={[{ name: HEADS.shortage, values: of.shortage, as: "bar", look: "less" }]} sees={at} onOpen={onAt} />
      {error && !busy ? (
        <Failed title="This material could not be read" onRetry={again}>{error.message}</Failed>
      ) : !found ? (
        <Loading rows={6} />
      ) : (
        <div className="hd-scroll nx-over-plans" tabIndex={0} role="region" aria-label={PANEL.why} data-old={dims(loaded) || undefined}>
          <table className="hd-table hd-table-auto">
            <thead><tr>{PANEL.heads.map((h, i) => <th key={h} scope="col" data-kind={i ? "number" : undefined}>{h}</th>)}</tr></thead>
            <tbody>
              {found.plans.map((p, i) => (
                <tr key={data.plans[i]!.publishedAt} aria-current={i === at || undefined}>
                  <th scope="row">{days[i]}</th>
                  {p ? [p.opening, p.demand, p.incoming, p.shortage, p.orders].map((q, k) => <td key={k} data-kind="number">{k === 3 ? <b data-tone={q ? "danger" : undefined}>{inList(q)}</b> : inList(q)}</td>) : <td colSpan={5} className="hd-note">{PANEL.notAsked}</td>}
                </tr>
              )).toReversed()}
            </tbody>
          </table>
        </div>
      )}
      <p><To href={to.short(of, months)}>{PANEL.open}</To></p>
    </SidePanel>
  );
}
