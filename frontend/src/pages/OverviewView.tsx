import { Badge, Button, Empty, Failed, Link, Loading, Segmented, Tooltip, useHadi, useMedia } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { CircleCheck, CircleX, ClockAlert, FastForward, ShieldQuestionMark, ShoppingCart } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { isOpen, to } from "../addresses";
import { overview, type Critical, type LateSupplier, type Overview } from "../api/overview";
import { readinessExcel, type State } from "../api/orders";
import { Chooser } from "../Chooser";
import { useAnswer, useView } from "../hooks";
import { Plot, type Drawn } from "../Plot";
import { outside, Taken, To, Top, useExcel, Waits, type PageProps } from "../parts";
import { inList } from "../quantity";
import { asked, countOf, monthsAfter, monthsIn, rangeOf, type Months } from "../range";
import { among, partsOf } from "../several";
import { isOn } from "../switches";
import { DAYS, GROUP, MATERIALS, NONE, ORDERS, type Tone } from "../words";
import { ACTIONS, FIRST, TO_DO } from "../words/actions";
import { SUPPLIERS, whence } from "../words/buying";
import { STATE, UNCONFIRMED } from "../words/orders";
import { BELOW, CHART, COVERS, CRITICAL, HEADS, NEEDED, OF_MATERIALS, OF_ORDERS, OVERDUE, OWN, span, SPANS, STARTS } from "../words/overview";

const STATES = Object.keys(STATE) as State[];

/** The first page: how many orders and materials stand where, and with whom to begin (p17). Each figure opens the rows it counts. */
export function OverviewView({ plan, active, user, onStop }: PageProps) {
  const view = useView();
  const { format } = useHadi();
  const excel = useExcel(onStop);
  const own = !!view.get("from");
  // Without a first month of its own only the three periods of the page. A link with another number opens the usual one.
  const months: Months = own ? monthsIn(view.get, plan.defaultMonths) : (SPANS.find((m) => m === countOf(view.get("months"))) ?? plan.defaultMonths);
  const group = view.get("group");
  const all = !!view.get("all");
  const answer = useAnswer(`${plan.revision} ${months} ${all}`, () => overview(plan.revision, months, all), onStop);
  const { data, error, busy, old, again, waits } = answer;

  const inGroup = among(group);
  const chosen = (data?.readiness ?? []).filter((x) => inGroup(x.group || NONE));
  const count = chosen.reduce((sum, x) => sum + x.orders, 0);
  const write = () => excel.write(count, ORDERS, () => readinessExcel(plan.revision, months, group ? partsOf(group).map((g) => (g === NONE ? "" : g)) : undefined));

  const body = () => {
    if (waits) return <Waits of={waits} mayPublish={user.mayPublish} />;
    const instead = outside(months, plan, active, answer, view.set);
    if (instead) return <div className="nx-scroll">{instead}</div>;
    if (error && error.code !== "stale" && !busy) return <div className="nx-scroll"><Failed title="The overview could not be read" onRetry={again}>{error.message}</Failed></div>;
    if (!data) return <div className="nx-scroll"><Loading rows={12} /></div>;
    const [orders, materials] = [data.months.orders, data.months.materials].map((of) => [format.month(of[0]), format.month(of.at(-1))].filter((m, i, both) => both.indexOf(m) === i).join(" to "));
    // Beside a chart stands only what fills its height: one month or no order has nothing to spread, and a few suppliers would leave a hole.
    const single = data.months.orders.length === 1 || !data.orders.all;
    const few = data.suppliers.rows.length < 5 || !data.below.some(Boolean);
    return (
      <div className="nx-scroll nx-over" aria-busy={busy} data-old={old || undefined}>
        <p className="hd-note">{COVERS(orders!, orders === materials ? undefined : materials, typeof lengths(data).orders !== "number")}</p>
        <Cards of={data} />
        <Readiness of={data} whole={single} group={group} count={count} onGroup={(g) => view.set({ group: g || null })} />
        {!single && <Starts of={data} />}
        <Suppliers of={data} whole={few} />
        <Below of={data} whole={few} />
        <Materials of={data} all={all} onAll={(on) => view.set({ all: on ? "1" : null })} />
      </div>
    );
  };
  return (
    <DataPage
      title="Overview"
      strip={
        <Top
          title="Overview"
          views={
            <>
              <Segmented
                label="Period"
                value={own ? OWN.id : String(months)}
                onChange={(m) => view.set(m === OWN.id ? { from: active.cutoff.slice(0, 7), months: String(months) } : { from: null, months: Number(m) === plan.defaultMonths ? null : m })}
                options={[...SPANS.map((m) => ({ value: String(m), label: span(m, format.month(active.cutoff).split(" ")[0]!) })), { value: OWN.id, label: OWN.label }]}
              />
              {own && <Own of={months} cutoff={active.cutoff} onChange={(from, count) => view.set({ from, months: String(count) })} />}
            </>
          }
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
          months={months}
          excel={isOn("excel") ? { onWrite: write, busy: excel.busy } : undefined}
          fault={excel.fault}
        />
      }
      table={body()}
    />
  );
}

