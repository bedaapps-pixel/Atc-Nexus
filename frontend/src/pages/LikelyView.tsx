/** “Likely late”: the deliveries still to come, held against how late their supplier usually is (the owner, 25 December 2026). */
import { Button, Empty, Popover, SearchInput, daysBetween, useHadi, useMedia, type Column } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { to } from "../addresses";
import { likely, likelyExcel, type Likely, type LikelyRow, type SupplierHabit } from "../api/likely";
import { useAnswer, useList, useView } from "../hooks";
import { Bar, List, To, Top, useExcel, type PageProps } from "../parts";
import { monthsAfter } from "../range";
import { wordsOf } from "../search";
import { isOn } from "../switches";
import { shown, ticked } from "../table";
import { DAYS, NO_FILTERS, ORDERS } from "../words";
import { HABITS, LIKELY, LINES, PLANS } from "../words/likely";

export function LikelyView({ plan, active, user, onStop, views }: PageProps & { /** The tabs of Procurement. */ views: ReactNode }) {
  const { format } = useHadi();
  const { get, set, typed, type } = useView();
  const phone = useMedia("(max-width: 640px)");
  const excel = useExcel(onStop);
  const list = useList("likely", plan.revision);
  const answer = useAnswer(`${plan.revision}`, () => likely(plan.revision), onStop);
  const { data } = answer;
  const text = get("q");
  const rows = useMemo(() => {
    const fits = wordsOf(text);
    return (data?.rows ?? []).filter((r) => fits(r.code, r.name, r.supplier, r.po, r.transfer));
  }, [data, text]);
  const time = useMemo(() => spanOf(active.cutoff, data?.rows ?? []), [active.cutoff, data]);
  const box = useRef<HTMLDivElement>(null);
  const axis = useHead(box, LIKELY.when);
  const usual = (days: number | null) => (days === null ? LIKELY.unknown : days > 0 ? LIKELY.late(format.count(days, DAYS)) : LIKELY.onDay);
  /** An order that starts after the months a plan opens with is looked for in all of them. */
  const every = monthsAfter(active.cutoff);
  const find = (o: { ref: string; start: string }) => to.order(o.ref, o.start >= (every[plan.defaultMonths] ?? "9") ? every.length : undefined);
  const plain = { filterable: false };
  const all: Column<LikelyRow>[] = [
    { id: "code", header: LIKELY.delivery, value: (r) => r.code, cell: (r) => <span className="nx-two"><span><To href={to.material(r)}>{r.code}</To> <span className="hd-muted">{r.po || r.transfer}</span></span><span className="hd-note nx-one" title={r.name}>{r.name}</span></span>, width: phone ? 132 : 184, pinned: true, ...plain },
    { id: "supplier", header: LIKELY.supplier, value: (r) => r.supplier, cell: (r) => <span className="nx-one" title={r.supplier}>{r.supplier}</span>, width: 128 },
    { id: "says", header: LIKELY.says, kind: "date", value: (r) => r.says, cell: (r) => <span className="nx-two"><span>{format.dateShort(r.says)}</span>{r.first !== r.says && <span className="hd-note">{LIKELY.first(format.dateShort(r.first))}</span>}</span>, width: phone ? 100 : 84, ...plain },
    { id: "usual", header: LIKELY.usually, value: (r) => r.usual, cell: (r) => <span className={r.usual === null ? "hd-muted" : undefined}>{usual(r.usual)}</span>, width: 104, ...plain },
    { id: "likely", header: LIKELY.likely, kind: "date", value: (r) => r.likely, cell: (r) => (r.likely ? <b>{format.dateShort(r.likely)}</b> : "—"), width: phone ? 100 : 84, ...plain },
    { id: "when", header: LIKELY.when, value: (r) => r.likely ?? r.says, cell: (r) => <Line of={r} time={time} />, width: 180, sortable: false, ...plain },
    { id: "risk", header: LIKELY.risk, kind: "number", value: (r) => r.risk?.length ?? null, cell: (r) => (r.risk?.length ? <AtRisk of={r} risk={r.risk} find={find} /> : r.risk ? 0 : "—"), width: 104, ...plain },
  ];
  // On a phone the answer stands beside the material, without moving the list.
  const columns = phone ? ["code", "risk", "likely", "says", "usual", "supplier"].map((id) => all.find((c) => c.id === id)!) : all;
  const known = data?.suppliers.some((s) => s.usual !== null);
  const says = [LIKELY.tab, text.trim() && `“${text.trim()}”`, ...ticked(columns, list.state, format.date)].filter(Boolean).join(", ");
  const write = () => {
    const now = answer.old ? [] : shown(rows, columns, list.state).rows.map((r) => r.n);
    excel.write(now.length, LINES, () => likelyExcel(plan.revision, now, says));
  };
  const filters = <SearchInput label={LIKELY.search} placeholder={LIKELY.searches} value={typed} onChange={type} />;
  return (
    <DataPage
      title="Procurement"
      strip={<Top title="Procurement" views={views} filters={filters} shows={says} on={text ? 1 : 0} plan={plan} active={active} mayPublish={user.mayPublish} excel={isOn("excel") ? { onWrite: write, busy: excel.busy } : undefined} fault={excel.fault} />}
      table={
        <div className="nx-likely" ref={box}>
          <section>
            {data && (
              <header>
                <h2>{known ? LIKELY.title(data.orders, format.count(data.orders, ORDERS)) : LIKELY.tooFew(format.count(data.needed, LINES))}</h2>
                <p className="hd-note">{LIKELY.guess}</p>
              </header>
            )}
            <List
              list={list}
              answer={answer}
              failed={LIKELY.failed}
              mayPublish={user.mayPublish}
              label={LIKELY.table}
              toolbar={<Bar>{filters}</Bar>}
              columns={columns}
              rows={rows}
              rowKey={(r) => String(r.n)}
              noun={LINES}
              empty={text ? <Empty title={LIKELY.fits} action={<Button onClick={() => set({ q: null })}>{NO_FILTERS}</Button>} /> : LIKELY.none}
              note={phone ? undefined : <Key />}
            />
            {axis && createPortal(<Months of={time} />, axis)}
          </section>
          {data && <Habits of={data} />}
        </div>
      }
    />
  );
}

