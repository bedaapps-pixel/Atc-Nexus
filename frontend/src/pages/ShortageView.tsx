import { Badge, Button, Empty, Notice, SearchInput, useHadi, useMedia, type Column } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useMemo } from "react";
import { useNavigate } from "react-router";
import { to } from "../addresses";
import { keyOf, shortages, shortagesExcel, type ShortageRow, type ToDo } from "../api/materials";
import { Chooser } from "../Chooser";
import { useAnswer, useList, useView } from "../hooks";
import { useKept } from "../KeptViews";
import { FollowThese, MarkFilter, MarksFoot, MarksSmall, awaiting, markIn, markSaid, marksColumn, useMarked, useMarks, type Marks } from "../Marks";
import { Bar, List, Named, Period, To, Top, monthsOf, useExcel, type PageProps } from "../parts";
import { useOffer } from "../ring/offers";
import { inList, quantity } from "../quantity";
import { finder } from "../search";
import { among, either, joined, known, partsOf } from "../several";
import { isOn } from "../switches";
import { shown, ticked, ticksIn, unticked } from "../table";
import { Ticks, toBuy, useOneTask } from "../Ticks";
import { OF_THESE, ofShortage } from "../tells/figures";
import { HEAD } from "../words/tells";
import { FAULT, GROUP, MATERIALS, NONE, NO_FILTERS, NO_SEC } from "../words";
import { inTurn, TO_DO } from "../words/actions";
import { NO_DAY, SHORTAGE, plantWide } from "../words/shortages";
import { TICKS } from "../words/ticks";
import { EarlierPlans } from "./EarlierPlans";
import { Among, ShortagesOf } from "./ShortagesOf";

/** The shortages of the plan in use, or those of the plans before it. */
export function ShortageView(props: PageProps) {
  const { get } = useView();
  return get("view") === "plans" && isOn("plans") ? <EarlierPlans {...props} /> : <ThisPlan {...props} />;
}

