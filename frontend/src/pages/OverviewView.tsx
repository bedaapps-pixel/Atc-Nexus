import { Badge, Button, Empty, Failed, IconButton, Link, Loading, Segmented, Tooltip, useHadi, useMedia } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { MonitorPlay } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { isOpen, to } from "../addresses";
import { board as readBoard, type Board } from "../api/board";
import { overview, type Critical, type Overview } from "../api/overview";
import { readinessExcel, type State } from "../api/orders";
import { Chooser } from "../Chooser";
import { chosen as ordersOf, groupOf, groupsOf, nameOf, PARTS, readyOver, type Part } from "../board";
import { dims, useAnswer, useLoad, useView, useWhileSeen, useWindow } from "../hooks";
import { Morning, useMorning } from "../Morning";
import { Excel, outside, Taken, To, Top, useExcel, Waits, type PageProps } from "../parts";
import { inList } from "../quantity";
import { asked, countOf, monthsAfter, monthsIn, rangeOf, spanOf, type Months } from "../range";
import { fillScreen } from "../screen";
import { among, partsOf } from "../several";
import { isOn } from "../switches";
import { DAYS, GROUP, MATERIALS, NONE, ORDERS } from "../words";
import { ofGroup, ofPairs, ofReady, ofShortOrders } from "../tells/overview";
import { telling } from "../tells/told";
import { ACTIONS, TO_DO, urgent } from "../words/actions";
import { SUPPLIERS, whence } from "../words/buying";
import { STATE, UNCONFIRMED } from "../words/orders";
import { BAND, CHART, COVERS, CRITICAL, GROUPS_OF, GROUP_PICK, NEEDED, OF_MATERIALS, OF_SHORT, OVERDUE, OWN, PART, span, SPANS, WAYS, WHOLE_PLANT } from "../words/overview";
import { SCREEN } from "../words/screen";
import { ByAnswer } from "./OverviewFlow";
import type { Behind } from "./OverviewOrders";
import { ByWeek } from "./OverviewWeeks";

const STATES = Object.keys(STATE) as State[];
/** Before the name of a product group that was pressed, in the address. */
const OF_GROUP = "group:";

