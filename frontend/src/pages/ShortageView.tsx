import { Badge, Button, Empty, Notice, SearchInput, useHadi, useMedia, type Column } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useMemo } from "react";
import { useNavigate } from "react-router";
import { to } from "../addresses";
import { keyOf, shortages, shortagesExcel, type ShortageRow, type ToDo } from "../api/materials";
import { Chooser } from "../Chooser";
import { useAnswer, useList, useView } from "../hooks";
import { useKept } from "../KeptViews";
import { Bar, List, Named, Period, To, Top, monthsOf, useExcel, type PageProps } from "../parts";
import { useOffer } from "../ring/offers";
import { inList, quantity } from "../quantity";
import { finder } from "../search";
import { isOn } from "../switches";
import { shown, ticked } from "../table";
import { FAULT, GROUP, MATERIALS, NONE, NO_FILTERS, NO_SEC } from "../words";
import { inTurn, TO_DO } from "../words/actions";
import { NO_DAY, SHORTAGE, plantWide } from "../words/shortages";
import { EarlierPlans } from "./EarlierPlans";
import { ShortagesOf } from "./ShortagesOf";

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
  const action = Object.hasOwn(TO_DO, get("action")) ? (get("action") as ToDo) : "";
  const list = useList("shortages", plan.revision, JSON.stringify([months, text, category, group, sec, action]));
  const answer = useAnswer(`${plan.revision} ${months}`, () => shortages(plan.revision, months), onStop);
  const { data } = answer;

  /** What nothing is to be done about is looked up in Material Explorer. */
  const all = useMemo(() => (data?.rows ?? []).filter((r) => r.actions.length), [data]);
  /** The rows of these choices. What is not named here is as it was chosen. */
  const leaves = useMemo(() => {
    const said = all.filter(finder(text));
    return (other: Partial<Record<"category" | "group" | "sec" | "action", string>> = {}) => {
      const now = { category, group, sec, action, ...other };
      // One order has to have both: a group with a SEC item of another one is nobody.
      const asks = (data?.asks ?? []).map((a) => (!now.group || (a.group || NONE) === now.group) && (!now.sec || (a.sec || NONE) === now.sec));
      return said.filter(
        (r) => (!now.category || r.category === now.category) && (!now.action || r.actions.some((a) => a.kind === now.action)) && ((!now.group && !now.sec) || r.asks.some((i) => asks[i])),
      );
    };
  }, [all, data, text, category, group, sec, action]);
  const rows = useMemo(() => leaves(), [leaves]);
  const columns = useMemo(() => columnsOf(format.date, phone), [format, phone]);

  const secsOf = (of: string) => (data?.asks ?? []).filter((a) => !of || (a.group || NONE) === of).map((a) => a.sec || NONE);
  const named = (of: string, none: string) => (of === NONE ? none : of);
  const filtered = [text, category, group, sec, action].filter(Boolean).length;
  const clear = () => set({ q: null, category: null, group: null, sec: null, action: null });
  const shows = [action && TO_DO[action].label, category && `Category ${category}`, group && (group === NONE ? GROUP.none : `Product group ${group}`), sec && (sec === NONE ? NO_SEC : `SEC item ${sec}`), text && `“${text}”`, ...ticked(columns, list.state, format.date)].filter(Boolean).join(", ");
  const write = () => {
    const now = shown(rows, columns, list.state).rows;
    excel.write(now.length, MATERIALS, () => shortagesExcel(plan.revision, months, now.map((r) => r.n), shows || "All materials that need something"));
  };

  const absent = !data ? [] : [
    category && !all.some((r) => r.category === category) && `the category “${category}”`,
    group && !data.asks.some((a) => (a.group || NONE) === group) && `the product group “${named(group, GROUP.none)}”`,
    sec && !data.asks.some((a) => (a.sec || NONE) === sec) && `the SEC item “${named(sec, NO_SEC)}”`,
  ];
  const kept = useKept({ page: "shortages", view: { get, set }, table: list, columns, absent, onStop });

  const show = (m: string | null) => set({ months: m });
  useOffer("months", { at: months, show });
  const filters = (
    <>
      <SearchInput label="Search the materials" placeholder="Code, name, category" value={typed} onChange={type} />
      <Period months={months} plan={plan} onChange={show} />
      <Among label="Category" all="All categories" value={category} of={all.map((r) => r.category)} many={(v) => leaves({ category: v }).length} onChange={(v) => set({ category: v })} />
      <Among label="Product group" all={GROUP.all} value={group} of={(data?.asks ?? []).map((a) => a.group || NONE)} name={(v) => named(v, GROUP.none)} many={(v) => leaves({ group: v, ...(!secsOf(v).includes(sec) && { sec: "" }) }).length} onChange={(v) => set({ group: v, sec: secsOf(v).includes(sec) ? sec : null })} />
      <Among label="SEC item" all="All SEC items" value={sec} of={secsOf(group)} name={(v) => named(v, NO_SEC)} many={(v) => leaves({ sec: v }).length} onChange={(v) => set({ sec: v })} />
      <Chooser label="Action" all="All actions" value={action} onChange={(v) => set({ action: v })} options={Object.entries(TO_DO).map(([value, a]) => ({ value, label: a.label, tone: a.tone, count: leaves({ action: value }).length }))} />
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
            plan={plan}
            active={active}
            mayPublish={user.mayPublish}
            excel={{ onWrite: write, busy: excel.busy }}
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
            answer={answer}
            failed="The shortages could not be read"
            mayPublish={user.mayPublish}
            label="Shortage Analysis"
            toolbar={<><Bar>{filters}</Bar>{kept.button}</>}
            columns={columns}
            rows={rows}
            rowKey={keyOf}
            leads={to.short}
            noun={MATERIALS}
            onOpen={(r) => void go(to.short(r, months))}
            note={
              <>
                {SHORTAGE}
                {unasked > 0 && <> No open order asks for {format.count(unasked, MATERIALS)} with a late delivery: <To href={to.procurement({ view: "material", action: "late", months })} or="Procurement">Procurement</To> has {unasked === 1 ? "it" : "them"}.</>}
              </>
            }
            empty={
              filtered ? (
                <Empty title="No material fits" action={<Button onClick={clear}>{NO_FILTERS}</Button>}>
                  Here stands what needs something. A material that has enough or is excluded is in <To href={to.materials({ q: text, months })} or="Material Explorer">Material Explorer</To>.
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

/** A filter with what the plan has, each once. What the address asks for stands in it also when the plan does not have it: a filter that is on is seen. */
function Among({ label, all, value, of, name = (v) => v, many, onChange }: { label: string; all: string; value: string; of: string[]; name?: (value: string) => string; /** How many materials it leaves. */ many: (value: string) => number; onChange: (value: string) => void }) {
  const each = [...new Set(value ? [...of, value] : of)].sort((a, b) => Number(a === NONE) - Number(b === NONE) || a.localeCompare(b, undefined, { numeric: true }));
  return <Chooser label={label} all={all} value={value} onChange={(v) => onChange(v)} options={each.map((v) => ({ value: v, label: name(v), count: many(v) }))} />;
}

/** Every column stands in sight on a screen of 1440 with the menu open. On a phone what to do and what is missing come right after the code. */
function columnsOf(day: (iso: string | null) => string, phone: boolean): Column<ShortageRow>[] {
  const amount = (id: string, header: string, value: (r: ShortageRow) => number | null, red?: (q: number) => boolean): Column<ShortageRow> => ({
    id, header, kind: "number", value, width: 75, filterable: false,
    cell: (r) => { const q = value(r); return <span data-tone={q !== null && red?.(q) ? "danger" : undefined}>{inList(q)}</span>; },
  });
  const code: Column<ShortageRow> = { id: "code", header: "Code", value: (r) => r.code, cell: (r) => <Named code={r.code} under={phone ? r.uom : undefined} off={r.off} />, width: phone ? 126 : 124, pinned: true, filterable: false };
  const name: Column<ShortageRow> = { id: "name", header: "Description", value: (r) => r.name, cell: (r) => <Two of={r.name} under={r.uom} />, width: 130, filterable: false };
  const category: Column<ShortageRow> = {
    id: "category", header: "Category", value: (r) => r.category, width: 100, filterable: false,
    cell: (r) => { const at = r.category.split(" / "); return <Two of={at.at(-1)!} under={at.slice(0, -1).join(" / ")} title={r.category} />; },
  };
  const shortage = { ...amount("shortage", "Shortage", (r) => r.shortage, (q) => q > 0), width: 82 };
  const act: Column<ShortageRow> = { id: "do", header: "What to do, how much", value: (r) => inTurn(r.actions).map((a) => TO_DO[a.kind].label).join(", "), cell: (r) => <Actions of={r} />, width: phone ? 262 : 234, filterable: false, sortable: false };
  const incoming = amount("incoming", "Receipts", (r) => r.incoming);
  return [
    code,
    ...(phone ? [act, shortage, name, category] : [name, category]),
    amount("opening", "Usable", (r) => r.opening),
    amount("demand", "Demand", (r) => r.demand),
    { ...incoming, cell: (r) => (r.credit ? <span className="nx-two" title={NO_DAY}><span>{inList(r.incoming)}</span><small className="hd-note nx-words">{inList(r.credit)} late</small></span> : inList(r.incoming)) },
    ...(phone ? [] : [shortage]),
    { ...amount("closing", "Closing", (r) => r.closing, (q) => q < 0), width: 92 },
    ...(phone ? [] : [act]),
    { id: "first", header: "First affected start", kind: "date", value: (r) => r.first, cell: (r) => <span className="nx-day">{r.first ? day(r.first) : ""}</span>, width: 96, filterable: false },
    { id: "waiting", header: "Affected orders", kind: "number", value: (r) => r.waiting, cell: (r) => <b>{quantity(r.waiting)}</b>, width: 104, filterable: false },
  ];
}

/** Two lines, each cut where it has no room and whole where the mouse rests. */
const Two = ({ of, under, title = of }: { of: string; under: string; title?: string }) => (
  <span className="nx-two" title={title}>
    <span className="nx-one">{of}</span>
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