// ------------------------------------------------------------------ the line of time

interface Span {
  from: string;
  /** Days. */
  long: number;
}
const LONGEST = 184; // days that a line of time shows: more of them, and a week is nothing any more
/** From the day of the files to the last day that a delivery says or likely comes by. */
function spanOf(from: string, rows: LikelyRow[]): Span {
  const last = rows.reduce((to, r) => Math.max(to, daysBetween(from, r.likely ?? r.says)), 28);
  return { from, long: Math.min(LONGEST, last + 4) };
}
/** Where a day stands, in percent. Null: outside of it. */
const placeOf = ({ from, long }: Span, day: string) => ((days) => (days < 0 || days > long ? null : (days / long) * 100))(daysBetween(from, day));
/** The first of each month in it. */
const firstsOf = (time: Span) => monthsAfter(time.from).flatMap((m) => ((at) => (at === null ? [] : [{ day: m, at }]))(placeOf(time, m)));
const at = (percent: number) => ({ insetInlineStart: `${percent}%` });

/** It says the same as the days beside it, so it is not read out. */
function Line({ of, time }: { of: LikelyRow; time: Span }) {
  const [says, comes, needs] = [placeOf(time, of.says), of.likely && placeOf(time, of.likely), placeOf(time, of.needs)];
  const end = of.likely && comes === null ? 100 : comes;
  return (
    <span className="nx-when" aria-hidden>
      {firstsOf(time).map((m) => <i key={m.day} className="nx-when-month" style={at(m.at)} />)}
      {says !== null && typeof end === "number" && end > says && <i className="nx-when-slip" style={{ ...at(says), inlineSize: `${end - says}%` }} />}
      {needs !== null && <i className="nx-when-needs" style={at(needs)} />}
      {says !== null && <i className="nx-when-says" style={at(says)} />}
      {typeof comes === "number" && comes !== says && <i className="nx-when-likely" style={at(comes)} />}
    </span>
  );
}
const Key = () => (
  <span className="nx-when-key">
    {(["says", "likely", "needs"] as const).map((k) => <span key={k}><i className={`nx-when-${k}`} aria-hidden />{LIKELY.key[k]}</span>)}
  </span>
);
/** The names of the months over the lines. Two that would touch: the later one is left out. */
function Months({ of }: { of: Span }) {
  const { format } = useHadi();
  const all = firstsOf(of);
  const step = Math.ceil(all.length / 5);
  return <>{all.filter((m, i) => i % step === 0 && m.at < 92).map((m) => <i key={m.day} style={at(m.at)}>{format.monthShort(m.day)}</i>)}</>;
}
/** The head of a column holds words alone in the library, so a place is made in it, again whenever it is drawn anew. */
function useHead(box: { current: HTMLElement | null }, words: string): HTMLElement | null {
  const [place, setPlace] = useState<HTMLElement | null>(null);
  useEffect(() => {
    let made: HTMLElement | null = null;
    const look = () => {
      const head = [...(box.current?.querySelectorAll("thead th") ?? [])].find((h) => h.textContent?.trim().startsWith(words));
      if (!head || made?.parentElement === head) return;
      made?.remove();
      made = document.createElement("span");
      made.className = "nx-when-axis";
      made.ariaHidden = "true";
      head.append(made);
      setPlace(made);
    };
    const seen = new MutationObserver(look);
    seen.observe(box.current!, { childList: true, subtree: true });
    queueMicrotask(look);
    return () => { seen.disconnect(); made?.remove(); };
  }, [box, words]);
  return place;
}