/** The first page: where the orders and materials stand, whose answer frees the most, and what each week brings (p17, T129). */
export function OverviewView({ plan, active, user, onStop }: PageProps) {
  const view = useView();
  const go = useNavigate();
  const { format } = useHadi();
  const excel = useExcel(onStop);
  const small = useWindow("(max-width: 900px)");
  const own = !!view.get("from");
  // Without a first month of its own only the three periods of the page. A link with another number opens the usual one.
  const months: Months = own ? monthsIn(view.get, plan.defaultMonths) : (SPANS.find((m) => m === countOf(view.get("months"))) ?? plan.defaultMonths);
  const group = view.get("group");
  const all = !!view.get("all");
  const weeks = view.get("view") === "weeks";
  const answer = useAnswer(`${plan.revision} ${months} ${all}`, () => overview(plan.revision, months, all), onStop);
  const { data, error, busy, again, waits } = answer;
  // The figures come first; what the drawing is made of comes beside them.
  const drawn = useLoad(waits ? null : `${plan.revision} ${months}`, () => readBoard(plan.revision, months), onStop);
  // Older plans are still judged. What is in sight stays, also when nobody answers, until all of them are there.
  useWhileSeen(() => void readBoard(plan.revision, months).then((b) => { if (!b.pending) drawn.again(); }, () => undefined), drawn.data?.pending ? 30_000 : null);
  const summary = useMorning(plan.revision, onStop);

  const inGroup = among(group);
  const chosen = (data?.readiness ?? []).filter((x) => inGroup(x.group || NONE));
  const count = chosen.reduce((sum, x) => sum + x.orders, 0);
  const groups = [...new Set((data?.readiness ?? []).map((x) => x.group || NONE))];
  // One that these months do not have stays chosen, and the page says that it has no order.
  groups.push(...partsOf(group).filter((g) => !groups.includes(g)));
  const write = () => excel.write(count, ORDERS, () => readinessExcel(plan.revision, months, group ? partsOf(group).map(groupOf) : undefined));

  const body = () => {
    if (waits) return <Waits of={waits} mayPublish={user.mayPublish} />;
    const instead = outside(months, plan, active, answer, view.set);
    if (instead) return <div className="nx-scroll">{instead}</div>;
    if (error && error.code !== "stale" && !busy) return <div className="nx-scroll"><Failed title="The overview could not be read" onRetry={again}>{error.message}</Failed></div>;
    if (!data) return <div className="nx-scroll"><Loading rows={12} /></div>;
    const [orders, materials] = [data.months.orders, data.months.materials].map((of) => [format.month(of[0]), format.month(of.at(-1))].filter((m, i, both) => both.indexOf(m) === i).join(" to "));
    // Of other months than the figures, and nothing better comes: then it is said, and not drawn.
    const failed = drawn.error && !drawn.busy ? drawn.error : null;
    const board = failed ? null : drawn.data;
    const pressed = view.open?.startsWith(OF_GROUP) ? view.open.slice(OF_GROUP.length) : null;
    const reach = lengths(data).orders;
    const theirs = board && pressed ? ordersOf(board, pressed) : [];
    const behind: Behind | null = pressed && theirs.length ? { title: groupOf(pressed) || GROUP.none, rows: theirs, href: to.orders({ view: "all", months: reach, group: pressed }) } : null;
    const band = (freed: number) => (
      <>
        <Band of={data} rows={chosen} board={board} group={group} freed={freed} />
        {small && !weeks && <Readiness of={data} group={group} count={count} />}
      </>
    );
    const given = board && count > 0 && { board, group, months: reach, view, pressed: behind, onStop };
    return (
      // Without an order nothing in it takes the keyboard, so the page itself does: it is longer than a phone.
      <div className="nx-scroll nx-over" {...(count ? {} : { tabIndex: 0, role: "group", "aria-label": "Overview" })} aria-busy={busy || drawn.busy} data-old={dims(answer) || dims(drawn) || undefined}>
        <Morning of={summary} />
        <div className="nx-first">
          <p className="hd-note">{COVERS(orders!, orders === materials ? undefined : materials, typeof reach !== "number")}</p>
          {isOn("excel") && <Excel onWrite={write} busy={excel.busy} />}
        </div>
        {given && !weeks ? (
          <ByAnswer {...given}>{band}</ByAnswer>
        ) : (
          <>
            {band(0)}
            {given ? (
              <ByWeek {...given} />
            ) : (
              <section className="nx-over-box nx-over-wait">
                {board ? <Empty title={group ? CHART.emptyGroup(partsOf(group).length) : CHART.empty} /> : failed ? <Failed title="The orders could not be read" onRetry={drawn.again}>{failed.message}</Failed> : <Loading rows={10} />}
              </section>
            )}
          </>
        )}
        <div className="nx-over-below" data-all={all || undefined}>
          <Materials of={data} all={all} plant={!!group} onAll={(on) => view.set({ all: on ? "1" : null })} />
          <Suppliers of={data} plant={!!group} />
          <Groups rows={chosen} open={pressed} onOpen={board && ((g) => (pressed === g ? view.close() : view.show(OF_GROUP + g)))} />
        </div>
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
              <Segmented label="View" value={weeks ? "weeks" : "answers"} onChange={(v) => view.set({ view: v === "weeks" ? v : null, open: null })} options={Object.entries(WAYS).map(([value, label]) => ({ value, label }))} />
              <Segmented
                label="Period"
                value={own ? OWN.id : String(months)}
                onChange={(m) => view.set(m === OWN.id ? { from: active.cutoff.slice(0, 7), months: String(months) } : { from: null, months: Number(m) === plan.defaultMonths ? null : m })}
                options={[...SPANS.map((m) => ({ value: String(m), label: span(m, format.month(active.cutoff).split(" ")[0]!) })), { value: OWN.id, label: OWN.label }]}
              />
              {own && <Own of={months} cutoff={active.cutoff} onChange={(from, count) => view.set({ from, months: String(count) })} />}
              <Chooser
                className="nx-group-pick"
                label={GROUP_PICK}
                several={GROUP.several}
                value={group}
                onChange={(g) => view.set({ group: g || null, open: null })}
                all={GROUP.all}
                options={groups.map((g) => ({ value: g, label: g === NONE ? GROUP.none : g }))}
              />
              {isOn("screen") && typeof months === "number" && !small && (
                <IconButton variant="quiet" icon={<MonitorPlay />} label={SCREEN.button} title={SCREEN.opens} onClick={() => { fillScreen(); void go(to.screen({ months: months === plan.defaultMonths ? undefined : months, group: group || undefined })); }} />
              )}
            </>
          }
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
          months={months}
          fault={excel.fault}
        />
      }
      table={body()}
    />
  );
}

