import { Button, Checkbox, Empty, Popover, SearchInput, Status, addDays, useHadi, useMedia, type Column, type Format, type Option } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { ChevronLeft, SlidersHorizontal, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { OF_MATERIAL, to } from "../addresses";
import { holds, orders, ordersExcel, ordersWith, type Held, type Kind, type OrderRow } from "../api/orders";
import { may } from "../api/session";
import { Chooser } from "../Chooser";
import { DateFrame, Shapes } from "../DateRows";
import { useAnswer, useList, useView } from "../hooks";
import { lazily } from "../lazily";
import { SidePanel, withSteps } from "../Panel";
import { useOffer } from "../ring/offers";
import { useKept } from "../KeptViews";
import { Elsewhere, FollowThese, MarkFilter, MarksFoot, MarksLine, awaiting, awaits, markIn, markSaid, marksColumn, useMarked, useMarks, type Marks } from "../Marks";
import { Bar, Day, Do, List, outside, Paper, Period, Top, Two, Views, useExcel, type PageProps } from "../parts";
import { inList, quantity } from "../quantity";
import { inAddress, keptIn, monthsIn } from "../range";
import { rowsBy } from "../search";
import { among, either, joined, partsOf } from "../several";
import { isOn } from "../switches";
import { shown, unticked } from "../table";
import { Ticks, useOneTask } from "../Ticks";
import { ORDER_STATE, ofOrderCell } from "../tells/orders";
import { DAYS, EXCLUDED, GROUP, NONE, NO_FILTERS, NO_SEC, ORDERS } from "../words";
import { COMPARE_WORDS } from "../words/compare";
import { TAKEN } from "../words/data";
import { TIMELINE } from "../words/dates";
import { ALONE, ASK_WHY, FILTER, HELD, NONE_FITS, NOTHING, NOT_SEARCHED, NOT_STARTED, NO_DAY, PART_OF, SAY_WHY, START, STATE, THROUGH, TODO, UNCONFIRMED_SHORT, VIEWS, WAITS_FOR_DATE, WHY } from "../words/orders";
import { TICKS } from "../words/ticks";
import { OrderPanel } from "./OrderPanel";
import { OrdersTimeline, TimelineLegend } from "./OrdersTimeline";
import { ReasonDialog, stands, type Asked } from "./ReasonDialog";

/** What can be chosen for “what holds it” besides the keys of the server: a material whatever is asked about it, and a fault wherever it stands. */
const CAUSE = "cause:";
const NO_START = "none";
const materialOf = (h: Held) => `${OF_MATERIAL}${h.material}|${h.uom}`;

const heldBy = (key: string, kind: string) => {
  if (key.startsWith(OF_MATERIAL)) return (r: OrderRow) => r.held.some((h) => h.material && materialOf(h) === key);
  if (key.startsWith(CAUSE)) return (r: OrderRow) => r.held.some((h) => h.cause && CAUSE + h.cause === key);
  return (r: OrderRow) => holds(r, key, kind);
};
/** By its Start, held against the day of the files; or in one month, `2027-01`; or without one. */
function startsIn(which: string, cutoff: string): (r: OrderRow) => boolean {
  const soon = addDays(cutoff, 30);
  const by: Record<string, (r: OrderRow) => boolean> = {
    come: (r) => r.passed !== null,
    recent: (r) => !!r.passed && !r.old,
    old: (r) => r.old,
    soon: (r) => !!r.start && r.start <= soon,
    later: (r) => !!r.start && r.start > soon,
    [NO_START]: (r) => !r.start,
  };
  return by[which] ?? ((r) => !!r.start?.startsWith(which));
}
const oneOf = (tests: ((r: OrderRow) => boolean)[]) => (r: OrderRow) => !tests.length || tests.some((fits) => fits(r));
/** Its Start has passed, everything is there, and nobody said why it did not start. */
const wantsReason = (r: OrderRow) => r.status === "ready" && !!r.passed;

const leads = (r: OrderRow) => to.order(r.ref);

/** Whether what was typed stands in the row itself. What it asks for is looked for by the server. */
const saysOf = rowsBy((r: OrderRow) => [r.ref, r.product, r.soLine, r.sec].join(" "));

export function OrdersView({ plan, active, user, onStop }: PageProps) {
  const { format } = useHadi();
  const view = useView();
  const excel = useExcel(onStop);
  const small = useMedia("(max-width: 900px)");
  const phone = useMedia("(max-width: 640px)");
  const { revision } = plan;
  const { cutoff } = active;
  const [asking, setAsking] = useState<{ orders: Asked[]; done: () => void } | null>(null);
  /** How often a reason was written here: the panel is read again then. */
  const [written, setWritten] = useState(0);

  const tab = VIEWS.find((v) => v.id === view.get("view")) ?? VIEWS[0]!;
  const months = monthsIn(view.get, plan.defaultMonths);
  const text = view.get("q");
  const [start, held, kind, group, odoo, material] = [view.get("start"), view.get("held"), view.get("kind"), view.get("group"), view.get("odoo"), view.get("material")];
  const [alone, unconfirmed] = [!!view.get("alone"), !!view.get("unconfirmed")];
  const list = useList("orders", revision, `${tab.id} ${months}`);

  const marks = useMarks("order");
  const mark = markIn(marks, view.get("mark"));
  const marked = useMarked(marks, mark);

  const answer = useAnswer(`${revision} ${months} ${material}`, () => (material ? ordersWith(material, revision, months) : orders(revision, months)), onStop);
  const { data } = answer;
  // What an order asks for is too much to be here, so the server looks for a component. The rest is found at once.
  const code = text.trim();
  const asks = useAnswer(code ? `${revision} ${months} ${code}` : null, () => ordersWith(code, revision, months), onStop);
  const using = asks.old ? null : asks.data;

  const all = useMemo(() => data?.rows ?? [], [data]);
  /** All that is chosen but `out`: the choices of a filter are counted from what the others leave. */
  const but = useMemo(() => {
    const says = saysOf(text);
    const asked = new Set(using?.rows.map((r) => r.n));
    const starts = oneOf(partsOf(start).map((which) => startsIn(which, cutoff)));
    const [inGroup, inState] = [among(group), among(odoo)];
    const by = held ? oneOf(heldParts(held, kind).map(({ key, kind }) => { const fits = heldBy(key, kind); return (r) => fits(r) && (!alone || aloneIn(r, key)); })) : (r: OrderRow) => !alone || aloneIn(r, "");
    return (out?: "start" | "group" | "odoo" | "held" | "mark") => all.filter(
      (r) =>
        (says(r) || asked.has(r.n)) &&
        (out === "start" || starts(r)) &&
        (out === "group" || inGroup(r.group || NONE)) &&
        (out === "odoo" || inState(r.state)) &&
        (!unconfirmed || r.unconfirmed) &&
        (out === "held" || by(r)) &&
        (out === "mark" || marked(r.ref)),
    );
  }, [all, text, using, start, cutoff, group, odoo, unconfirmed, held, kind, alone, marked]);
  const found = useMemo(() => but(), [but]);
  /** What each choice of a filter would leave on this view. */
  const near = useMemo(() => lazily((out: "start" | "group" | "odoo" | "held" | "mark") => (out === "held" && !held && !alone ? found : but(out)).filter((r) => tab.id === "all" || r.status === tab.id)), [but, tab, found, held, alone]);
  const holding = useMemo(() => heldChoices(alone, near("held"), all, held, kind), [alone, near, all, held, kind]);
  const begins = useMemo(() => startChoices(all, start, format), [all, start, format]);
  const inGroups = useMemo(() => choices(all.map((r) => r.group || NONE), group), [all, group]);
  const inStates = useMemo(() => choices(all.map((r) => r.state), odoo), [all, odoo]);
  const rows = useMemo(() => found.filter((r) => tab.id === "all" || r.status === tab.id), [found, tab]);
  /** Rows that say nothing of what was typed: they are here for a component. */
  const through = useMemo(() => {
    const says = saysOf(text);
    return text.trim() ? rows.filter((r) => !says(r)).length : 0;
  }, [rows, text]);

  const known = !!data && !answer.old && !asks.busy && !awaits(marks, mark);
  // Counted for the filter itself: how many rows it leaves, also while it is off.
  const waitForDate = known ? rows.filter((r) => r.unconfirmed).length : null;
  // Said only where a component may have been meant.
  const unsearched = (material ? (data?.notSearched ?? 0) : 0) || (using && (using.rows.length || !rows.length) ? using.notSearched : 0);
  const wide = months === plan.defaultMonths ? 0 : 1;
  const chosen = [text, start, held, group, odoo, material, alone, unconfirmed, mark].filter(Boolean).length;
  const reset = () => view.set({ q: null, start: null, held: null, kind: null, group: null, odoo: null, material: null, alone: null, unconfirmed: null, mark: null });

  const clear = { on: chosen, onClear: reset };

  const ask = (of: OrderRow[], done: () => void = () => undefined) => setAsking({ orders: of.map((r) => ({ ref: r.ref, note: r.note })), done });
  const mayAsk = may(user, "reasons");
  const columns = useMemo(
    () => columnsOf({ format, cutoff, phone, marks, onAsk: mayAsk ? (r) => ask([r]) : undefined }),
    [format, cutoff, phone, marks, mayAsk],
  );

  /** What is chosen and not in this plan. With a component that nobody asks for no order is left to look in. */
  const absent = !known ? [] : material && !all.length ? [`the component ${material}`] : [
    ...heldParts(held, kind).map((h) => !all.some(heldBy(h.key, h.kind)) && nameOf(all, h.key, h.kind)),
    ...partsOf(group).map((g) => g !== NONE && !all.some((r) => r.group === g) && `the product group “${g}”`),
    ...partsOf(odoo).map((s) => !all.some((r) => r.state === s) && `the state “${s}” in Odoo`),
  ];
  // On a phone the list has one column, and what a view says of the others stays as it is.
  const kept = useKept({ page: "orders", view: keptIn(view, plan.defaultMonths), table: list, columns: phone ? null : columns, absent, first: cutoff, onStop });

  const sets = (name: string) => (value: string) => view.set({ [name]: value });
  const more = (
    <>
      <Chooser label="Product group" several={GROUP.several} all={GROUP.all} value={group} onChange={sets("group")} options={inGroups.map((g) => ({ value: g, label: g === NONE ? GROUP.none : g, count: () => near("group").filter((r) => (r.group || NONE) === g).length }))} />
      <Chooser label="State in Odoo" several="states" all={FILTER.odoo} value={odoo} onChange={sets("odoo")} options={inStates.map((s) => ({ value: s, label: s, count: () => near("odoo").filter((r) => r.state === s).length }))} />
      <MarkFilter marks={marks} value={mark} onChange={sets("mark")} many={(by) => near("mark").filter((r) => by(r.ref)).length} />
      <Checkbox label={ALONE.label} hint={ALONE.means} checked={alone} onChange={(e) => view.set({ alone: e.target.checked ? "1" : null })} />
    </>
  );
  const inMore = [group, odoo, alone, mark].filter(Boolean).length;
  const waits = (tab.id === "all" || tab.id === "data" || unconfirmed) && (
    <Button className="nx-waits" aria-pressed={unconfirmed} title={`${WAITS_FOR_DATE.label}. ${WAITS_FOR_DATE.means}`} onClick={() => view.set({ unconfirmed: unconfirmed ? null : "1" })}>
      {UNCONFIRMED_SHORT} <b>{waitForDate === null ? "" : format.number(waitForDate)}</b>
    </Button>
  );
  const show = (m: string | null) => view.set(inAddress(m));
  useOffer("months", { at: months, show });
  const timeline = view.get("show") === "timeline";
  const drawn = useMemo(() => (timeline ? shown(rows, columns, list.state).rows : []), [timeline, rows, columns, list.state]);
  const shapes = <Shapes value={timeline ? "timeline" : "list"} other="timeline" onChange={(s) => view.set({ show: s === "list" ? null : s, near: null })} />;
  const filters = (
    <>
      <SearchInput label="Search the orders" placeholder={FILTER.search} value={view.typed} onChange={view.type} />
      <Period months={months} plan={plan} onChange={show} />
      <Chooser className="nx-start" label="Start" several="starts" all={FILTER.start} value={start} onChange={sets("start")} options={begins.map((o) => ({ ...o, count: () => near("start").filter(startsIn(o.value, cutoff)).length }))} />
      <Chooser className="nx-held" label="What holds it" several="things" all={FILTER.held} value={joined(heldParts(held, kind).map(valueOf))} onChange={(v) => view.set({ held: v || null, kind: null })} options={holding} />
      {small ? more : (
        <Popover label="More filters" trigger={<Button icon={<SlidersHorizontal />}>Filters{inMore > 0 && <b className="hd-pagebar-on">{inMore}</b>}</Button>}>
          <div className="hd-pagebar-sheet">{more}</div>
        </Popover>
      )}
      {material && <Button icon={<X />} aria-label={`With ${material}: take this filter off, and show orders without it too`} onClick={() => view.set({ material: null })}>With {material}</Button>}
      {!small && waits}
    </>
  );

  const open = all.find((r) => r.ref === view.open);
  // A part, or what a part is made for, can start after the months that are shown.
  const beyond = useAnswer(view.open && known && !open ? `${revision} ${view.open}` : null, () => orders(revision, 12), onStop);
  const opened = open ?? (view.open ? beyond.data?.rows.find((r) => r.ref === view.open) : undefined);

  const shows = [tab.label, start && `start ${either(partsOf(start).map((s) => START[s as keyof typeof START] ?? s))}`, held && `held by ${either(heldParts(held, kind).map((h) => nameOf(all, h.key, h.kind)))}`, either(partsOf(group).map((g) => (g === NONE ? GROUP.none : g))), either(partsOf(odoo)), material && `with ${material}`, alone && ALONE.label, unconfirmed && WAITS_FOR_DATE.label, either(markSaid(mark)), code && `“${code}”`].filter(Boolean).join(", ");
  const write = () => {
    const now = known ? shown(rows, columns, list.state).rows : [];
    excel.write(now.length, ORDERS, () => ordersExcel(revision, months, tab.id, now.map((r) => r.n), shows));
  };
  /** The ticked ones, in the order of the list. One that a filter in a head hides stays ticked: the bar counts it and says that it is not in sight. */
  const inOrder = (of: OrderRow[]) => { const on = new Set(of.map((r) => r.ref)); return shown(rows, columns, { ...list.state, filters: {} }).rows.filter((r) => on.has(r.ref)); };
  const onGive = useOneTask(ORDERS);
  const over = (of: OrderRow[], clear: () => void) => {
    const these = inOrder(of);
    return (
      <Ticks
        sums={[{ label: "Quantity", parts: these }]}
        onExcel={() => excel.write(these.length, ORDERS, () => ordersExcel(revision, months, tab.id, these.map((r) => r.n), TICKS.only(format.count(these.length, ORDERS), "MO Readiness")))}
        busy={excel.busy}
        onTask={these[0] && onGive && (() => onGive(these[0]!.ref, these.map((r) => [r.ref, r.product, r.qty !== null && `${quantity(r.qty)} ${r.uom}`, r.start && `start ${format.date(r.start)}`, STATE[r.status].label].filter(Boolean).join(", ")), clear))}
      >
        {these.length === 2 && <Link className="hd-btn" to={to.compare("order", these[0]!.ref, these[1]!.ref, months)}>{COMPARE_WORDS.two}</Link>}
        <FollowThese marks={marks} keys={these.map((r) => r.ref)} />
        {may(user, "reasons") && <Button onClick={() => ask(of, clear)}>{SAY_WHY(format.count(of.length, ORDERS))}</Button>}
      </Ticks>
    );
  };
  const reread = () => {
    setWritten((n) => n + 1);
    answer.again();
  };
  useOffer("reread", reread);
  const afterWriting = () => {
    asking?.done();
    setAsking(null);
    reread();
  };
  const instead = outside(months, plan, active, answer, view.set);
  const nothing = chosen ? (
    <Empty title={NONE_FITS.title} action={<Button onClick={reset}>{NO_FILTERS}</Button>}>{[code && NONE_FITS.means, unsearched && NOT_SEARCHED(unsearched)].filter(Boolean).join(" ")}</Empty>
  ) : (
    <Empty title={tab.none} />
  );
  const note = [tab.means, through && THROUGH(format.count(through, ORDERS), through, code), unsearched && NOT_SEARCHED(unsearched)].filter(Boolean).join(" ");
  // Before the server has looked for a component nobody can say that nothing is found.
  const answered = awaiting({ ...answer, busy: answer.busy || asks.busy, old: answer.old || (asks.busy && !rows.length) }, marks, mark);
  return (
    <>
      <DataPage
        title="MO Readiness"
        strip={
          // On a phone the panel takes the place of the list, and the way back stands on top.
          small && view.open ? (
            <>
              <Paper title={`MO Readiness · ${view.open}`} plan={plan} active={active} />
              <div className="nx-back"><Button variant="quiet" icon={<ChevronLeft />} onClick={view.close}>Back to the list</Button></div>
            </>
          ) : <Top
            title="MO Readiness"
            views={
              <>
                <Views
                  label="Orders by their state"
                  value={tab.id}
                  onChange={(v) => view.set({ view: v === "all" ? null : v, open: null, part: null })}
                  tabs={VIEWS.map((v) => ({ value: v.id, label: v.label, count: known ? found.filter((r) => v.id === "all" || r.status === v.id).length : null }))}
                />
                {small && shapes}
                {small && waits}
                {phone && kept.button}
              </>
            }
            filters={filters}
            shows={shows}
            months={months}
            on={chosen - (unconfirmed ? 1 : 0) + wide}
            clear={clear}
            plan={plan}
            active={active}
            mayPublish={user.mayPublish}
            fault={excel.fault || (asks.error && !asks.busy && !answer.error ? `The components were not searched. ${asks.error.message}` : "")}
            notice={kept.notice}
          />
        }
        table={
          timeline ? (
            <DateFrame
              answer={answered} failed="The orders could not be read" instead={instead} empty={rows.length ? null : nothing} mayPublish={user.mayPublish}
              toolbar={phone ? undefined : <><Bar clear={clear}>{shapes}{filters}</Bar>{kept.button}</>} excel={isOn("excel") ? { onWrite: write, busy: excel.busy } : undefined} legend={<TimelineLegend />} note={`${note} ${TIMELINE.means}`}
            >
              {data && <OrdersTimeline key={tab.id} {...{ revision, cutoff, onStop }} months={data.months} near={{ said: view.get("near"), say: (near) => view.set({ near }) }} rows={drawn} openKey={view.open} onOpen={view.show} />}
            </DateFrame>
          ) : <List
            key={tab.id}
            list={list}
            excel={isOn("excel") ? { onWrite: write, busy: excel.busy } : undefined}
            answer={answered}
            failed="The orders could not be read"
            instead={instead}
            mayPublish={user.mayPublish}
            label={`MO Readiness: ${tab.label}`}
            // One column has no order to choose and nothing to hide.
            plain={phone}
            toolbar={phone ? undefined : <><Bar clear={clear}>{shapes}{filters}</Bar>{kept.button}</>}
            columns={columns}
            rows={rows}
            rowKey={(r) => r.ref}
            leads={leads}
            tells={(r, column) => ofOrderCell(r, column, format, cutoff)}
            means={(column) => (column === "State" ? ORDER_STATE : null)}
            noun={ORDERS}
            onOpen={(r) => view.show(r.ref)}
            openKey={view.open}
            bulk={phone ? undefined : over}
            empty={nothing}
            note={<>{note} <MarksFoot marks={marks} many={(by) => but("mark").filter((r) => by(r.ref)).length} onMark={(m) => { view.set({ view: null, mark: m }); list.onState(unticked(list.state)); }} /></>}
          />
        }
        panel={withSteps(
          view.open && data && !answer.error && (
            opened ? (
              <OrderPanel key={opened.ref} marks={marks} n={opened.n} turn={written} part={view.part} onPart={(part) => view.show(opened.ref, part)} months={months} plan={plan} active={active} user={user} onStop={onStop} onClose={view.close} onFollow={view.follow} onReason={(o) => setAsking({ orders: [o], done: () => undefined })} />
            ) : !beyond.busy && known && (
              <SidePanel title={view.open} onClose={view.close} panelKey={view.open}>
                <Elsewhere marks={marks} about={{ kind: "order", key: view.open, label: view.open }}>
                  {() => <p data-gone>{beyond.error ? beyond.error.message : "It is not among the open orders that start within twelve months: it starts later, or it is not in the plan in use."}</p>}
                </Elsewhere>
              </SidePanel>
            )
          ),
          view.open,
          () => shown(rows, columns, list.state).rows.map((r) => r.ref),
          (ref) => view.show(ref),
        )}
      />
      {asking && <ReasonDialog orders={asking.orders} onStop={(e) => { if (e.code === "changed") answer.again(); onStop(e); }} onClose={() => setAsking(null)} onWritten={afterWriting} />}
    </>
  );
}

// ------------------------------------------------------------------ the choices of the filters

/** Each once, in their order. Those of the address stand there also when this plan does not have them: a filter that is on is seen. */
const choices = (there: string[], on: string) => [...new Set([...there, ...partsOf(on)])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

function startChoices(rows: OrderRow[], on: string, format: Format): Option[] {
  const month = /^\d{4}-\d\d$/;
  const there = rows.flatMap((r) => (r.start ? [r.start.slice(0, 7)] : []));
  return [
    ...Object.entries(START).map(([value, label]) => ({ value, label })),
    ...choices(there, joined(partsOf(on).filter((s) => month.test(s)))).map((m) => ({ value: m, label: format.monthShort(`${m}-01`) })),
    { value: NO_START, label: FILTER.noStart },
  ];
}

/** A key, and by which kind it holds the order when the address says one. */
interface HeldBy {
  key: string;
  kind: string;
}
const valueOf = ({ key, kind }: HeldBy) => (kind ? `${kind} ${key}` : key);
/** What is chosen for “what holds it”. A link says one key and its kind apart; of several each has its kind before it. */
function heldParts(held: string, kind: string): HeldBy[] {
  if (kind) return held ? [{ key: held, kind }] : [];
  return partsOf(held).map((said) => {
    const [first = "", ...rest] = said.split(" ");
    return rest.length && Object.hasOwn(TODO, first) ? { key: rest.join(" "), kind: first } : { key: said, kind: "" };
  });
}
/** Who or what stands behind a key, in words. */
function nameOf(rows: OrderRow[], key: string, kind: string): string {
  const h = rows.flatMap((r) => r.held).find((x) => x.key === key || (x.material && materialOf(x) === key));
  const what = key.slice(key.indexOf(":") + 1);
  if (key.startsWith(CAUSE)) return WHY[what as keyof typeof WHY]?.says ?? what;
  const name = !h ? what.replace("|", ", ") : key.startsWith(OF_MATERIAL) || key.startsWith("buy:") ? `${h.material} ${h.name}` : h.kind === "check" || h.kind === "start" ? `${WHY[h.cause || "start"].says}${h.material && `: ${h.material}`}` : h.supplier || `${HELD.unnamed}, ${what}`;
  const by = key.startsWith("buy:") ? "buy" : (kind as Kind | "");
  return by ? `${name}: ${(TODO[by]?.label ?? by).toLowerCase()}` : name;
}
/** Whether one thing alone holds it, and that is `key` where somebody answers for the key. */
const aloneIn = (r: OrderRow, key: string) => (key && !key.startsWith(OF_MATERIAL) && !key.startsWith(CAUSE) ? r.alone === key : !!r.alone);
/** Suppliers, materials and faults, by how many of `rows` each holds. `all` has the names, also of what holds none of them. */
function heldChoices(alone: boolean, rows: OrderRow[], all: OrderRow[], on: string, kind: string): Option[] {
  const by = new Map<string, { label: string; count: number }>();
  for (const r of rows) {
    const here = new Map<string, () => string>();
    for (const h of r.held) {
      if (h.material) here.set(materialOf(h), () => `${h.material} ${h.name}`);
      if (h.cause) here.set(CAUSE + h.cause, () => WHY[h.cause || "start"].says);
      else if (h.kind !== "buy") here.set(h.key, () => h.supplier || `${HELD.unnamed}, ${h.key.slice(h.key.indexOf(":") + 1)}`);
    }
    for (const [value, label] of here) {
      if (alone && !aloneIn(r, value)) continue;
      const there = by.get(value);
      if (there) there.count++;
      else by.set(value, { label: label(), count: 1 });
    }
  }
  const out: Option[] = [...by].map(([value, o]) => ({ value, ...o })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const gone = heldParts(on, kind).filter((h) => !by.has(valueOf(h)));
  return [...gone.map((h) => ({ value: valueOf(h), label: nameOf(all, h.key, h.kind), count: rows.filter(heldBy(h.key, h.kind)).filter((r) => !alone || aloneIn(r, h.key)).length })), ...out];
}

// ------------------------------------------------------------------ the row

interface Drawn {
  format: Format;
  cutoff: string;
  phone: boolean;
  marks: Marks | null;
  /** Left out for whoever only reads. */
  onAsk?: (r: OrderRow) => void;
}
/** All of them stand in sight at 1440 and at 1280. What is chosen above narrows the rows, so their heads only sort. */
function columnsOf({ format, cutoff, phone, marks, onAsk }: Drawn): Column<OrderRow>[] {
  const own = { filterable: false };
  const order: Column<OrderRow> = { id: "ref", header: "SEC item, order", value: (r) => [r.sec, r.ref].filter(Boolean).join(" "), pinned: true, ...own };
  if (phone) return [{ ...order, header: "Order, state, what holds it", width: 320, cell: (r) => <OnPhone r={r} format={format} marks={marks} /> }];
  return [
    { ...order, width: 136, cell: (r) => <><strong>{r.sec || r.ref}</strong> <small>{r.sec ? r.ref : NO_SEC}</small></> },
    ...marksColumn(marks, (r: OrderRow) => r.ref, (r) => r.ref),
    {
      id: "product", header: "Product", value: (r) => r.product, width: 214, ...own,
      cell: (r) => <Two first={r.product} then={[r.soLine, r.parentN !== null && PART_OF].filter(Boolean).join(", ")} />,
    },
    { id: "qty", header: "Quantity", kind: "number", value: (r) => r.qty, cell: (r) => `${inList(r.qty)} ${r.uom}`, width: 98, ...own },
    { id: "start", header: "Start", kind: "date", value: (r) => r.start, cell: (r) => <Day day={r.start} from={cutoff} />, width: 104, ...own },
    { id: "state", header: "State", value: (r) => STATE[r.status].label, cell: (r) => <span className="nx-two"><Status tone={STATE[r.status].tone}>{STATE[r.status].label}</Status>{r.leftOut > 0 && <span className="hd-note">{EXCLUDED.materials(r.leftOut)}</span>}{r.twiceWith && <span className="hd-note">{TAKEN.with(r.twiceWith)}</span>}</span>, width: 184, ...own },
    { id: "held", header: "What holds it", value: (r) => r.held.map((h) => h.material || h.cause).join(", "), cell: (r) => <Holds r={r} format={format} onAsk={onAsk} />, width: 222, sortable: false, ...own },
    {
      id: "ready", header: "Can start", kind: "date", value: (r) => r.ready, width: 130, ...own,
      cell: (r) => (r.why ? <span className="nx-why hd-note" title={`${WHY[r.why].says}. ${WHY[r.why].means}`}>— {NO_DAY(r.why)}</span> : <span className="nx-day">{format.date(r.ready)}</span>),
    },
    { id: "late", header: "Days late", kind: "number", value: (r) => r.lateDays, cell: (r) => (r.lateDays ? <strong>{format.number(r.lateDays)}</strong> : format.number(r.lateDays)), width: 86, ...own },
  ];
}

/** The thing, and who has to answer for it. */
function told(h: Held, format: Format): { what: string; who: string } {
  const what = h.material ? `${h.material} ${h.name}` : h.cause ? WHY[h.cause].says : (h.name || h.key);
  if (h.kind === "check" || h.kind === "start") return { what, who: h.material && h.cause ? WHY[h.cause].says : TODO[h.kind].label };
  if (h.kind === "buy") return { what, who: `${inList(h.qty)} ${h.uom}, ${HELD.buy.toLowerCase()}` };
  // The days first: what the edge cuts is then a name, which the title has whole, and never a figure.
  return { what, who: `${h.days ? `${format.count(h.days, DAYS)} late` : `Due ${format.date(h.due)}`}, ${h.supplier || HELD.unnamed}` };
}
const others = (r: OrderRow, format: Format) => r.held.slice(1).map((h) => told(h, format)).map(({ what, who }) => `${what}: ${who}`).join("\n");

function Holds({ r, format, onAsk }: { r: OrderRow } & Pick<Drawn, "format" | "onAsk">) {
  const [first, ...rest] = r.held;
  if (first) {
    const { what, who } = told(first, format);
    return <Two first={what} then={who} more={rest.length > 0 && <b className="nx-more" title={others(r, format)}>+{rest.length}<span className="hd-sr"> more</span></b>} />;
  }
  if (!wantsReason(r)) return <span className="hd-muted">{NOTHING}</span>;
  if (r.note && stands(r.note)) return <Two first={NOT_STARTED[r.note.choice as keyof typeof NOT_STARTED]} then={r.note.words || `${r.note.by}, ${format.date(r.note.at)}`} />;
  if (!onAsk) return <span className="hd-muted">{NOTHING}</span>;
  return <Do of={r.ref} onOpen={() => onAsk(r)}>{r.old ? ASK_WHY.old : ASK_WHY.other}</Do>;
}

/** On a phone the order, its state and what holds it, whole in one place. The rest is in the panel. */
function OnPhone({ r, format, marks }: { r: OrderRow; format: Format; marks: Marks | null }) {
  const [first, ...rest] = r.held;
  const { what, who } = first ? told(first, format) : { what: "", who: "" };
  const reason = r.note && stands(r.note) ? NOT_STARTED[r.note.choice as keyof typeof NOT_STARTED] : r.old ? ASK_WHY.old : ASK_WHY.other;
  return (
    <span className="nx-order">
      <span className="nx-ends"><span><strong>{r.sec || r.ref}</strong> {r.sec && <span className="hd-muted">{r.ref}</span>}</span> <span>{r.start ? format.date(r.start) : FILTER.noStart}</span></span>{" "}
      <span className="nx-marks-state"><Status tone={STATE[r.status].tone}>{STATE[r.status].label}</Status> <MarksLine marks={marks} of={r.ref} /></span>{" "}
      {first && <span className="nx-one">{what}</span>}{" "}
      <span className="hd-note">{first ? `${who}${rest.length ? `, +${rest.length} more` : ""}` : r.why ? (r.why === "written_twice" && r.twiceWith ? TAKEN.with(r.twiceWith) : NO_DAY(r.why)) : wantsReason(r) ? reason : r.product}{r.leftOut > 0 && `, ${EXCLUDED.materials(r.leftOut)}`}{r.twiceWith && r.why !== "written_twice" && `, ${TAKEN.with(r.twiceWith)}`}</span>
    </span>
  );
}