/** The months of the figures, for the pages they open: the numbers of these, or the same range where it begins later. */
const lengths = ({ cutoff, months }: Overview): Record<"orders" | "materials", Months> => {
  const of = (all: string[]) => (all[0]!.slice(0, 7) > cutoff.slice(0, 7) ? rangeOf(all[0]!, all.length) : all.length);
  return { orders: of(months.orders), materials: of(months.materials) };
};

/** The first and the last month of a range of one's own (p17), out of those the plan has. */
function Own({ of, cutoff, onChange }: { of: Months; cutoff: string; onChange: (from: string, count: number) => void }) {
  const { format } = useHadi();
  const every = monthsAfter(cutoff);
  // What was chosen counts at once: the last month may be chosen before the page has taken the first one.
  const [now, setNow] = useState({ of, chosen: of });
  if (now.of !== of) setNow({ of, chosen: of });
  const { from, months: count } = asked(now.chosen);
  // Not there: an address from before, whose month the plan does not have. Nothing is chosen then, and the page says why.
  const first = every.findIndex((m) => m.slice(0, 7) === from);
  const last = first < 0 ? -1 : first + count - 1;
  const month = (m: string) => `${format.monthShort(m)} ${m.slice(0, 4)}`;
  const choose = (a: number, b: number) => {
    const [start, months] = [every[a]!.slice(0, 7), Math.max(a, b) - a + 1];
    setNow({ of, chosen: rangeOf(start, months) });
    onChange(start, months);
  };
  return (
    <span className="nx-over-own">
      <Chooser label={OWN.first} all={first < 0 ? OWN.first : undefined} value={first < 0 ? "" : String(first)} onChange={(v) => v && choose(Number(v), last < 0 ? 0 : Math.min(last, every.length - 1))} options={every.map((m, i) => ({ value: String(i), label: OWN.from(month(m)) }))} />
      <Chooser label={OWN.last} all={every[last] ? undefined : OWN.last} value={every[last] ? String(last) : ""} onChange={(v) => v && choose(Math.max(0, first), Number(v))} options={every.flatMap((m, i) => (i < first ? [] : [{ value: String(i), label: OWN.to(month(m)) }]))} />
    </span>
  );
}

/** What can be pressed as one whole. Nothing behind it, or its page not released: the same without a link. */
const Way = ({ href, className, tone, words, children }: { href: string | null; className: string; tone?: Tone; words?: string; children: ReactNode }) => {
  if (!href || !isOpen(href)) return <span className={className} data-tone={tone}>{children}</span>;
  const link = <Link className={className} href={href} data-tone={tone}>{children}</Link>;
  return words ? <Tooltip words={words}>{link}</Tooltip> : link;
};