/** The months of the figures, for the pages they open: the numbers of these, or the same range where it begins later. */
const lengths = ({ cutoff, months }: Overview): Record<"orders" | "materials", Months> => ({ orders: spanOf(months.orders, cutoff), materials: spanOf(months.materials, cutoff) });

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
const Way = ({ href, className, words, children }: { href: string | null; className: string; words?: string; children: ReactNode }) => {
  if (!href || !isOpen(href)) return <span className={className}>{children}</span>;
  const link = <Link className={className} href={href}>{children}</Link>;
  return words ? <Tooltip words={words}>{link}</Tooltip> : link;
};

// ------------------------------------------------------------------ the six figures

type Rows = Overview["readiness"];
const total = (rows: Rows) => rows.reduce((sum, x) => sum + x.orders, 0);
/** How many of them stand where: the states of page 12, with Data Issue in two. */
function byPart(rows: Rows): Record<Part, number> {
  const of = (state: State) => total(rows.filter((x) => x.state === state));
  const waits = rows.reduce((sum, x) => sum + x.unconfirmed, 0);
  return { ready: of("ready"), covered: of("covered"), late: of("late"), confirm: waits, short: of("short"), fix: of("data") - waits, none: of("none") };
}

/** What page 17 asks for, in one line: the one large figure, then the others. `freed`: what the ticked answers would add to it. */
function Band({ of, rows, board, group, freed }: { of: Overview; rows: Rows; board: Board | null; group: string; freed: number }) {
  const { format } = useHadi();
  const months = lengths(of);
  const { pairs } = of;
  const at = { months: months.orders, group: group || undefined };
  const [ready, short] = (["ready", "short"] as const).map((state) => total(rows.filter((x) => x.state === state)));
  const plans = readyOver(board, group);
  const before = plans.at(-2);
  const than = before && ready! - before.n;
  const plant = group ? ` (${WHOLE_PLANT})` : "";
  const materials = (["purchase", "late", "expedite", "hold"] as const).map((id) => ({
    id,
    part: ACTIONS[id].part,
    name: ACTIONS[id].label,
    n: pairs[id],
    says: `${OF_MATERIALS[id][pairs[id] === 1 ? "one" : "other"]}${id === "late" && pairs.late ? `, ${NEEDED(format.number(of.needed), of.unsure ? format.number(of.unsure) : "")}` : ""}${plant}`,
    href: to.procurement({ view: "material", action: id, months: months.materials }),
  }));
  return (
    <section className="nx-band" aria-label={BAND.label}>
      <div className="nx-hero">
        <div ref={telling(() => ofReady(byPart(rows), plans, format))}>
          <h2>{STATE.ready.label}</h2>
          <p><Way href={ready ? to.orders({ ...at, view: "ready" }) : null} className="nx-band-n"><strong>{format.number(ready)}</strong><span className="hd-sr"> {STATE.ready.label}</span></Way> <span>{BAND.of(format.count(total(rows), ORDERS))}</span></p>
          <p className="hd-note" aria-live="polite">
            {freed ? <b className="nx-more-ready">{BAND.would(format.number(freed))}</b> : than === undefined ? BAND.first(ready!) : than === 0 ? BAND.same(format.date(before!.day)) : BAND[than > 0 ? "more" : "fewer"](format.number(Math.abs(than)), format.date(before!.day))}
          </p>
        </div>
        {plans.length > 1 && <Trend plans={plans} />}
      </div>
      <ul>
        {[{ id: "short", part: "short" as Part, name: STATE.short.label, n: short!, says: OF_SHORT(short === 1), href: to.orders({ ...at, view: "short" }) }, ...materials].map((c) => (
          <li key={c.id} data-part={c.part} ref={telling(() => (c.id === "short" ? ofShortOrders(short!, total(rows), format) : ofPairs(c.id as keyof typeof OF_MATERIALS, c.n, of, format)))}>
            <h2><i aria-hidden />{c.name}</h2>
            <Way href={c.n ? c.href : null} className="nx-band-n"><strong>{format.number(c.n)}</strong><span className="hd-sr"> {c.name}</span></Way>
            <span className="hd-note">{c.says}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
/** Ready Now in the plans that are kept, the one in use last. Each has the same number of months, from its own day on. */
function Trend({ plans }: { plans: { day: string; n: number }[] }) {
  const { format } = useHadi();
  const [w, h] = [190, 58];
  const each = plans.map((p) => p.n);
  const [low, high] = [Math.min(...each) * 0.9, Math.max(...each)];
  const x = (i: number) => 6 + (i / (plans.length - 1)) * (w - 12);
  const y = (n: number) => h - 6 - ((n - low) / (high - low || 1)) * (h - 14);
  const line = each.map((n, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join("");
  const says = plans.map((p) => `${format.date(p.day)}: ${format.number(p.n)}`);
  return (
    <figure className="nx-trend">
      <svg viewBox={`0 0 ${w} ${h}`} width={w} role="img" aria-label={BAND.trend(says)}>
        <path d={`${line}L${x(plans.length - 1)} ${h}L${x(0)} ${h}Z`} data-area />
        <path d={line} />
        <circle cx={x(plans.length - 1)} cy={y(each.at(-1)!)} r={4.5} />
        {says.map((s, i) => <rect key={i} x={x(i) - w / plans.length / 2} width={w / plans.length} y={0} height={h} fill="transparent"><title>{s}</title></rect>)}
      </svg>
      <figcaption className="hd-note">{BAND.plans(plans.length)}</figcaption>
    </figure>
  );
}

// ------------------------------------------------------------------ under both views

/** A box of the page: its heading, its content and its foot. */
function Box({ id, title, note, foot, className = "", children }: { id: string; title: string; note?: string; foot?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`nx-over-box ${className}`} aria-labelledby={id}>
      <header>
        <h2 id={id}>{title}</h2>
        {note && <span className="hd-note">{note}</span>}
      </header>
      {children}
      {foot && <footer className="hd-table-foot">{foot}</footer>}
    </section>
  );
}

/** One bar for each state of page 12, on one scale: on a phone, where the flow has no room. */
function Readiness({ of, group, count }: { of: Overview; group: string; count: number }) {
  const id = useId();
  const { format } = useHadi();
  const inGroup = among(group);
  const bars = STATES.map((state) => {
    const here = of.readiness.filter((x) => x.state === state && inGroup(x.group || NONE));
    return { state, n: total(here), waits: here.reduce((sum, x) => sum + x.unconfirmed, 0) };
  });
  const most = Math.max(...bars.map((b) => b.n));
  const part = (n: number, of?: "waits") => n > 0 && <i data-of={of} style={{ inlineSize: `${(100 * n) / most}%` }} />;
  const chosen = { months: lengths(of).orders, group: group || undefined };
  const all = format.count(count, ORDERS);
  if (!count) return null;
  return (
    <Box id={id} title={CHART.title(all)}>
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
    </Box>
  );
}

/** Each product group in one bar, by where its orders stand. Pressed, they stand beside the view above. */
function Groups({ rows, open, onOpen }: { rows: Rows; open: string | null; onOpen: ((group: string) => void) | null }) {
  const id = useId();
  const { format } = useHadi();
  const groups = groupsOf(rows);
  const there = PARTS.filter((p) => groups.some((g) => g.parts[p]));
  return (
    <Box id={id} className="nx-groups-of" title={GROUPS_OF.label} note={GROUPS_OF.order}>
      {!groups.length ? (
        <Empty title={GROUPS_OF.empty} />
      ) : (
        <ul className="nx-group-bars" data-few={groups.length <= 4 || undefined}>
          {groups.map(({ name, all, parts }) => (
            <li key={name} ref={telling(() => ofGroup(name || GROUP.none, parts, format))}>
              <button type="button" aria-pressed={open === (name || NONE)} disabled={!onOpen} onClick={() => onOpen?.(name || NONE)}>
                <span><b>{name || GROUP.none}</b> <span>{GROUPS_OF.ready(format.number(parts.ready), format.number(all))}</span></span>
                <span className="nx-stack" aria-hidden>{there.map((p) => parts[p] > 0 && <i key={p} data-part={p} style={{ flexGrow: parts[p] }} title={`${PART[p].label}: ${format.number(parts[p])}`} />)}</span>
                <span className="nx-key">{there.map((p) => parts[p] > 0 && <span key={p} data-part={p}><i aria-hidden />{PART[p].short} <b>{format.number(parts[p])}</b></span>)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Box>
  );
}

type Head = [name: string, number?: "number", means?: string];
/** The table of a box: a short list in an order of its own, so nothing in it is sorted or filtered. */
const Ranked = ({ of, heads, children }: { of: string; heads: Head[]; children: ReactNode }) => (
  <div className="hd-scroll">
    <table className="hd-table hd-table-auto" aria-labelledby={of}>
      <thead><tr>{heads.map(([name, kind, means]) => <th key={name} scope="col" data-kind={kind} title={means}>{name}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);

function Suppliers({ of, plant }: { of: Overview; plant: boolean }) {
  const id = useId();
  const { format } = useHadi();
  const small = useMedia("(max-width: 640px)");
  const { materials: months } = lengths(of);
  const { count, rows } = of.suppliers;
  return (
    <Box
      id={id}
      title={OVERDUE.label}
      note={count ? [OVERDUE.order, plant && WHOLE_PLANT].filter(Boolean).join(", ") : undefined}
      foot={count > 0 && <><span>{rows.length} of {format.count(count, SUPPLIERS)}</span><To href={to.procurement({ action: "late", months })}>{OVERDUE.all}</To></>}
    >
      {!count ? (
        <Empty title={OVERDUE.empty} />
      ) : (
        <Ranked of={id} heads={[["Supplier"], small ? ["Lines", "number", OVERDUE.lines] : ["Late lines", "number"], ["Oldest", "number"], ["Orders", "number", OVERDUE.wait]]}>
          {rows.map((s) => (
            <tr key={s.key}>
              <th scope="row"><To href={to.procurement({ action: "late", months, supplier: s.key, open: s.key })} or={nameOf(s)}>{nameOf(s)}</To><small>{whence(s.origin, s.country)}</small></th>
              <td data-kind="number"><b>{format.number(s.lines)}</b></td>
              <td data-kind="number">{format.count(s.oldest, DAYS)}</td>
              <td data-kind="number">{s.ordersForLate ? <To href={to.orders({ months, held: s.key, kind: "confirm" })} or={format.number(s.ordersForLate)}><span className="hd-sr">{OVERDUE.waitFor(nameOf(s))}</span>{format.number(s.ordersForLate)}</To> : 0}</td>
            </tr>
          ))}
        </Ranked>
      )}
    </Box>
  );
}

function Materials({ of, all, plant, onAll }: { of: Overview; all: boolean; plant: boolean; onAll: (on: boolean) => void }) {
  const id = useId();
  const { format } = useHadi();
  const small = useMedia("(max-width: 640px)");
  const { materials: months } = lengths(of);
  const { count, rows } = of.critical;
  return (
    <Box
      id={id}
      title={CRITICAL.label}
      note={count ? [CRITICAL.order, plant && WHOLE_PLANT].filter(Boolean).join(", ") : undefined}
      foot={
        count > 0 && (
          <>
            <span title={CRITICAL.means}>{rows.length} of {format.count(count, MATERIALS)}</span>
            {(rows.length < count || all) && <Button variant="quiet" onClick={() => onAll(!all)}>{all ? "Show the first ten" : `Show all ${format.number(count)}`}</Button>}
          </>
        )
      }
    >
      {!count ? (
        <Empty title={CRITICAL.empty} />
      ) : (
        <Ranked of={id} heads={[["Material"], ["What to do"], ["Orders", "number", CRITICAL.means], ...(small ? [] : [["Needed by", "number", CRITICAL.first] as Head])]}>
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
  const [first, ...more] = urgent(of.actions);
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
