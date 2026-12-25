import { ArrowLeftRight, Check } from "lucide-react";
import { Button, Empty, Failed, IconButton, Loading, Notice, Status, daysBetween, useHadi, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { Fragment, useId, useMemo, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { ofKey, to, type Thing as Kinds } from "../addresses";
import type { ApiError } from "../api/call";
import { buying, supplier, type Call, type Delivery, type SupplierDetail } from "../api/buying";
import { keyOf, material, materialPeriods, materials, type MaterialDetail, type MaterialHead, type MaterialPeriods, type Materials } from "../api/materials";
import { order, orders, type OrderDetail, type OrderRow } from "../api/orders";
import { nameOf } from "../board";
import { unknownIn } from "../order-map";
import { Chooser, type Choice } from "../Chooser";
import "../compare.css";
import { useAnswer, useLoad, useView, type Answered, type Loaded } from "../hooks";
import { firstHeld, Shares, useOrderChoices, useOrderRow } from "../order-parts";
import { outside, Period, To, ToOrder, Top, Up, Waits, Ways, type PageProps } from "../parts";
import { quantity, sumOf } from "../quantity";
import { asked, inAddress, monthsIn, type Months } from "../range";
import { bothAskFor, bothWaitFor, fact, freedBy, likeMaterial, likeOrder, likeSupplier, needBoth, share, type Fact, type Hint, type Said, type Side } from "../side-by-side";
import { CONDITION, DAYS, FAULT, LINE, NO_SEC, ORDERS, UNREAD } from "../words";
import { whence } from "../words/buying";
import { BOX, COMPARE_WORDS as SAYS, FACT, VERDICT } from "../words/compare";
import { REASON } from "../words/materials";
import { PAGE } from "../words/menu";
import { HELD, NO_DAY, STATE } from "../words/orders";
import { BalanceChart } from "./BalanceChart";
import { Entry, LeftOut } from "./OrderPanel";
import { OrdersThatWait } from "./SupplierPanel";

type Kind = Kinds["kind"];
const BACK: Record<Kind, { name: string; href: (months: Months) => string }> = {
  order: { name: PAGE.orders, href: (months) => to.orders({ months }) },
  material: { name: PAGE.materials, href: (months) => to.materials({ months }) },
  supplier: { name: PAGE.procurement, href: (months) => to.procurement({ months }) },
};

/** Two orders, two materials or two suppliers on one page (T130). Each kind has an address of its own, under the page of its kind. */
export function CompareView({ kind, plan, active, user, onStop }: PageProps & { kind: Kind }) {
  const view = useView();
  const months = monthsIn(view.get, plan.defaultMonths);
  const page = (body: ReactNode) => <div className="nx-scroll nx-vs-page" tabIndex={0} role="group" aria-label={SAYS.title}>{body}</div>;
  const frame: Shown["frame"] = ({ answers, listed, gone, two, name }, body) => {
    const waits = answers.map((x) => ("waits" in x ? x.waits : null)).find(Boolean);
    if (waits) return <Waits of={waits} mayPublish={user.mayPublish} />;
    const instead = answers.map((x) => outside(months, plan, active, x, view.set)).find(Boolean);
    if (instead) return <div className="nx-scroll">{instead}</div>;
    const failed = answers.find((x) => x.error && x.error.code !== "stale" && !x.busy);
    if (failed) return <div className="nx-scroll"><Failed title="The two could not be read" onRetry={failed.again}>{failed.error!.message}</Failed></div>;
    if (gone) return page(<><Notice tone="neutral">{SAYS.gone[kind](name(gone))}</Notice><Button onClick={() => view.set({ a: null, b: null })}>{SAYS.choose}</Button></>);
    if (two) return page(body());
    return page(listed ? <Empty title={SAYS.fewer.title}>{SAYS.fewer.means}</Empty> : <Loading rows={14} />);
  };
  const [a, b] = [view.get("a"), view.get("b")];
  // Both go into the address, also the one that the page chose: it stays where it is when the other one changes.
  const props: Shown = { plan: plan.revision, months, onStop, a, b: b === a ? "" : b, onPair: (a, b) => view.set({ a, b }), frame };
  const Two = { order: TwoOrders, material: TwoMaterials, supplier: TwoSuppliers }[kind];
  return (
    <DataPage
      title={SAYS.title}
      strip={
        <Top
          title={SAYS.title}
          views={
            <>
              <Up href={BACK[kind].href(months)}>{BACK[kind].name}</Up>
              <b className="nx-page-name">{SAYS.title}</b>
              <Ways label={SAYS.title} value={kind} tabs={(["order", "material", "supplier"] as const).map((k) => ({ value: k, label: SAYS.kinds[k], href: to.compare(k, undefined, undefined, months) }))} />
              <Period months={months} plan={plan} onChange={(m) => view.set(inAddress(m))} />
            </>
          }
          shows={[SAYS.kinds[kind], props.a, props.b].filter(Boolean).join(", ")}
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
          months={months}
        />
      }
      table={<Two key={kind} {...props} />}
    />
  );
}

interface Shown extends Pick<PageProps, "onStop"> {
  plan: number;
  months: Months;
  /** The keys of the address. Empty: the page chooses, so that it never stands there without two. */
  a: string;
  b: string;
  onPair: (a: string, b: string) => void;
  /** The page around the two, and what stands there while they are not both here. */
  frame: (of: Reading, body: () => ReactNode) => ReactNode;
}
interface Reading {
  answers: (Answered<unknown> | Loaded<unknown>)[];
  /** All there is to choose from was read, and there are no two. */
  listed: boolean;
  /** The key of the address that is not there. */
  gone: string | false;
  /** Both are there to be named. Their figures can still be on their way. */
  two: boolean;
  /** How the one that is gone is called. */
  name: (key: string) => string;
}
/** What stands under the names while their figures are read. */
const READING = { facts: null, verdict: null };
/** Whether what was read is of what is asked for now. */
const now = <T,>({ data, old }: Loaded<T>) => (old ? null : data);

// ------------------------------------------------------------------ the two, and what each says

interface Head {
  key: string;
  name: string;
  under: ReactNode;
  state: ReactNode;
  ways: ReactNode;
}
interface TableProps {
  kind: Kind;
  a: Head;
  b: Head;
  choices: Choice[];
  hints: Hint[];
  /** None: it is still read. The two stay where they are meanwhile, and with them whoever chooses by the keyboard. */
  verdict: string | null;
  facts: Fact[] | null;
  onPair: Shown["onPair"];
  note?: string;
}
/** Both names on top, what comes of it in a sentence, and under it each fact with its name in the middle. */
function Facing({ kind, a, b, choices, hints, verdict, facts, onPair, note }: TableProps) {
  const pick = (side: Side, of: Head, other: Head) => (
    <div className="nx-vs-head" data-side={side}>
      <Chooser className="nx-vs-pick" form label={side === "a" ? SAYS.first[kind] : SAYS.second[kind]} value={of.key} onChange={(key) => (side === "a" ? onPair(key, b.key) : onPair(a.key, key))} options={choices.map((c) => (c.value === other.key ? { ...c, disabled: true } : c))} />
      <span className="nx-vs-state">{of.state}</span>
      <span className="hd-note">{of.under}</span>
      <span className="nx-vs-ways">{of.ways}</span>
    </div>
  );
  return (
    <section className="nx-over-box nx-vs" aria-label={`${a.name}, ${b.name}`}>
      <div className="nx-vs-heads">
        {pick("a", a, b)}
        <IconButton variant="quiet" label={SAYS.swap} icon={<ArrowLeftRight />} onClick={() => onPair(b.key, a.key)} />
        {pick("b", b, a)}
      </div>
      {hints.length > 0 && (
        <p className="nx-vs-hints">
          <span className="hd-muted">{SAYS.hints(a.name)}</span>
          {hints.map((h) => <button key={h.key} type="button" aria-pressed={h.key === b.key} onClick={() => onPair(a.key, h.key)}><b>{h.name}</b> {h.under && `${h.under}, `}{SAYS.because[h.because]}</button>)}
        </p>
      )}
      <p className="nx-vs-verdict" aria-live="polite">{verdict ?? "…"}</p>
      {note && <p className="hd-note">{note}</p>}
      {/* hadi-ok: no list: the name of each row stands between its two figures */}
      {!facts ? <Loading rows={9} /> : <table className="nx-vs-facts">
        <caption className="hd-sr">{SAYS.title}: {a.name}, {b.name}</caption>
        <colgroup><col /><col className="nx-vs-names" /><col /></colgroup>
        <thead className="hd-sr"><tr><th scope="col">{a.name}</th><td /><th scope="col">{b.name}</th></tr></thead>
        <tbody>
          {facts.filter((f) => f.a.text !== NOT_THERE || f.b.text !== NOT_THERE).map((f) => (
            <tr key={f.id}>
              <Value f={f} side="a" />
              <th scope="row">{FACT[f.id as keyof typeof FACT]}</th>
              <Value f={f} side="b" />
            </tr>
          ))}
        </tbody>
      </table>}
    </section>
  );
}
function Value({ f, side }: { f: Fact; side: Side }) {
  const better = f.better === side;
  return (
    <td data-side={side} data-better={better || undefined}>
      <span className="nx-vs-value">
        {f.bars && <span className="nx-vs-bar" aria-hidden><i style={{ inlineSize: `${share(f, side)}%` }} /></span>}
        <span className="nx-vs-said">{f[side].text}{better && <><Check aria-hidden /><span className="hd-sr">, {SAYS.better}</span></>}</span>
      </span>
    </td>
  );
}
/** A fact that neither of them has is left out. */
const NOT_THERE = "—";
const plain = (text: string | null | undefined): Said => ({ text: text || NOT_THERE });
const counted = (n: number | null, format: Format): Said => ({ text: n === null ? NOT_THERE : format.number(n), n });

/** A box under them. */
function Box({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="nx-over-box" aria-labelledby={id}>
      <header><h2 id={id}>{title}</h2></header>
      {children}
    </section>
  );
}
/** What both have, as a list with its number, or that there is none. */
function Both({ title, none, count, children }: { title: string; none: string; count: number; children: ReactNode }) {
  const { format } = useHadi();
  return (
    <Box title={count ? `${title} (${format.number(count)})` : title}>
      {count ? <div className="hd-scroll nx-vs-long" tabIndex={0} role="group" aria-label={title}>{children}</div> : <p>{none}</p>}
    </Box>
  );
}

// ------------------------------------------------------------------ orders

/** It goes through all orders, so it is worked out once for each. */
const useHints = (one: OrderRow | null, rows: OrderRow[] | undefined) => useMemo(() => (one && rows ? likeOrder(one, rows) : []), [one, rows]);

function TwoOrders({ plan, months, a, b, onStop, onPair, frame }: Shown) {
  const { format } = useHadi();
  const [first, second] = [useOrderRow(a, plan, months, onStop), useOrderRow(b, plan, months, onStop)]; // before the list: they are there first
  const list = useAnswer(`${plan} ${months}`, () => orders(plan, months), onStop);
  const rows = now(list)?.rows;
  const find = (ref: string) => rows?.find((r) => r.ref === ref) ?? null;
  const one = a ? (first.row ?? find(a)) : rows ? firstHeld(rows.filter((r) => r.ref !== b)) : null;
  const hints = useHints(one, rows);
  const other = b ? (second.row ?? find(b)) : find(hints[0]?.key ?? "");
  const choices = useOrderChoices(rows, one, other);
  const x = useAnswer(one ? `${plan} ${one.n}` : null, () => order(one!.n, plan), onStop);
  const y = useAnswer(other ? `${plan} ${other.n}` : null, () => order(other!.n, plan), onStop);
  const [of, beside] = [now(x), now(y)];
  const gone = (first.gone && a) || (second.gone && b);
  const listed = !!rows && !(a && !one) && !(b && !other) && !(one && other);
  return frame({ answers: [first.answer, second.answer, x, y, list], listed, gone, two: !!one && !!other, name: (ref) => ref }, () => {
    if (!one || !other) return null;
    const head = (r: OrderRow): Head => ({
      key: r.ref, name: nameOfOrder(r), under: `${r.ref}${r.sec ? "" : `, ${NO_SEC}`}, ${r.product}`,
      state: <Status tone={STATE[r.status].tone}>{STATE[r.status].label}</Status>,
      ways: <><To href={to.map(r.ref, months)}>{SAYS.open.map}</To><To href={to.order(r.ref, months)}>{SAYS.open.order}</To></>,
    });
    const both = new Set(of && beside ? bothWaitFor(of, beside) : []);
    const ready = of && beside && { facts: orderFacts(of, beside, format), verdict: orderVerdict(of, beside, [...both], format) };
    return (
      <>
        <Facing kind="order" a={head(one)} b={head(other)} choices={choices} hints={hints} onPair={onPair} {...(ready ?? READING)} />
        {of && beside && <>
        <div className="nx-vs-two">
          {([[of, one, other], [beside, other, one]] as const).map(([d, r, than]) => (
            <Box key={r.ref} title={BOX.hold(nameOfTwo(r, than))}>
              {d.todo.length ? <ol className="hd-lines nx-lines nx-vs-lines">{d.todo.map((t, i) => <Fragment key={i}>{both.has(t.key) && d.todo.findIndex((u) => u.key === t.key) === i && <li className="nx-vs-shared">{BOX.shared}</li>}<Entry t={t} months={months} format={format} /></Fragment>)}</ol> : <p>{BOX.nothing}</p>}
              {d.order.leftOut > 0 && <LeftOut n={d.order.leftOut} />}
            </Box>
          ))}
        </div>
        <SharedMaterials a={of} b={beside} months={months} />
        </>}
      </>
    );
  });
}
const nameOfOrder = (r: Pick<OrderRow, "ref" | "sec">) => r.sec || r.ref;
function orderFacts(a: OrderDetail, b: OrderDetail, format: Format): Fact[] {
  const both = (id: keyof typeof FACT, say: (d: OrderDetail) => Said, way?: "less" | "more") => fact(id, say(a), say(b), way);
  const day = (d: OrderDetail): Said => (d.order.ready ? { text: format.date(d.order.ready), n: daysBetween("2000-01-01", d.order.ready) } : plain(d.order.why && NO_DAY(d.order.why)));
  const ready = both("ready", day, "less");
  // A day is better than none, and no length says how late a day is.
  if (!a.order.ready !== !b.order.ready) ready.better = a.order.ready ? "a" : "b";
  const holding = (d: OrderDetail) => d.lines.filter((l) => l.holds).length;
  // What nobody knows is no 0, and an order of which something is not known is not the better one for it.
  const known = (d: OrderDetail, said: Said): Said => (unknownIn(d) === "itself" ? { text: SAYS.unknown } : unknownIn(d) ? { text: said.text } : said);
  // Where the files disagree (C43) or a component cannot be read, nobody says yet whether it has to be bought.
  const bought = (d: OrderDetail, said: Said): Said => (d.lines.some((l) => l.holds && l.check) ? { text: said.text } : said);
  return [
    both("start", (d) => plain(d.order.start && format.date(d.order.start))),
    { ...ready, bars: false },
    both("late", (d) => counted(d.order.lateDays, format), "less"),
    both("answers", (d) => ((said) => (unknownIn(d) ? { text: said.text } : said))(counted(new Set(d.todo.map((t) => t.key)).size, format)), "less"),
    both("holds", (d) => known(d, { text: `${format.number(holding(d))} of ${format.number(d.lines.length)}`, n: holding(d) }), "less"),
    both("buy", (d) => known(d, bought(d, counted(new Set(d.todo.filter((t) => t.kind === "buy").map((t) => `${t.material}|${t.uom}`)).size, format))), "less"),
    both("qty", (d) => plain(`${quantity(d.order.qty)} ${d.order.uom}`)),
    both("sec", (d) => plain(d.order.sec || NO_SEC)),
    both("group", (d) => plain(d.order.group)),
    both("sales", (d) => plain(d.order.soLine)),
  ];
}
function orderVerdict(a: OrderDetail, b: OrderDetail, shared: string[], format: Format): string {
  const [x, y] = [a.order, b.order];
  const [nx, ny] = [nameOfTwo(x, y), nameOfTwo(y, x)];
  const V = VERDICT.orders;
  // The one that can start first stands first.
  const [p, q] = x.ready && (!y.ready || x.ready <= y.ready) ? [x, y] : [y, x];
  const name = (o: typeof x) => (o === x ? nx : ny);
  const said = () => {
    if (!p.ready) return V.none;
    if (!q.ready) return V.only(name(p), format.date(p.ready));
    return p.ready === q.ready ? V.same(format.date(p.ready)) : V.first(name(p), format.date(p.ready), format.count(daysBetween(p.ready, q.ready), DAYS), name(q));
  };
  const when = said();
  if (!a.todo.length || !b.todo.length) return when;
  // What an unknown order waits for besides its own fault is not known either.
  if (!shared.length && (unknownIn(a) || unknownIn(b))) return when;
  const who = (key: string) => {
    const t = a.todo.find((x) => x.key === key)!;
    if (t.kind === "buy") return V.who.buy(t.material);
    if (t.check) return V.who.check(t.material || t.check.ref);
    return t.supplier || V.who.unnamed(t.delivery?.po || t.delivery?.transfer || "");
  };
  return `${when} ${shared.length === 1 ? V.one(who(shared[0]!)) : shared.length ? V.many(shared.length) : V.apart}`;
}
/** Two orders of one SEC item are told apart by their numbers. */
const nameOfTwo = (o: Pick<OrderRow, "ref" | "sec">, other: Pick<OrderRow, "ref" | "sec">) => (o.sec && o.sec !== other.sec ? o.sec : o.ref);

function SharedMaterials({ a, b, months }: { a: OrderDetail; b: OrderDetail; months: Months }) {
  const rows = bothAskFor(a, b);
  const cell = (t: (typeof rows)[number]["a"]) => (
    <td>
      <span className="nx-vs-needs"><b>{quantity(t.need)} {t.uom}</b>{t.holds && !!t.missing && <span data-tone="danger">{quantity(t.missing)} {BOX.lacks}</span>}{t.holds && !t.missing && !!t.overdue && <span data-tone="warning">{quantity(t.overdue)} late</span>}</span>
      <Shares of={t} />
    </td>
  );
  const names = [nameOfTwo(a.order, b.order), nameOfTwo(b.order, a.order)];
  const blank = [a, b].flatMap((d, i) => (unknownIn(d) === "itself" ? [names[i]!] : []));
  return (
    <Both title={BOX.ask} none={blank.length ? BOX.askUnknown(blank.join(" and ")) : BOX.askNone} count={rows.length}>
      <table className="hd-table hd-table-auto nx-vs-shares">
        <thead><tr><th scope="col">{BOX.material}</th>{names.map((n) => <th key={n} scope="col">{n}</th>)}</tr></thead>
        <tbody>{rows.map(({ a: t, b: u }) => <tr key={t.id}><th scope="row"><span className="nx-two"><strong><To href={to.material(t, months)} or={t.code}>{t.code}</To></strong><small className="hd-note">{t.name}</small></span></th>{cell(t)}{cell(u)}</tr>)}</tbody>
      </table>
    </Both>
  );
}

// ------------------------------------------------------------------ materials

function TwoMaterials({ plan, months, a, b, onStop, onPair, frame }: Shown) {
  const { format } = useHadi();
  const { from, months: count } = asked(months);
  const list = useAnswer<Materials | MaterialPeriods>(`${plan} ${months}`, () => (from ? materialPeriods(plan, count, { from }) : materials(plan, count)), onStop);
  const rows = now(list)?.rows;
  const find = (key: string) => rows?.find((r) => keyOf(r) === key);
  const one = a ? find(a) : ((all) => all?.find((r) => r.shortFrom) ?? all?.[0])(rows?.filter((r) => keyOf(r) !== b));
  const hints = one && rows ? likeMaterial(one, rows) : [];
  const other = b ? find(b) : find(hints[0]?.key ?? "");
  const read = (n: number) => material(n, plan, count, from ? { from } : {});
  const x = useLoad(one ? `${plan} ${one.n} ${months}` : null, () => read(one!.n), onStop);
  const y = useLoad(other ? `${plan} ${other.n} ${months}` : null, () => read(other!.n), onStop);
  const [of, beside] = [now(x), now(y)];
  const gone = !!rows && ((!one && a) || (!other && b));
  return frame({ answers: [list, x, y], listed: !!rows && !(one && other), gone, two: !!one && !!other, name: (key) => ofKey(key).code }, () => {
    if (!one || !other || !rows) return null;
    const head = (m: MaterialHead): Head => ({
      key: keyOf(m), name: m.code, under: `${m.name}, ${m.uom}`,
      state: [...new Set(m.conditions.map((c) => CONDITION[c].label))].map((label) => <Status key={label} tone={CONDITION[m.conditions.find((c) => CONDITION[c].label === label)!].tone}>{label}</Status>),
      ways: <To href={to.material(m, months)}>{SAYS.open.material}</To>,
    });
    const both = of && beside ? needBoth(of, beside) : [];
    // None of its lines can be read, so nobody knows who asks for it.
    const blind = [one, other].some((m) => m.waiting === null);
    const ready = of && beside && { facts: materialFacts(of, beside, [one.credit, other.credit], format), verdict: `${materialVerdict(of, beside, format)} ${blind ? BOX.needUnknown : VERDICT.materials.orders(both.length, format.count(both.length, ORDERS))}` };
    const status = (lines: MaterialDetail["needs"]) => lines.map((l) => <span key={l.n} className="nx-vs-needs"><b>{quantity(l.qty)}</b><Status tone={LINE[l.status].tone}>{REASON[l.reason] ?? LINE[l.status].label}</Status></span>);
    return (
      <>
        <Facing
          kind="material" a={head(one)} b={head(other)} hints={hints} onPair={onPair}
          choices={rows.map((r) => ({ value: keyOf(r), label: [r.code, r.name, r.uom].filter(Boolean).join(" · "), tone: r.conditions[0] && CONDITION[r.conditions[0]].tone }))}
          note={one.uom === other.uom ? undefined : SAYS.units(one.uom, other.uom)}
          {...(ready ?? READING)}
        />
        {of && beside && <>
        <div className="nx-vs-two">{[of, beside].map((m) => <div key={keyOf(m)} className="nx-vs-chart" role="group" aria-label={m.code}><p><b>{m.code}</b> <span className="hd-muted">{m.name}</span></p><Charted m={m} months={months} revision={plan} onStop={onStop} /></div>)}</div>
        <Both title={BOX.need} none={blind ? BOX.needUnknown : BOX.needNone} count={both.length}>
          <table className="hd-table hd-table-auto">
            <thead><tr><th scope="col">{BOX.order}</th><th scope="col">{BOX.start}</th><th scope="col">{of.code}, {of.uom}</th><th scope="col">{beside.code}, {beside.uom}</th></tr></thead>
            <tbody>{both.map((o) => <tr key={o.a[0]!.orderN}><th scope="row"><ToOrder of={{ ref: o.a[0]!.order, sec: o.a[0]!.sec }} months={months} /></th><td className="nx-vs-day">{format.date(o.a[0]!.start)}</td><td>{status(o.a)}</td><td>{status(o.b)}</td></tr>)}</tbody>
          </table>
        </Both>
        </>}
      </>
    );
  });
}
/** A press on a month opens the material there, as from its list. */
function Charted({ m, months, revision, onStop }: { m: MaterialDetail; months: Months; revision: number; onStop: (e: ApiError) => void }) {
  const go = useNavigate();
  // Without its balances there is nothing to draw.
  if (m.months.some((t) => t.closing === null)) return <div className="nx-over-box nx-vs-blank"><p>{FAULT[m.fault] ?? UNREAD}</p></div>;
  return <BalanceChart m={m} revision={revision} onStop={onStop} onOpen={(part) => void go(to.material(m, months, part))} />;
}
/** `late`: the whole late quantity of each, as its list has it. The months have it once, in that of the files, which can lie before these. */
function materialFacts(a: MaterialDetail, b: MaterialDetail, late: [number | null, number | null], format: Format): Fact[] {
  const one = a.uom === b.uom;
  const amount = (id: keyof typeof FACT, of: (m: MaterialDetail) => number | null, way?: "less" | "more") => {
    const say = (m: MaterialDetail): Said => ((q) => ({ text: q === null ? NOT_THERE : `${quantity(q)} ${m.uom}`, n: q }))(of(m));
    return fact(id, say(a), say(b), way, one);
  };
  const both = (id: keyof typeof FACT, say: (m: MaterialDetail) => Said, way?: "less" | "more") => fact(id, say(a), say(b), way);
  return [
    both("short", (m) => plain(((how) => (how === "short" ? format.month(m.shortFrom) : VERDICT.materials.month[how]))(shortOf(m)))),
    amount("lowest", (m) => m.lowest, "more"),
    amount("usable", (m) => m.opening),
    amount("hold", (m) => m.held),
    amount("demand", (m) => sumOf(m.months.map((t) => t.demand))),
    amount("incoming", (m) => sumOf(m.months.map((t) => t.incoming))),
    amount("undated", (m) => late[m === a ? 0 : 1], "less"),
    both("waiting", (m) => (m.fault ? { text: counted(m.waiting, format).text } : counted(m.waiting, format)), "less"),
    both("first", (m) => plain(m.first && format.date(m.first))),
    both("from", (m) => plain([...new Set(m.receipts.filter((r) => r.counted).map((r) => r.supplier || HELD.unnamed))].join(", "))),
  ];
}
/** An empty month says that it does not run short only where its balances are known. */
const shortOf = (m: MaterialDetail): keyof typeof VERDICT.materials.alone => (m.shortFrom ? "short" : m.fault || m.waiting === null || m.lowest === null ? "unknown" : "enough");
function materialVerdict(a: MaterialDetail, b: MaterialDetail, format: Format): string {
  const V = VERDICT.materials;
  if ([a, b].some((m) => shortOf(m) === "unknown")) return [a, b].map((m) => V.alone[shortOf(m)](m.code, format.month(m.shortFrom))).join(" ");
  const [p, q] = a.shortFrom ? [a, b] : [b, a];
  if (!p.shortFrom) return V.none;
  return q.shortFrom ? V.both(p.code, format.month(p.shortFrom), q.code, format.month(q.shortFrom)) : V.only(p.code, format.month(p.shortFrom), q.code);
}

// ------------------------------------------------------------------ suppliers

function TwoSuppliers({ plan, months, a, b, onStop, onPair, frame }: Shown) {
  const { format } = useHadi();
  const list = useAnswer(`${plan} ${months}`, () => buying(plan, months), onStop);
  const calls = now(list)?.calls ?? [];
  const find = (key: string) => calls.find((c) => c.key === key);
  const one = a ? find(a) : calls.find((c) => c.key !== b);
  const hints = one ? likeSupplier(one, calls) : [];
  const other = b ? find(b) : find(hints[0]?.key ?? "");
  const x = useAnswer(one ? `${plan} ${months} ${one.key}` : null, () => supplier(one!.key, plan, months), onStop);
  const y = useAnswer(other ? `${plan} ${months} ${other.key}` : null, () => supplier(other!.key, plan, months), onStop);
  const [of, beside] = [now(x), now(y)];
  const gone = !!now(list) && ((!one && a) || (!other && b));
  return frame({ answers: [list, x, y], listed: !!now(list) && !(one && other), gone, two: !!one && !!other, name: (key) => key.slice(key.indexOf(":") + 1) }, () => {
    if (!one || !other) return null;
    const head = (c: Call): Head => ({
      key: c.key, name: nameOf(c), under: whence(c.origin, c.country),
      state: <Status tone={c.dates ? "warning" : "success"}>{c.dates ? `${format.number(c.dates)} late` : "Nothing is late"}</Status>,
      ways: <To href={to.supplier(c.key, months)}>{SAYS.open.supplier}</To>,
    });
    const free = of && beside ? freedBy(of, other, beside) : { a: [], b: [], both: [], wait: [] };
    const all = free.a.length + free.b.length + free.both.length;
    const V = VERDICT.suppliers;
    const said = (n: number) => format.count(n, ORDERS);
    return (
      <>
        <Facing
          kind="supplier" a={head(one)} b={head(other)} hints={hints} onPair={onPair}
          choices={calls.map((c) => ({ value: c.key, label: nameOf(c), tone: c.dates ? "warning" as const : undefined }))}
          facts={supplierFacts(one, other, format)}
          verdict={!of || !beside ? null : all ? `${V.alone(nameOf(one), said(free.a.length), nameOf(other), said(free.b.length))} ${V.together(said(all))}` : V.none}
        />
        {of && beside && <>
        {all > 0 && (
          <Box title={BOX.frees}>
            <div className="nx-vs-frees">
              <span aria-hidden>{([["a", free.a.length], ["both", free.both.length], ["b", free.b.length]] as const).map(([k, n]) => n > 0 && <i key={k} data-is={k} style={{ flexGrow: n, flexBasis: 0 }}>{format.number(n)}</i>)}</span>
              <ul>{([["a", BOX.alone(nameOf(one)), free.a.length], ["both", BOX.together, free.both.length], ["b", BOX.alone(nameOf(other)), free.b.length]] as const).map(([k, name, n]) => <li key={k} data-is={k}><i aria-hidden />{name}: <b>{said(n)}</b></li>)}</ul>
            </div>
          </Box>
        )}
        <div className="nx-vs-two">{([[one, of], [other, beside]] as const).map(([c, d]) => <Asked key={c.key} c={c} d={d} months={months} />)}</div>
        <Both title={BOX.wait} none={BOX.waitNone} count={free.wait.length}>
          <div className="nx-plain"><OrdersThatWait label={BOX.wait} rows={free.wait.map((o) => ({ ...o, also: o.also.filter((k) => k.key !== other.key) }))} months={months} /></div>
        </Both>
        </>}
      </>
    );
  });
}
function supplierFacts(a: Call, b: Call, format: Format): Fact[] {
  const both = (id: keyof typeof FACT, of: (c: Call) => number | null, way?: "less" | "more") => fact(id, counted(of(a), format), counted(of(b), format), way);
  const words = (id: keyof typeof FACT, of: (c: Call) => string | null) => fact(id, plain(of(a)), plain(of(b)));
  return [
    both("dates", (c) => c.dates, "less"),
    both("still", (c) => c.still, "less"),
    both("oldest", (c) => c.oldest ?? 0, "less"),
    both("earlier", (c) => c.earlier, "less"),
    both("others", (c) => c.others),
    both("orders", (c) => c.orders, "less"),
    both("frees", (c) => c.frees),
    words("first", (c) => c.first && format.date(c.first)),
    both("materials", (c) => c.materials.length),
    words("copied", (c) => c.copied && `${format.date(c.copied.at)}, ${c.copied.by}`),
  ];
}
const FIRST = 6;
/** What to ask one of them: what is late first, as in its message. */
function Asked({ c, d, months }: { c: Call; d: SupplierDetail; months: Months }) {
  const { format } = useHadi();
  const those = d.deliveries.filter((x) => x.kind !== "other");
  const says = (x: Delivery) => (x.days !== null ? <Status tone="warning">{format.count(x.days, DAYS)} late</Status> : <Status tone="info">{x.target ? `Wanted by ${format.date(x.target)}` : "Wanted as soon as possible"}</Status>);
  return (
    <Box title={BOX.asked(nameOf(c))}>
      {!those.length ? <p>{BOX.askedNone}</p> : (
        <ul className="hd-lines nx-lines nx-vs-lines">
          {those.slice(0, FIRST).map((x) => (
            <li key={x.row}>
              <span className="hd-row"><b>{x.po || x.transfer}</b><span className="hd-end">{quantity(x.open)} {x.uom}</span></span>
              <span><To href={to.material({ code: x.material, uom: x.uom }, months)} or={x.material}>{x.material}</To> {x.name}</span>
              {says(x)}
            </li>
          ))}
          {those.length > FIRST && <li><To href={to.supplier(c.key, months)}>{BOX.more(those.length - FIRST)}</To></li>}
        </ul>
      )}
    </Box>
  );
}