function Cards({ of }: { of: Overview }) {
  const { format } = useHadi();
  const months = lengths(of);
  const { orders, pairs } = of;
  const every = format.count(orders.all, { one: "open order", other: "open orders" });
  const state = (id: "ready" | "short", icon: ReactNode) => (
    <Card icon={icon} tone={STATE[id].tone} name={STATE[id].label} n={orders[id]} says={OF_ORDERS[id](every)} href={to.orders({ view: id, months: months.orders })} />
  );
  const action = (id: keyof typeof OF_MATERIALS, icon: ReactNode) => (
    <Card icon={icon} tone={ACTIONS[id].tone} name={ACTIONS[id].label} n={pairs[id]} says={`${OF_MATERIALS[id][pairs[id] === 1 ? "one" : "other"]}${id === "late" && pairs.late ? `. ${NEEDED(format.number(of.needed), of.unsure ? format.number(of.unsure) : "")}` : ""}`} href={to.procurement({ view: "material", action: id, months: months.materials })} />
  );
  return (
    <div className="nx-over-cards">
      <Group title={HEADS.orders}>
        {state("ready", <CircleCheck />)}
        {state("short", <CircleX />)}
      </Group>
      <Group title={HEADS.materials}>
        {action("expedite", <FastForward />)}
        {action("late", <ClockAlert />)}
        {action("hold", <ShieldQuestionMark />)}
        {action("purchase", <ShoppingCart />)}
      </Group>
    </div>
  );
}
function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul>{children}</ul>
    </section>
  );
}
function Card({ icon, tone, name, n, says, href }: { icon: ReactNode; tone: Tone; name: string; n: number; says: string; href: string }) {
  const { format } = useHadi();
  return (
    <li>
      <Way href={n ? href : null} className="nx-over-card" tone={tone}>
        <span className="nx-over-name">{icon}{name}</span>{" "}
        <strong>{format.number(n)}</strong>{" "}
        <span className="hd-note">{says}</span>
      </Way>
    </li>
  );
}

/** A box of the page: its heading, what stands beside it, its content and its foot. */
function Box({ id, title, note, end, foot, whole, children }: { id: string; title: string; note?: string; end?: ReactNode; foot?: ReactNode; whole?: boolean; children: ReactNode }) {
  return (
    <section className="nx-over-box" data-whole={whole || undefined} aria-labelledby={id}>
      <header>
        <h2 id={id}>{title}</h2>
        {note && <span className="hd-note">{note}</span>}
        {end && <span className="hd-end">{end}</span>}
      </header>
      {children}
      {foot && <footer className="hd-table-foot">{foot}</footer>}
    </section>
  );
}

