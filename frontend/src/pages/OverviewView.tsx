import { Badge, Button, Empty, Failed, Link, Loading, Segmented, Select, Tooltip, useHadi, useMedia } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { CircleCheck, CircleX, ClockAlert, FastForward, ShieldQuestionMark, ShoppingCart } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { isOpen, to } from "../addresses";
import { overview, type Critical, type LateSupplier, type Overview } from "../api/overview";
import { readinessExcel, type State } from "../api/orders";
import { useAnswer, useList, useView, type ListState } from "../hooks";
import { To, Top, useExcel, Waits, type PageProps } from "../parts";
import { inList } from "../quantity";
import { isOn } from "../switches";
import { DAYS, MATERIALS, ORDERS, type Tone } from "../words";
import { ACTIONS, SUPPLIERS } from "../words/buying";
import { STATE, UNCONFIRMED } from "../words/orders";
import { CHART, COVERS, CRITICAL, FIRST, FROM, HEADS, OF_MATERIALS, OF_ORDERS, OVERDUE, span, SPANS, TONE } from "../words/overview";
import { TO_DO } from "../words/shortages";

/** In the address: the orders without a product group. */
const NO_GROUP = "-";
const STATES = Object.keys(STATE) as State[];

/** The first page: how many orders and materials stand where, and with whom to begin (p17). Each figure opens the rows it counts. */
export function OverviewView({ plan, active, user, onStop }: PageProps) {
  const view = useView();
  const { format } = useHadi();
  const excel = useExcel(onStop);
  const months = SPANS.find((m) => String(m) === view.get("months")) ?? plan.defaultMonths;
  const group = view.get("group");
  const all = !!view.get("all");
  const { spot } = useList("overview", plan.revision, String(months));
  const { data, error, busy, old, again, waits } = useAnswer(`${plan.revision} ${months} ${all}`, () => overview(plan.revision, months, all), onStop);
  const box = useSpotOf(spot, !!data);

  const chosen = (data?.readiness ?? []).filter((x) => !group || (x.group || NO_GROUP) === group);
  const count = chosen.reduce((sum, x) => sum + x.orders, 0);
  const write = () => excel.write(count, ORDERS, () => readinessExcel(plan.revision, months, group ? (group === NO_GROUP ? "" : group) : undefined));

  const body = () => {
    if (waits) return <Waits of={waits} mayPublish={user.mayPublish} />;
    if (error && error.code !== "stale" && !busy) return <div className="nx-scroll"><Failed title="The overview could not be read" onRetry={again}>{error.message}</Failed></div>;
    if (!data) return <div className="nx-scroll"><Loading rows={12} /></div>;
    const [orders, materials] = [data.months.orders, data.months.materials].map((of) => [format.month(of[0]), format.month(of.at(-1))].filter((m, i, both) => both.indexOf(m) === i).join(" to "));
    return (
      <div ref={box} className="nx-scroll nx-over" aria-busy={busy} data-old={old || undefined}>
        <p className="hd-note">{COVERS(orders!, orders === materials ? undefined : materials)}</p>
        <Cards of={data} />
        <div className="nx-over-first">
          <Readiness of={data} group={group} count={count} onGroup={(g) => view.set({ group: g || null })} />
          <Suppliers of={data} />
        </div>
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
            <Segmented
              label="Period"
              value={String(months)}
              onChange={(m) => view.set({ months: Number(m) === plan.defaultMonths ? null : m })}
              options={SPANS.map((m) => ({ value: String(m), label: span(m, format.month(active.cutoff).split(" ")[0]!) }))}
            />
          }
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
          excel={isOn("excel") ? { onWrite: write, busy: excel.busy } : undefined}
          fault={excel.fault}
        />
      }
      table={body()}
    />
  );
}

/** Back finds the page where it was left, as `useSpot` does for a list. */
function useSpotOf(spot: ListState["spot"], there: boolean) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const room = box.current;
    if (!room || !there) return;
    room.scrollTop = spot.get().top;
    const moved = () => spot.put(room.scrollTop, 0);
    room.addEventListener("scroll", moved, { passive: true });
    return () => room.removeEventListener("scroll", moved);
  }, [spot, there]);
  return box;
}