/** How much is missing of each material in all, and how much by which action (p18). A filter chooses rows; no quantity follows it. */
function ThisPlan({ plan, active, user, onStop }: PageProps) {
  const { format } = useHadi();
  const { get, set, typed, type } = useView();
  const go = useNavigate();
  const excel = useExcel(onStop);
  const phone = useMedia("(max-width: 640px)");
  const months = monthsOf(get("months"), plan);
  const [text, category, group, sec] = [get("q"), get("category"), get("group"), get("sec")];
  const action = known(get("action"), TO_DO);
  const marks = useMarks("material", months);
  const mark = markIn(marks, get("mark"));
  const marked = useMarked(marks, mark);
  const list = useList("shortages", plan.revision, JSON.stringify([months, text, category, group, sec, action, mark]));
  const answer = useAnswer(`${plan.revision} ${months}`, () => shortages(plan.revision, months), onStop);
  const { data } = answer;

  /** What nothing is to be done about is looked up in Material Explorer. */
  const all = useMemo(() => (data?.rows ?? []).filter((r) => r.actions.length), [data]);
  /** The rows of these choices. What is not named here is as it was chosen. */
  const leaves = useMemo(() => {
    const said = all.filter(finder(text));
    return (other: Partial<Record<"category" | "group" | "sec" | "action", string> & { marked: typeof marked }> = {}) => {
      const now = { category, group, sec, action, marked, ...other };
      // One order has to have both: a group with a SEC item of another one is nobody.
      const [inCategory, inGroup, inSec, kinds] = [among(now.category), among(now.group), among(now.sec), partsOf(now.action)];
      const asks = (data?.asks ?? []).map((a) => inGroup(a.group || NONE) && inSec(a.sec || NONE));
      return said.filter(
        (r) => inCategory(r.category) && now.marked(keyOf(r)) && (!kinds.length || r.actions.some((a) => kinds.includes(a.kind))) && ((!now.group && !now.sec) || r.asks.some((i) => asks[i])),
      );
    };
  }, [all, data, text, category, group, sec, action, marked]);
  const rows = useMemo(() => leaves(), [leaves]);
  const columns = useMemo(() => columnsOf(format.date, phone, marks), [format, phone, marks]);

  const secsOf = (groups: string) => { const inGroup = among(groups); return (data?.asks ?? []).filter((a) => inGroup(a.group || NONE)).map((a) => a.sec || NONE); };
  /** Those of the chosen SEC items that a choice of product groups has. */
  const secsIn = (groups: string) => { const there = secsOf(groups); return joined(partsOf(sec).filter((s) => there.includes(s))); };
  const named = (of: string, none: string) => (of === NONE ? none : of);
  const filtered = [text, category, group, sec, action, mark].filter(Boolean).length;
  const clear = () => set({ q: null, category: null, group: null, sec: null, action: null, mark: null });
  const shows = [either(partsOf(action).map((a) => TO_DO[a as ToDo].label)), category && `Category ${either(partsOf(category))}`, either(partsOf(group).map((g) => (g === NONE ? GROUP.none : `Product group ${g}`))), either(partsOf(sec).map((s) => (s === NONE ? NO_SEC : `SEC item ${s}`))), either(markSaid(mark)), text && `“${text}”`, ...ticked(columns, list.state, format.date)].filter(Boolean).join(", ");
  const write = () => {
    // The rows of one plan have other numbers in the next one.
    const now = answer.old ? [] : shown(rows, columns, list.state).rows;
    excel.write(now.length, MATERIALS, () => shortagesExcel(plan.revision, months, now.map((r) => r.n), shows || "All materials that need something"));
  };

  /** The ticked ones, in the order of the list. One that a filter in a head hides stays ticked: the bar counts it and says that it is not in sight. */
  const inOrder = (of: ShortageRow[]) => { const on = new Set(of); return shown(rows, columns, { ...list.state, filters: {} }).rows.filter((r) => on.has(r)); };
  const onGive = useOneTask(MATERIALS);
  const over = (of: ShortageRow[], clear: () => void) => {
    const these = inOrder(of);
    return (
      <Ticks
        sums={[
          { label: "Demand", parts: these.map((r) => ({ qty: r.demand, uom: r.uom })) },
          { label: "Shortage", parts: these.map((r) => ({ qty: r.shortage, uom: r.uom })) },
          { ...TO_DO.purchase, parts: these.flatMap((r) => toBuy(r.uom, r.actions.find((a) => a.kind === "purchase"), r.actions.some((a) => a.kind === "data" || a.kind === "verify"))) },
        ]}
        onExcel={() => excel.write(these.length, MATERIALS, () => shortagesExcel(plan.revision, months, these.map((r) => r.n), TICKS.only(format.count(these.length, MATERIALS), "Shortage Analysis")))}
        busy={excel.busy}
        onTask={these[0] && onGive && (() => onGive(these[0]!.code, these.map((r) => [`${r.code} ${r.name}`, r.shortage !== null && `shortage ${quantity(r.shortage)} ${r.uom}`, ...inTurn(r.actions).map((a) => TO_DO[a.kind].label), r.first && `first affected start ${format.date(r.first)}`].filter(Boolean).join(", ")), clear))}
      >
        <FollowThese marks={marks} keys={these.map(keyOf)} />
      </Ticks>
    );
  };
  const absent = !data ? [] : [
    ...partsOf(category).map((c) => !all.some((r) => r.category === c) && `the category “${c}”`),
    ...partsOf(group).map((g) => !data.asks.some((a) => (a.group || NONE) === g) && `the product group “${named(g, GROUP.none)}”`),
    ...partsOf(sec).map((s) => !data.asks.some((a) => (a.sec || NONE) === s) && `the SEC item “${named(s, NO_SEC)}”`),
  ];
  const off = { on: filtered + ticksIn(list.state), onClear: () => { clear(); list.onState(unticked(list.state)); } };
  const kept = useKept({ page: "shortages", view: { get, set }, table: list, columns, absent, onStop });

  const show = (m: string | null) => set({ months: m });
  useOffer("months", { at: months, show });
  const filters = (
    <>
      <SearchInput label="Search the materials" placeholder="Code, name, category" value={typed} onChange={type} />
      <Period months={months} plan={plan} onChange={show} />
      <Among label="Category" several="categories" all="All categories" value={category} of={all.map((r) => r.category)} many={(v) => leaves({ category: v }).length} onChange={(v) => set({ category: v })} />
      <Among label="Product group" several={GROUP.several} all={GROUP.all} value={group} of={(data?.asks ?? []).map((a) => a.group || NONE)} name={(v) => named(v, GROUP.none)} many={(v) => leaves({ group: v, sec: secsIn(v) }).length} onChange={(v) => set({ group: v, sec: secsIn(v) })} />
      <Among label="SEC item" several="SEC items" all="All SEC items" value={sec} of={secsOf(group)} name={(v) => named(v, NO_SEC)} many={(v) => leaves({ sec: v }).length} onChange={(v) => set({ sec: v })} />
      <Chooser label="Action" several="actions" all="All actions" value={action} onChange={(v) => set({ action: v })} options={Object.entries(TO_DO).map(([value, a]) => ({ value, label: a.label, tone: a.tone, count: () => leaves({ action: value }).length }))} />
      <MarkFilter marks={marks} value={mark} onChange={(v) => set({ mark: v })} many={(by) => leaves({ marked: by }).length} />
    </>
  );
  const unasked = data && !filtered ? data.lateUnasked : 0;
  return (
    <DataPage
      title="Shortage Analysis"
      strip={
        <>
          <Top
            title="Shortage Analysis"
            views={
              <><ShortagesOf /><p>
                {data && !answer.busy && !answer.error && (
                  <>
                    <b>{format.count(rows.length, MATERIALS)}</b> that {rows.length === 1 ? "needs" : "need"} something, {format.month(data.months[0])} to {format.month(data.months.at(-1))}
                  </>
                )}
              </p></>
            }
            filters={filters}
            shows={shows}
            months={months}
            on={filtered + (months === plan.defaultMonths ? 0 : 1)}
            clear={off}
            plan={plan}
            active={active}
            mayPublish={user.mayPublish}
            fault={excel.fault}
            notice={kept.notice}
          />
          {(group || sec) && (
            <Notice tone="warning" action={<Button onClick={() => set({ group: null, sec: null })}>{NO_FILTERS}</Button>}>
              <b>Plant-wide quantities.</b> {plantWide(group, sec)}
            </Notice>
          )}
        </>
      }
      table={
        <div className="nx-tight">
          <List
            list={list}
            excel={{ onWrite: write, busy: excel.busy }}
            answer={awaiting(answer, marks, mark)}
            failed="The shortages could not be read"
            mayPublish={user.mayPublish}
            label="Shortage Analysis"
            toolbar={<><Bar clear={off}>{filters}</Bar>{kept.button}</>}
            columns={columns}
            rows={rows}
            rowKey={keyOf}
            leads={to.short}
            tells={(r, column) => ofShortage(r, column, format)}
            means={(column) => (column === "Demand" ? { ...HEAD.Demand!, title: column, counts: OF_THESE } : null)}
            noun={MATERIALS}
            onOpen={(r) => void go(to.short(r, months))}
            bulk={phone ? undefined : over}
            note={
              <>
                {SHORTAGE}
                {unasked > 0 && <> No open order asks for {format.count(unasked, MATERIALS)} with a late delivery: <To href={to.procurement({ view: "material", action: "late", months })} or="Procurement">Procurement</To> has {unasked === 1 ? "it" : "them"}.</>}
                {" "}<MarksFoot marks={marks} many={(by) => leaves({ marked: by }).length} onMark={(m) => { set({ mark: m }); list.onState(unticked(list.state)); }} />
              </>
            }
            empty={
              filtered ? (
                <Empty title="No material fits" action={<Button onClick={off.onClear}>{NO_FILTERS}</Button>}>
                  Here stands what needs something. A material that has enough is in <To href={to.materials({ q: text, months })} or="Material Explorer">Material Explorer</To>.
                </Empty>
              ) : data?.rows.length ? (
                <Empty title={`Nothing is missing, late or to be checked in ${months} months`}>Every open order has its materials in stock or gets them in time.</Empty>
              ) : (
                <Empty title="No open order asks for a material">So there is nothing to analyse in this plan.</Empty>
              )
            }
          />
        </div>
      }
    />
  );
}

