import { ArrowLeftRight, Check, ChevronLeft } from "lucide-react";
import { Button, Empty, Failed, IconButton, Link as HadiLink, Loading, Notice, Status, daysBetween, useHadi, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { Fragment, useId, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { ofKey, to, type Thing as Kinds } from "../addresses";
import { buying, supplier, type Call, type Delivery, type SupplierDetail } from "../api/buying";
import { keyOf, material, materialPeriods, materials, type MaterialDetail, type MaterialPeriods, type Materials } from "../api/materials";
import { order, orderRow, orders, type OrderDetail, type OrderRow } from "../api/orders";
import { Chooser, type Choice } from "../Chooser";
import "../compare.css";
import { useAnswer, useLoad, useView, type Answered, type Loaded } from "../hooks";
import { outside, Period, To, ToOrder, Top, Waits, Ways, type PageProps } from "../parts";
import { quantity } from "../quantity";
import { asked, inAddress, isWithin, monthsIn, type Months } from "../range";
import { bothAskFor, bothWaitFor, fact, freedBy, likeMaterial, likeOrder, likeSupplier, needBoth, share, type Fact, type Hint, type Said, type Side } from "../side-by-side";
import { CONDITION, DAYS, LINE, NO_SEC, ORDERS } from "../words";
import { whence } from "../words/buying";
import { BOX, COMPARE_WORDS as SAYS, FACT, VERDICT } from "../words/compare";
import { PAGE } from "../words/menu";
import { HELD, NO_DAY, STATE } from "../words/orders";
import { BalanceChart } from "./BalanceChart";
import { orderChoice, Shares } from "./MapView";
import { Entry } from "./OrderPanel";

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
  const props: Shown = { plan: plan.revision, months, onStop, a: view.get("a"), b: view.get("b"), onPick: (side, key) => view.set({ [side]: key }), onSwap: (a, b) => view.set({ a: b, b: a }), frame: (answers, body) => {
    const waits = answers.map((x) => ("waits" in x ? x.waits : null)).find(Boolean);
    if (waits) return <Waits of={waits} mayPublish={user.mayPublish} />;
    const instead = !isWithin(months, active.cutoff) && answers.map((x) => outside(months, plan, active, x, view.set)).find(Boolean);
    if (instead) return <div className="nx-scroll">{instead}</div>;
    const failed = answers.find((x) => x.error && x.error.code !== "stale" && !x.busy);
    if (failed) return <div className="nx-scroll"><Failed title="The two could not be read" onRetry={failed.again}>{failed.error!.message}</Failed></div>;
    return <div className="nx-scroll nx-vs-page" tabIndex={0} role="group" aria-label={SAYS.title}>{body()}</div>;
  } };
  const Two = { order: TwoOrders, material: TwoMaterials, supplier: TwoSuppliers }[kind];
  return (
    <DataPage
      title={SAYS.title}
      strip={
        <Top
          title={SAYS.title}
          views={
            <>
              <HadiLink className="hd-link nx-up" href={BACK[kind].href(months)} aria-label={BACK[kind].name}><ChevronLeft aria-hidden /><span>{BACK[kind].name}</span></HadiLink>
              <b className="nx-map-name">{SAYS.title}</b>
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
  onPick: (side: Side, key: string) => void;
  onSwap: (a: string, b: string) => void;
  /** What stands there while the answers are not all here. */
  frame: (answers: (Answered<unknown> | Loaded<unknown>)[], body: () => ReactNode) => ReactNode;
}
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
  verdict: ReactNode;
  facts: Fact[];
  onPick: Shown["onPick"];
  onSwap: Shown["onSwap"];
  note?: string;
}
/** Both names on top, what comes of it in a sentence, and under it each fact with its name in the middle. */
function Facing({ kind, a, b, choices, hints, verdict, facts, onPick, onSwap, note }: TableProps) {
  const pick = (side: Side, of: Head, other: Head) => (
    <div className="nx-vs-head" data-side={side}>
      <Chooser className="nx-vs-pick" form label={side === "a" ? SAYS.first[kind] : SAYS.second[kind]} value={of.key} onChange={(key) => onPick(side, key)} options={choices.map((c) => (c.value === other.key ? { ...c, disabled: true } : c))} />
      <span className="nx-vs-state">{of.state}</span>
      <span className="hd-note">{of.under}</span>
      <span className="nx-vs-ways">{of.ways}</span>
    </div>
  );
  return (
    <section className="nx-over-box nx-vs" aria-label={`${a.name}, ${b.name}`}>
      <div className="nx-vs-heads">
        {pick("a", a, b)}
        <IconButton variant="quiet" label={SAYS.swap} icon={<ArrowLeftRight />} onClick={() => onSwap(a.key, b.key)} />
        {pick("b", b, a)}
      </div>
      {hints.length > 0 && (
        <p className="nx-vs-hints">
          <span className="hd-muted">{SAYS.hints(a.name)}</span>
          {hints.map((h) => <button key={h.key} type="button" aria-pressed={h.key === b.key} onClick={() => onPick("b", h.key)}><b>{h.name}</b> {h.under && `${h.under}, `}{SAYS.because[h.because]}</button>)}
        </p>
      )}
      <p className="nx-vs-verdict" aria-live="polite">{verdict}</p>
      {note && <p className="hd-note">{note}</p>}
      {/* hadi-ok: no list: the name of each row stands between its two figures */}
      <table className="nx-vs-facts">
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
      </table>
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
function Box({ title, end, wide, children }: { title: string; end?: ReactNode; wide?: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <section className="nx-over-box nx-vs-box" data-wide={wide || undefined} aria-labelledby={id}>
      <header><h2 id={id}>{title}</h2>{end && <span className="hd-end">{end}</span>}</header>
      {children}
    </section>
  );
}
const Fewer = () => <Empty title={SAYS.fewer.title}>{SAYS.fewer.means}</Empty>;
const Gone = ({ name }: { name: string }) => <Notice tone="neutral">{SAYS.gone(name)}</Notice>;

// ------------------------------------------------------------------ orders

function TwoOrders({ plan, months, a, b, onStop, onPick, onSwap, frame }: Shown) {
  const { format } = useHadi();
  const list = useAnswer(`${plan} ${months}`, () => orders(plan, months), onStop);
  const rows = now(list)?.rows ?? [];
  /** One that starts after these months, such as a part, is looked for by itself. */
  const useRow = (ref: string) => {
    const there = rows.find((r) => r.ref === ref);
    const beyond = useAnswer(ref && now(list) && !there ? `${plan} ${ref}` : null, () => orderRow(ref, plan, months), onStop);
    return { row: there ?? now(beyond), beyond };
  };
  const first = useRow(a);
  const one = first.row ?? (a ? null : (rows.find((r) => r.held.length) ?? rows[0] ?? null));
  const hints = one ? likeOrder(one, rows) : [];
  const second = useRow(b);
  const other = second.row ?? (b ? null : (rows.find((r) => r.ref === hints[0]?.key) ?? null));
  const [x, y] = [useAnswer(one ? `${plan} ${one.n}` : null, () => order(one!.n, plan), onStop), useAnswer(other ? `${plan} ${other.n}` : null, () => order(other!.n, plan), onStop)];
  return frame([list, first.beyond, second.beyond, x, y], () => {
    const [of, beside] = [now(x), now(y)];
    if (now(list) && ((a && !one && !first.beyond.busy) || (b && !other && !second.beyond.busy))) return <><Gone name={a && !one ? a : b} /><Button onClick={() => onSwap("", "")}>{SAYS.choose}</Button></>;
    if (now(list) && (!one || !other) && !first.beyond.busy && !second.beyond.busy) return <Fewer />;
    if (!of || !beside || !one || !other) return <Loading rows={14} />;
    const head = (r: OrderRow): Head => ({
      key: r.ref, name: nameOfOrder(r), under: `${r.ref}${r.sec ? "" : `, ${NO_SEC}`}, ${r.product}`,
      state: <Status tone={STATE[r.status].tone}>{STATE[r.status].label}</Status>,
      ways: <><To href={to.map(r.ref, months)}>{SAYS.open.map}</To><To href={to.order(r.ref, months)}>{SAYS.open.order}</To></>,
    });
    const both = new Set(bothWaitFor(of, beside));
    const choices = rows.map(orderChoice);
    for (const r of [one, other]) if (!rows.includes(r)) choices.unshift(orderChoice(r));
    return (
      <>
        <Facing kind="order" a={head(one)} b={head(other)} choices={choices} hints={hints} facts={orderFacts(of, beside, format)} verdict={orderVerdict(of, beside, [...both], format)} onPick={onPick} onSwap={onSwap} />
        <div className="nx-vs-two">
          {([[of, one, other], [beside, other, one]] as const).map(([d, r, than]) => (
            <Box key={r.ref} title={BOX.hold(nameOfTwo(r, than))}>
              {d.todo.length ? <ol className="hd-lines nx-lines nx-vs-lines">{d.todo.map((t, i) => <Fragment key={i}>{both.has(t.key) && d.todo.findIndex((u) => u.key === t.key) === i && <li className="nx-vs-shared">{BOX.shared}</li>}<Entry t={t} months={months} format={format} /></Fragment>)}</ol> : <p>{BOX.nothing}</p>}
            </Box>
          ))}
        </div>
        <SharedMaterials a={of} b={beside} months={months} />
      </>
    );
  });
}
const nameOfOrder = (r: Pick<OrderRow, "ref" | "sec">) => r.sec || r.ref;
function orderFacts(a: OrderDetail, b: OrderDetail, format: Format): Fact[] {
  const both = (id: keyof typeof FACT, say: (d: OrderDetail) => Said, way?: "less" | "more", one = true) => fact(id, say(a), say(b), way, one);
  const day = (d: OrderDetail): Said => (d.order.ready ? { text: format.date(d.order.ready), n: daysBetween("2000-01-01", d.order.ready) } : plain(d.order.why && NO_DAY(d.order.why)));
  const ready = both("ready", day, "less");
  // A day is better than none, and no length says how late a day is.
  if (!a.order.ready !== !b.order.ready) ready.better = a.order.ready ? "a" : "b";
  const holding = (d: OrderDetail) => d.lines.filter((l) => l.holds).length;
  return [
    both("start", (d) => plain(d.order.start && format.date(d.order.start))),
    { ...ready, bars: false },
    both("late", (d) => counted(d.order.lateDays, format), "less"),
    both("answers", (d) => counted(new Set(d.todo.map((t) => t.key)).size, format), "less"),
    both("holds", (d) => ({ text: `${format.number(holding(d))} of ${format.number(d.lines.length)}`, n: holding(d) }), "less"),
    both("buy", (d) => counted(new Set(d.todo.filter((t) => t.kind === "buy").map((t) => `${t.material}|${t.uom}`)).size, format), "less"),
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
  const when = x.ready && y.ready
    ? x.ready === y.ready ? V.same(format.date(x.ready)) : x.ready < y.ready ? V.first(nx, format.date(x.ready), format.count(daysBetween(x.ready, y.ready), DAYS), ny) : V.first(ny, format.date(y.ready), format.count(daysBetween(y.ready, x.ready), DAYS), nx)
    : x.ready ? V.only(nx, format.date(x.ready)) : y.ready ? V.only(ny, format.date(y.ready)) : V.none;
  if (!a.todo.length || !b.todo.length) return when;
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
  const { format } = useHadi();
  const rows = bothAskFor(a, b);
  const cell = (t: (typeof rows)[number]["a"]) => (
    <td>
      <span className="nx-vs-needs"><b>{quantity(t.need)} {t.uom}</b>{t.holds && !!t.missing && <span data-tone="danger">{quantity(t.missing)} {BOX.lacks}</span>}{t.holds && !t.missing && !!t.overdue && <span data-tone="warning">{quantity(t.overdue)} late</span>}</span>
      <Shares t={t} />
    </td>
  );
  const names = [nameOfTwo(a.order, b.order), nameOfTwo(b.order, a.order)];
  return (
    <Box wide title={`${BOX.ask}${rows.length ? ` (${format.number(rows.length)})` : ""}`}>
      {!rows.length ? <p>{BOX.askNone}</p> : (
        <div className="hd-scroll" tabIndex={0} role="group" aria-label={BOX.ask}>
          <table className="hd-table hd-table-auto nx-vs-shares">
            <thead><tr><th scope="col">{BOX.material}</th>{names.map((n) => <th key={n} scope="col">{n}</th>)}</tr></thead>
            <tbody>{rows.map(({ a: t, b: u }) => <tr key={t.id}><th scope="row"><span className="nx-two"><strong><To href={to.material(t, months)} or={t.code}>{t.code}</To></strong><small className="hd-note">{t.name}</small></span></th>{cell(t)}{cell(u)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </Box>
  );
}

// ------------------------------------------------------------------ materials

function TwoMaterials({ plan, months, a, b, onStop, onPick, onSwap, frame }: Shown) {
  const { format } = useHadi();
  const { from, months: count } = asked(months);
  const list = useAnswer<Materials | MaterialPeriods>(`${plan} ${months}`, () => (from ? materialPeriods(plan, count, { from }) : materials(plan, count)), onStop);
  const rows = now(list)?.rows ?? [];
  const find = (key: string) => rows.find((r) => keyOf(r) === key);
  const one = a ? find(a) : (rows.find((r) => r.shortFrom) ?? rows[0]);
  const hints = one ? likeMaterial(one, rows) : [];
  const other = b ? find(b) : find(hints[0]?.key ?? "");
  const read = (n: number) => material(n, plan, count, from ? { from } : {});
  const x = useLoad(one ? `${plan} ${one.n} ${months}` : null, () => read(one!.n), onStop);
  const y = useLoad(other ? `${plan} ${other.n} ${months}` : null, () => read(other!.n), onStop);
  return frame([list, x, y], () => {
    if (now(list) && ((a && !one) || (b && !other))) return <><Gone name={ofKey(a && !one ? a : b).code} /><Button onClick={() => onSwap("", "")}>{SAYS.choose}</Button></>;
    if (now(list) && (!one || !other)) return <Fewer />;
    const [of, beside] = [now(x), now(y)];
    if (!of || !beside) return <Loading rows={14} />;
    const head = (m: MaterialDetail): Head => ({
      key: keyOf(m), name: m.code, under: `${m.name}, ${m.uom}`,
      state: [...new Set(m.conditions.map((c) => CONDITION[c].label))].map((label) => <Status key={label} tone={CONDITION[m.conditions.find((c) => CONDITION[c].label === label)!].tone}>{label}</Status>),
      ways: <To href={to.material(m, months)}>{SAYS.open.material}</To>,
    });
    const both = needBoth(of, beside);
    const status = (lines: MaterialDetail["needs"]) => lines.map((l) => <span key={l.n} className="nx-vs-needs"><b>{quantity(l.qty)}</b><Status tone={LINE[l.status].tone}>{LINE[l.status].label}</Status></span>);
    return (
      <>
        <Facing
          kind="material" a={head(of)} b={head(beside)} hints={hints} onPick={onPick} onSwap={onSwap}
          choices={rows.map((r) => ({ value: keyOf(r), label: [r.code, r.name, r.uom].filter(Boolean).join(" · "), tone: r.conditions[0] && CONDITION[r.conditions[0]].tone }))}
          facts={materialFacts(of, beside, format)}
          verdict={`${materialVerdict(of, beside, format)} ${VERDICT.materials.orders(both.length, format.count(both.length, ORDERS))}`}
          note={of.uom === beside.uom ? undefined : SAYS.units(of.uom, beside.uom)}
        />
        <div className="nx-vs-two">{[of, beside].map((m) => <div key={keyOf(m)} className="nx-vs-chart" role="group" aria-label={m.code}><p><b>{m.code}</b> <span className="hd-muted">{m.name}</span></p><Charted m={m} months={months} /></div>)}</div>
        <Box wide title={`${BOX.need}${both.length ? ` (${format.number(both.length)})` : ""}`}>
          {!both.length ? <p>{BOX.needNone}</p> : (
            <div className="hd-scroll nx-vs-long" tabIndex={0} role="group" aria-label={BOX.need}>
              <table className="hd-table hd-table-auto">
                <thead><tr><th scope="col">{BOX.order}</th><th scope="col">{BOX.start}</th><th scope="col">{of.code}, {of.uom}</th><th scope="col">{beside.code}, {beside.uom}</th></tr></thead>
                <tbody>{both.map((o) => <tr key={o.a[0]!.orderN}><th scope="row"><ToOrder of={{ ref: o.a[0]!.order, sec: o.a[0]!.sec }} months={months} /></th><td>{format.date(o.a[0]!.start)}</td><td>{status(o.a)}</td><td>{status(o.b)}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </Box>
      </>
    );
  });
}
/** A press on a month opens the material there, as from its list. */
function Charted({ m, months }: { m: MaterialDetail; months: Months }) {
  const go = useNavigate();
  return <BalanceChart m={m} onOpen={(period) => void go(to.material(m, months, `balance:${period}`))} />;
}
function materialFacts(a: MaterialDetail, b: MaterialDetail, format: Format): Fact[] {
  const one = a.uom === b.uom;
  const amount = (id: keyof typeof FACT, of: (m: MaterialDetail) => number | null, way?: "less" | "more") => {
    const say = (m: MaterialDetail): Said => ((q) => ({ text: q === null ? NOT_THERE : `${quantity(q)} ${m.uom}`, n: q }))(of(m));
    return fact(id, say(a), say(b), way, one);
  };
  const both = (id: keyof typeof FACT, say: (m: MaterialDetail) => Said, way?: "less" | "more") => fact(id, say(a), say(b), way);
  const total = (of: (number | null)[]) => (of.includes(null) ? null : Math.round(of.reduce<number>((p, q) => p + q!, 0) * 1000) / 1000);
  return [
    both("short", (m) => plain(m.shortFrom ? format.month(m.shortFrom) : "No month")),
    amount("lowest", (m) => m.lowest, "more"),
    amount("usable", (m) => m.opening),
    amount("hold", (m) => m.held),
    amount("demand", (m) => total(m.months.map((t) => t.demand))),
    amount("incoming", (m) => total(m.months.map((t) => t.incoming))),
    amount("undated", (m) => total(m.months.map((t) => t.credit)), "less"),
    both("waiting", (m) => counted(m.waiting, format), "less"),
    both("first", (m) => plain(m.first && format.date(m.first))),
    both("from", (m) => plain([...new Set(m.receipts.filter((r) => r.counted).map((r) => r.supplier || HELD.unnamed))].join(", "))),
  ];
}
function materialVerdict(a: MaterialDetail, b: MaterialDetail, format: Format): string {
  const V = VERDICT.materials;
  const [x, y] = [a.shortFrom && format.month(a.shortFrom), b.shortFrom && format.month(b.shortFrom)];
  return x && y ? V.both(a.code, x, b.code, y) : x ? V.only(a.code, x, b.code) : y ? V.only(b.code, y, a.code) : V.none;
}

// ------------------------------------------------------------------ suppliers

function TwoSuppliers({ plan, months, a, b, onStop, onPick, onSwap, frame }: Shown) {
  const { format } = useHadi();
  const list = useAnswer(`${plan} ${months}`, () => buying(plan, months), onStop);
  const calls = now(list)?.calls ?? [];
  const find = (key: string) => calls.find((c) => c.key === key);
  const one = a ? find(a) : calls[0];
  const hints = one ? likeSupplier(one, calls) : [];
  const other = b ? find(b) : find(hints[0]?.key ?? "");
  const x = useAnswer(one ? `${plan} ${months} ${one.key}` : null, () => supplier(one!.key, plan, months), onStop);
  const y = useAnswer(other ? `${plan} ${months} ${other.key}` : null, () => supplier(other!.key, plan, months), onStop);
  return frame([list, x, y], () => {
    if (now(list) && ((a && !one) || (b && !other))) return <><Gone name={(a && !one ? a : b).replace(/^\w+:/, "")} /><Button onClick={() => onSwap("", "")}>{SAYS.choose}</Button></>;
    if (now(list) && (!one || !other)) return <Fewer />;
    const [of, beside] = [now(x), now(y)];
    if (!of || !beside || !one || !other) return <Loading rows={14} />;
    const head = (c: Call): Head => ({
      key: c.key, name: nameOfCall(c), under: whence(c.origin, c.country),
      state: <Status tone={c.dates ? "warning" : "success"}>{c.dates ? `${format.number(c.dates)} late` : "Nothing is late"}</Status>,
      ways: <To href={to.supplier(c.key, months)}>{SAYS.open.supplier}</To>,
    });
    const free = freedBy(of, other, beside);
    const all = free.a.length + free.b.length + free.both.length;
    const V = VERDICT.suppliers;
    const said = (n: number) => format.count(n, ORDERS);
    return (
      <>
        <Facing
          kind="supplier" a={head(one)} b={head(other)} hints={hints} onPick={onPick} onSwap={onSwap}
          choices={calls.map((c) => ({ value: c.key, label: nameOfCall(c), tone: c.dates ? "warning" as const : undefined }))}
          facts={supplierFacts(one, other, format)}
          verdict={all ? `${V.alone(nameOfCall(one), said(free.a.length), nameOfCall(other), said(free.b.length))} ${V.together(said(all))}` : V.none}
        />
        {all > 0 && (
          <Box wide title={BOX.frees}>
            <div className="nx-vs-frees">
              <span aria-hidden>{([["a", free.a.length], ["both", free.both.length], ["b", free.b.length]] as const).map(([k, n]) => n > 0 && <i key={k} data-is={k} style={{ flexGrow: n, flexBasis: 0 }}>{format.number(n)}</i>)}</span>
              <ul>{([["a", BOX.alone(nameOfCall(one)), free.a.length], ["both", BOX.together, free.both.length], ["b", BOX.alone(nameOfCall(other)), free.b.length]] as const).map(([k, name, n]) => <li key={k} data-is={k}><i aria-hidden />{name}: <b>{said(n)}</b></li>)}</ul>
            </div>
          </Box>
        )}
        <div className="nx-vs-two">{([[one, of], [other, beside]] as const).map(([c, d]) => <Asked key={c.key} c={c} d={d} months={months} />)}</div>
        <Box wide title={`${BOX.wait}${free.wait.length ? ` (${format.number(free.wait.length)})` : ""}`}>
          {!free.wait.length ? <p>{BOX.waitNone}</p> : (
            <div className="hd-scroll nx-vs-long" tabIndex={0} role="group" aria-label={BOX.wait}>
              <table className="hd-table hd-table-auto">
                <thead><tr><th scope="col">{BOX.order}</th><th scope="col">{BOX.start}</th><th scope="col">{BOX.besides}</th></tr></thead>
                <tbody>{free.wait.map((o) => <tr key={o.n}><th scope="row"><ToOrder of={o} months={months} /></th><td>{format.date(o.start)}</td><td>{o.also.filter((k) => k.key !== other.key).map((k) => k.name).join(", ") || BOX.nobody}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </Box>
      </>
    );
  });
}
/** One without a name is known by its purchase order. */
const nameOfCall = (c: Call) => (c.key.startsWith("supplier:") ? c.supplier : `${c.supplier}, ${c.key.slice(c.key.indexOf(":") + 1)}`);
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
    <Box title={BOX.asked(nameOfCall(c))}>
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