const lengths = (of: Overview) => ({ orders: of.months.orders.length, materials: of.months.materials.length });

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
    <Card icon={icon} tone={TONE[id]} name={ACTIONS[id].label} n={pairs[id]} says={OF_MATERIALS[id][pairs[id] === 1 ? "one" : "other"]} href={to.procurement({ view: "material", action: id, months: months.materials })} />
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
function Box({ id, title, note, end, foot, children }: { id: string; title: string; note?: string; end?: ReactNode; foot?: ReactNode; children: ReactNode }) {
  return (
    <section className="nx-over-box" aria-labelledby={id}>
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
function Readiness({ of, group, count, onGroup }: { of: Overview; group: string; count: number; onGroup: (group: string) => void }) {
  const id = useId();
  const { format } = useHadi();
  const { orders: months } = lengths(of);
  const groups = [...new Set(of.readiness.map((x) => x.group || NO_GROUP))];
  // One that these months do not have stays chosen, and the chart says that it has no order.
  if (group && !groups.includes(group)) groups.push(group);
  const bars = STATES.map((state) => {
    const here = of.readiness.filter((x) => x.state === state && (!group || (x.group || NO_GROUP) === group));
    return { state, n: here.reduce((sum, x) => sum + x.orders, 0), waits: here.reduce((sum, x) => sum + x.unconfirmed, 0) };
  });
  const most = Math.max(...bars.map((b) => b.n));
  const part = (n: number, of?: "waits") => n > 0 && <i data-of={of} style={{ inlineSize: `${(100 * n) / most}%` }} />;
  const chosen = { months, group: group || undefined };
  const all = format.count(count, ORDERS);
  return (
    <Box
      id={id}
      title={CHART.title(all)}
      end={
        <Select
          aria-label={CHART.pick}
          value={group}
          onChange={(e) => onGroup(e.target.value)}
          options={[{ value: "", label: CHART.all }, ...groups.map((g) => ({ value: g, label: g === NO_GROUP ? CHART.none : g }))]}
        />
      }
    >
      {count === 0 ? (
        <Empty title={group ? CHART.emptyGroup : CHART.empty} />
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

/** The table of a box: a short list in an order of its own, so nothing in it is sorted or filtered. */
const Ranked = ({ of, heads, children }: { of: string; heads: [name: string, number?: "number"][]; children: ReactNode }) => (
  <div className="hd-scroll">
    <table className="hd-table hd-table-auto" aria-labelledby={of}>
      <thead><tr>{heads.map(([name, kind]) => <th key={name} scope="col" data-kind={kind}>{name}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);

function Suppliers({ of }: { of: Overview }) {
  const id = useId();
  const { format } = useHadi();
  const { materials: months } = lengths(of);
  const { count, rows } = of.suppliers;
  /** Where the file names none, each purchase order or transfer is a row: its number tells them apart. */
  const name = (s: LateSupplier) => (s.key.startsWith("supplier:") ? s.supplier : `${s.supplier}, ${s.key.slice(s.key.indexOf(":") + 1)}`);
  return (
    <Box
      id={id}
      title={OVERDUE.label}
      note={count ? OVERDUE.order : undefined}
      foot={count > 0 && <><span>{rows.length} of {format.count(count, SUPPLIERS)}</span><To href={to.procurement({ action: "late", months })}>{OVERDUE.all}</To></>}
    >
      {!count ? (
        <Empty title={OVERDUE.empty} />
      ) : (
        <Ranked of={id} heads={[["Supplier"], ["Late lines", "number"], ["Oldest", "number"], [OVERDUE.wait, "number"]]}>
          {rows.map((s) => (
            <tr key={s.key}>
              <th scope="row"><To href={to.procurement({ action: "late", months, open: s.key })} or={name(s)}>{name(s)}</To><small>{FROM[s.origin](s.country)}</small></th>
              <td data-kind="number"><b>{format.number(s.lines)}</b></td>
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
        <Ranked of={id} heads={[["Material"], ["What to do"], [small ? "Orders" : "Affected orders", "number"], ...(small ? [] : [["Earliest need", "number"] as [string, "number"]])]}>
          {rows.map((m) => (
            <tr key={`${m.code}|${m.uom}`}>
              <th scope="row"><To href={to.material(m, months)} or={m.code}>{m.code}</To><small className="nx-one" title={m.name}>{m.name}</small></th>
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
        <Badge tone={TONE[first.kind]}>{TO_DO[first.kind].label}</Badge>
        {more.length > 0 && <span className="nx-more hd-note" title={names}><span aria-hidden>+{more.length}</span><span className="hd-sr">and {names}</span></span>}
      </span>
      <small>{first.qty === null ? (first.kind === "data" ? CRITICAL.fault : CRITICAL.differ) : `${inList(first.qty)} ${of.uom}`}</small>
    </>
  );
}