/** How many, and which: each opens its order. */
function AtRisk({ of, risk, find }: { of: LikelyRow; risk: NonNullable<LikelyRow["risk"]>; find: (order: { ref: string; start: string }) => string }) {
  const { format } = useHadi();
  const label = LIKELY.riskOf(format.count(risk.length, ORDERS), of.code);
  return (
    <Popover label={label} align="end" trigger={<button type="button" className="nx-risk" aria-label={label}>{format.number(risk.length)}</button>}>
      <ul className="nx-risks">
        {risk.map((o) => <li key={o.n}><To href={find(o)}>{o.ref}</To> <span className="hd-note">{LIKELY.starts(format.date(o.start))}</span></li>)}
      </ul>
    </Popover>
  );
}

// ------------------------------------------------------------------ the suppliers

const [LEAST, MOST] = [-15, 90]; // days late that the dots show. One beyond stands at the edge.
function Habits({ of }: { of: Likely }) {
  const { format } = useHadi();
  const days = of.suppliers.filter((s) => s.usual !== null).flatMap((s) => s.days);
  const [low, high] = [Math.max(LEAST, Math.min(-3, ...days)), Math.min(MOST, Math.max(14, ...days))];
  const place = (d: number) => ((Math.min(high, Math.max(low, d)) - low) / (high - low)) * 100;
  return (
    <section className="nx-habits">
      <header>
        <h2>{HABITS.title}</h2>
        <p className="hd-note">{of.suppliers.length ? HABITS.means : HABITS.none}</p>
      </header>
      <ul>
        {of.suppliers.map((s) => (
          <li key={s.supplier} data-few={s.usual === null || undefined}>
            <span className="nx-two"><b className="nx-one" title={s.supplier}>{s.supplier}</b>{s.usual !== null && <span className="hd-note">{format.count(s.days.length, LINES)}</span>}</span>
            {s.usual === null ? (
              <><span className="nx-few" aria-hidden><i style={{ inlineSize: `${(s.days.length / of.needed) * 100}%` }} /></span><span className="hd-note">{HABITS.of(format.number(s.days.length), format.number(of.needed))}</span></>
            ) : (
              <><Dots of={s} usual={s.usual} place={place} /><strong>{s.usual > 0 ? format.count(s.usual, DAYS) : LIKELY.onDay}</strong></>
            )}
          </li>
        ))}
      </ul>
      <footer className="hd-note">{HABITS.learned(format.count(of.plans, PLANS))}</footer>
    </section>
  );
}
/** Those that would lie on each other stand in three rows. */
function Dots({ of, usual, place }: { of: SupplierHabit; usual: number; place: (days: number) => number }) {
  const row = (i: number) => of.days.slice(0, i).filter((d) => Math.abs(place(d) - place(of.days[i]!)) < 3).length % 3;
  return (
    <span className="nx-dots" aria-hidden>
      <i className="nx-dots-day" style={at(place(0))} />
      {of.days.map((d, i) => <i key={i} data-late={d > 0 || undefined} style={{ ...at(place(d)), insetBlockStart: `${[50, 26, 74][row(i)]}%` }} />)}
      <i className="nx-dots-usual" style={at(place(usual))} />
    </span>
  );
}