/** Every column stands in sight on a screen of 1440. On a phone what to do and what is missing come right after the code. */
function columnsOf(day: (iso: string | null) => string, phone: boolean, marks: Marks | null): Column<ShortageRow>[] {
  const amount = (id: string, header: string, value: (r: ShortageRow) => number | null, red?: (q: number) => boolean): Column<ShortageRow> => ({
    id, header, kind: "number", value, width: 75, filterable: false,
    cell: (r) => { const q = value(r); return <span data-tone={q !== null && red?.(q) ? "danger" : undefined}>{inList(q)}</span>; },
  });
  const code: Column<ShortageRow> = { id: "code", header: "Code", value: (r) => r.code, cell: (r) => <Named code={r.code} under={phone ? <>{r.uom} <MarksSmall marks={marks} of={keyOf(r)} /></> : undefined} off={r.off} />, width: phone ? 126 : 124, pinned: true, filterable: false };
  const name: Column<ShortageRow> = { id: "name", header: "Description", value: (r) => r.name, cell: (r) => <Two of={r.name} under={r.uom} />, width: 150, filterable: false };
  const category: Column<ShortageRow> = {
    id: "category", header: "Category", value: (r) => r.category, width: 100, filterable: false,
    cell: (r) => { const at = r.category.split(" / "); return <Two of={at.at(-1)!} under={at.slice(0, -1).join(" / ")} title={r.category} />; },
  };
  const shortage = { ...amount("shortage", "Shortage", (r) => r.shortage, (q) => q > 0), width: 82 };
  const act: Column<ShortageRow> = { id: "do", header: "What to do, how much", value: (r) => inTurn(r.actions).map((a) => TO_DO[a.kind].label).join(", "), cell: (r) => <Actions of={r} />, width: phone ? 262 : 234, filterable: false, sortable: false };
  const incoming = amount("incoming", "Receipts", (r) => r.incoming);
  return [
    code,
    ...(phone ? [] : marksColumn(marks, (r: ShortageRow) => keyOf(r), (r) => r.code)),
    ...(phone ? [act, shortage, name, category] : [name, category]),
    amount("opening", "Usable", (r) => r.opening),
    amount("demand", "Demand", (r) => r.demand),
    { ...incoming, cell: (r) => (r.credit ? <span className="nx-two" title={NO_DAY}><span>{inList(r.incoming)}</span><small className="hd-note nx-words">{inList(r.credit)} late</small></span> : inList(r.incoming)) },
    ...(phone ? [] : [shortage]),
    { ...amount("closing", "Closing", (r) => r.closing, (q) => q < 0), width: 92 },
    ...(phone ? [] : [act]),
    { id: "first", header: "First affected start", kind: "date", value: (r) => r.first, cell: (r) => <span className="nx-day">{r.first ? day(r.first) : ""}</span>, width: 112, filterable: false },
    { id: "waiting", header: "Affected orders", kind: "number", value: (r) => r.waiting, cell: (r) => <b>{quantity(r.waiting)}</b>, width: 104, filterable: false },
  ];
}

/** What it is, on two lines where it takes them, and one under it: whole where the mouse rests. */
const Two = ({ of, under, title = of }: { of: string; under: string; title?: string }) => (
  <span className="nx-two" title={title}>
    <span className="nx-lines-2">{of}</span>
    <span className="nx-one hd-note">{under}</span>
  </span>
);

/** Each action with its quantity on a line of its own: they are of one unit, and never added up. */
const Actions = ({ of }: { of: ShortageRow }) => (
  <ul className="nx-todo">
    {inTurn(of.actions).map(({ kind, qty }) => (
      <li key={kind} title={kind === "data" ? (FAULT[of.fault] ?? TO_DO.data.means) : TO_DO[kind].means}>
        <Badge tone={TO_DO[kind].tone}>{TO_DO[kind].label}</Badge>
        <b>{kind === "data" || kind === "verify" ? "" : inList(qty)}</b>
      </li>
    ))}
  </ul>
);