/** One bar for each state of page 12, on one scale. Its name and its number stand beside it, so the colour only repeats them. */
function Readiness({ of, whole, group, count, onGroup }: { of: Overview; whole: boolean; group: string; count: number; onGroup: (group: string) => void }) {
  const id = useId();
  const { format } = useHadi();
  const { orders: months } = lengths(of);
  const groups = [...new Set(of.readiness.map((x) => x.group || NONE))];
  // One that these months do not have stays chosen, and the chart says that it has no order.
  groups.push(...partsOf(group).filter((g) => !groups.includes(g)));
  const inGroup = among(group);
  const bars = STATES.map((state) => {
    const here = of.readiness.filter((x) => x.state === state && inGroup(x.group || NONE));
    return { state, n: here.reduce((sum, x) => sum + x.orders, 0), waits: here.reduce((sum, x) => sum + x.unconfirmed, 0) };
  });
  const most = Math.max(...bars.map((b) => b.n));
  const part = (n: number, of?: "waits") => n > 0 && <i data-of={of} style={{ inlineSize: `${(100 * n) / most}%` }} />;
  const chosen = { months, group: group || undefined };
  const all = format.count(count, ORDERS);
  return (
    <Box
      whole={whole}
      id={id}
      title={CHART.title(all)}
      end={
        <Chooser
          label={CHART.pick}
          several={GROUP.several}
          value={group}
          onChange={onGroup}
          all={GROUP.all}
          options={groups.map((g) => ({ value: g, label: g === NONE ? GROUP.none : g }))}
        />
      }
    >
      {count === 0 ? (
        <Empty title={group ? CHART.emptyGroup(partsOf(group).length) : CHART.empty} />
      ) : (
        <ul className="nx-over-bars">
          {bars.map(({ state, n, waits }) => (
            <li key={state} data-tone={STATE[state].tone}>
              <Way href={n ? to.orders({ ...chosen, view: state }) : null} className="nx-over-bar" words={`${CHART.share(format.number(n), all)}. ${STATE[state].means}`}>
                <span>{STATE[state].label}</span>{" "}
                <span className="nx-over-track" aria-hidden>{part(waits, "waits")}{part(n - waits)}</span>
                <b>{format.number(n)}</b>
              </Way>
              {waits > 0 && (
                <p className="hd-note">
                  <i data-of="waits" aria-hidden />
                  <span><To href={to.orders({ ...chosen, view: state, unconfirmed: true })} or={CHART.waits(format.number(waits), UNCONFIRMED)}>{CHART.waits(format.number(waits), UNCONFIRMED)}</To></span>
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="hd-note">{CHART.alone(isOn("excel"))}</p>
    </Box>
  );
}

/** One month of a chart as an address says it. The first one of the files goes by its number, and so has what is from before. */
const alone = (month: string, cutoff: string): Months => (month.slice(0, 7) === cutoff.slice(0, 7) ? 1 : rangeOf(month, 1));
const LOOK: Record<State, Drawn["look"]> = { data: "check", short: "less", late: "unsure", covered: "ahead", ready: "good", none: "need" };

/** When the orders start, and how ready those of each month are: the bars beside it, spread over the months. */
function Starts({ of }: { of: Overview }) {
  const { format } = useHadi();
  const go = useNavigate();
  const months = of.months.orders;
  const drawn = STATES.toReversed().flatMap((state): Drawn[] => {
    const values = of.starts.map((month) => month[state] ?? 0);
    return values.some(Boolean) ? [{ name: STATE[state].label, as: "bar", stack: "orders", look: LOOK[state], values }] : [];
  });
  const count = drawn.reduce((sum, s) => sum + s.values.reduce<number>((a, b) => a + b!, 0), 0);
  const without = of.orders.all - count;
  const href = (i: number) => to.orders({ view: "all", months: alone(months[i]!, of.cutoff) });
  return (
    <Plot
      grow
      title={count ? STARTS.title(format.count(count, ORDERS)) : STARTS.empty}
      labels={months.map((m) => format.monthShort(m))}
      series={drawn}
      onOpen={isOpen(href(0)) ? (i) => void go(href(i)) : undefined}
      note={[alone(months[0]!, of.cutoff) === 1 && STARTS.first(format.month(months[0])), without > 0 && STARTS.without(format.count(without, ORDERS), without === 1), isOpen(href(0)) && STARTS.press].filter(Boolean).join(" ")}
    />
  );
}

/** How many materials are below zero, month by month. */
function Below({ of, whole }: { of: Overview; whole: boolean }) {
  const { format } = useHadi();
  const go = useNavigate();
  const months = of.months.materials;
  const id = useId();
  const most = Math.max(...of.below);
  if (!most) return <Box whole={whole} id={id} title={BELOW.label}><Empty title={BELOW.none} /></Box>;
  const href = (i: number) => to.runShort(alone(months[i]!, of.cutoff));
  return (
    <Plot
      grow
      whole={whole}
      title={BELOW.most(format.count(most, MATERIALS), most === 1, format.month(months[of.below.indexOf(most)]))}
      labels={months.map((m) => format.monthShort(m))}
      series={[{ name: BELOW.label, as: "bar", look: "less", values: of.below }]}
      onOpen={(i) => void go(href(i))}
      note={`${BELOW.means} ${BELOW.press}`}
    />
  );
}

/** The table of a box: a short list in an order of its own, so nothing in it is sorted or filtered. */
const Ranked = ({ of, heads, children }: { of: string; heads: [name: string, number?: "number"][]; children: ReactNode }) => (
  <div className="hd-scroll">
    <table className="hd-table hd-table-auto" aria-labelledby={of}>
      <thead><tr>{heads.map(([name, kind]) => <th key={name} scope="col" data-kind={kind}>{name}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);

function Suppliers({ of, whole }: { of: Overview; whole: boolean }) {
  const id = useId();
  const { format } = useHadi();
  const small = useMedia("(max-width: 640px)");
  const { materials: months } = lengths(of);
  const { count, rows } = of.suppliers;
  /** Where the file names none, each purchase order or transfer is a row: its number tells them apart. */
  const name = (s: LateSupplier) => (s.key.startsWith("supplier:") ? s.supplier : `${s.supplier}, ${s.key.slice(s.key.indexOf(":") + 1)}`);
  return (
    <Box
      whole={whole}
      id={id}
      title={OVERDUE.label}
      note={count ? OVERDUE.order : undefined}
      foot={count > 0 && <><span>{rows.length} of {format.count(count, SUPPLIERS)}</span><To href={to.procurement({ action: "late", months })}>{OVERDUE.all}</To></>}
    >
      {!count ? (
        <Empty title={OVERDUE.empty} />
      ) : (
        <Ranked of={id} heads={[["Supplier"], [small ? "Lines" : "Late lines", "number"], ["Oldest", "number"], [small ? "Orders" : OVERDUE.wait, "number"]]}>
          {rows.map((s) => (
            <tr key={s.key}>
              <th scope="row"><To href={to.procurement({ action: "late", months, supplier: s.key, open: s.key })} or={name(s)}>{name(s)}</To><small>{whence(s.origin, s.country)}</small></th>
              <td data-kind="number"><span className="nx-over-lines"><i aria-hidden style={{ inlineSize: `${(100 * s.lines) / rows[0]!.lines}%` }} /><b>{format.number(s.lines)}</b></span></td>
              <td data-kind="number">{format.count(s.oldest, DAYS)}</td>
              <td data-kind="number">{s.ordersForLate ? <To href={to.orders({ months, held: s.key, kind: "confirm" })} or={format.number(s.ordersForLate)}><span className="hd-sr">{OVERDUE.waitFor(name(s))}</span>{format.number(s.ordersForLate)}</To> : 0}</td>
            </tr>
          ))}
        </Ranked>
      )}
    </Box>
  );
}

function Materials({ of, all, onAll }: { of: Overview; all: boolean; onAll: (on: boolean) => void }) {
  const id = useId();
  const { format } = useHadi();
  const small = useMedia("(max-width: 640px)");
  const { materials: months } = lengths(of);
  const { count, rows } = of.critical;
  return (
    <Box
      whole
      id={id}
      title={CRITICAL.label}
      note={count ? CRITICAL.order : undefined}
      foot={
        count > 0 && (
          <>
            <span>{rows.length} of {format.count(count, MATERIALS)}</span>
            {(rows.length < count || all) && <Button variant="quiet" onClick={() => onAll(!all)}>{all ? "Show the first ten" : `Show all ${format.number(count)}`}</Button>}
            <span className="nx-over-means">{CRITICAL.means}</span>
          </>
        )
      }
    >
      {!count ? (
        <Empty title={CRITICAL.empty} />
      ) : (
        <Ranked of={id} heads={[["Material"], ["What to do"], [small ? "Orders" : "Affected orders", "number"], ...(small ? [] : [["First affected start", "number"] as [string, "number"]])]}>
          {rows.map((m) => (
            <tr key={`${m.code}|${m.uom}`}>
              <th scope="row"><To href={to.short(m, months)} or={m.code}>{m.code}</To><small className="nx-one" title={m.name}>{m.name}</small>{!!m.off && <small><Taken off={m.off} /></small>}</th>
              <td><ToDo of={m} />{small && <small>needed {format.date(m.first)}</small>}</td>
              <td data-kind="number"><b>{format.number(m.orders)}</b></td>
              {!small && <td data-kind="number">{format.date(m.first)}</td>}
            </tr>
          ))}
        </Ranked>
      )}
    </Box>
  );
}
/** One action in full with its quantity, and how many more there are. */
function ToDo({ of }: { of: Critical }) {
  const [first, ...more] = of.actions.toSorted((a, b) => Number(a.qty === 0) - Number(b.qty === 0) || FIRST.indexOf(a.kind) - FIRST.indexOf(b.kind));
  if (!first) return null;
  const names = more.map((a) => TO_DO[a.kind].label).join(", ");
  return (
    <>
      <span className="nx-actions">
        <Badge tone={TO_DO[first.kind].tone}>{TO_DO[first.kind].label}</Badge>
        {more.length > 0 && <span className="nx-more hd-note" title={names}><span aria-hidden>+{more.length}</span><span className="hd-sr">and {names}</span></span>}
      </span>
      <small>{first.qty === null ? (first.kind === "data" ? CRITICAL.fault : CRITICAL.differ) : `${inList(first.qty)} ${of.uom}`}</small>
    </>
  );
}
