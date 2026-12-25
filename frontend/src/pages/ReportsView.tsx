import { SlidersHorizontal } from "lucide-react";
import { Button, Empty, Failed, Field, Notice, Popover, SearchInput, Select, useHadi, useMedia, type Column, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { isOpen, to } from "../addresses";
import { report, reportExcel, reports, type Cell, type Report, type ReportColumn, type ReportFilter, type ReportRow } from "../api/reports";
import { useAnswer, useList, useView } from "../hooks";
import { addressOf, fitted, REPORT_NAMES } from "../kept";
import { beginWith, opensWith, useKept } from "../KeptViews";
import { Bar, List, outside, Period, Top, Views, useExcel, type PageProps } from "../parts";
import { inList, quantity } from "../quantity";
import { asked as period, firstsOf, inAddress, isMonth, keptIn, monthsAfter, monthsIn, rangeOf, REACH, type Months } from "../range";
import { wordsOf } from "../search";
import { shown } from "../table";
import { GROUP, NONE, NO_FILTERS, NO_SEC } from "../words";
import { REPORTS } from "../words/reports";
import { plantWide } from "../words/shortages";

/** The rows as they are, in place of `by`: under no headings. */
const FLAT = "-";
/** The name on the server for the kept views of a report. */
const viewsOf = (id: string) => `report-${id}`;

/**
 * Reports (p19, T090): one page for all of them. Which there are, their ready-made views, their columns, filters and
 * groups the server says, so that a further one stands here by itself. No figure is worked out: each is the one of its
 * page (R048).
 */
export function ReportsView({ plan, active, user, onStop }: PageProps) {
  const { format } = useHadi();
  const view = useView();
  const { get, set } = view;
  const go = useNavigate();
  const excel = useExcel(onStop);
  const small = useMedia("(max-width: 900px)");
  const phone = useMedia("(max-width: 640px)");
  const months = monthsIn(get, plan.defaultMonths);
  const firsts = firstsOf(months, active.cutoff);
  const text = get("q");
  const asked = get("report");
  // Of a kept view or a link of before, for a month that is not shown: the report opens without it.
  const end = firsts.some((m) => m.slice(0, 7) === get("end")) ? get("end") : "";

  const every = useAnswer(`${plan.revision} ${months}`, () => reports(plan.revision, months), onStop);
  const heads = every.data?.reports;
  /** The report that is open, or the one whose ready-made view is. */
  const whole = heads?.find((r) => r.id === asked || r.views.some((v) => v.id === asked));
  // One that is in the address and nowhere else is an old link: the first stands in its place.
  const id = heads && !whole ? (heads[0]?.id ?? "") : asked;
  const answer = useAnswer(id ? `${plan.revision} ${months} ${id} ${end}` : null, () => report(id, plan.revision, months, end), onStop);
  // While the next one is on its way, nothing of the one before is taken for it.
  const data = answer.data?.id === id ? answer.data : null;
  const names = useMemo(() => [...REPORT_NAMES, ...(data?.ends ? ["end"] : []), ...(data?.filters ?? []).map((f) => f.id)], [data]);

  /** Another report begins with the view that the person chose for it, or as it is. All that the address says of the one
   * before goes, also what was chosen in it before its filters were read. */
  const last = useRef("");
  const { search } = useLocation();
  const there = useRef(search);
  useLayoutEffect(() => void (there.current = search), [search]);
  const choose = async (next: string) => {
    last.current = next;
    const kept = await opensWith(viewsOf(next));
    if (last.current !== next) return; // pressed on while it was asked for
    if (kept) beginWith(viewsOf(next), kept);
    const stay = months === plan.defaultMonths ? null : String(months);
    const chosen: Record<string, string | null> = kept ? addressOf(Object.keys(kept.state.at), fitted(kept.state, null, active.cutoff)) : { months: stay };
    set({ ...addressOf([...new URLSearchParams(there.current).keys()]), ...chosen, ...inAddress(chosen.months ?? null), report: next });
  };
  const first = heads?.[0]?.id;
  const begin = useEffectEvent(() => { if (!asked && first) void choose(first); });
  useEffect(() => begin(), [asked, first]);

  /** What it opens under stays out of the address. */
  const usual = data?.grouped ? (data.groups[0]?.id ?? FLAT) : FLAT;
  const headed = get("by") || usual;
  const group = headed === FLAT ? undefined : (data?.groups.find((g) => g.id === headed) ?? data?.groups.find((g) => g.id === usual));
  const chosen = (data?.filters ?? []).flatMap((f) => (get(f.id) ? [{ f, value: get(f.id) }] : []));
  const by = JSON.stringify(chosen.map((c) => [c.f.id, c.value]));
  const list = useList(viewsOf(id), plan.revision, JSON.stringify([id, months, end, text, group?.id, by]));
  const columns = useMemo(() => (data ? columnsOf(data, format, phone) : []), [data, format, phone]);
  // `chosen` is made anew each time from what stands in the address: `by` says whether it is another.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => (data ? rowsOf(data, text, chosen, group?.id) : []), [data, text, group?.id, by]);
  const at = (of: string) => data!.columns.findIndex((c) => c.id === of);

  const filters_ = data?.filters ?? [];
  const month = (first: string) => `${format.monthShort(first)} ${first.slice(0, 4)}`;
  const named = (f: ReportFilter, value: string) => nameOf(f, value, data?.columns[at(f.id)]?.kind === "month" ? month : undefined);
  const absent = data ? chosen.filter(({ f, value }) => !valuesOf(data, f, get).includes(value)).map(({ f, value }) => `${f.label} “${named(f, value)}”`) : [];
  if (data?.ends && get("end") !== end) absent.push(`${REPORTS.end} “${isMonth(get("end")) ? month(`${get("end")}-01`) : get("end")}”`);
  const kept = useKept({ page: id && viewsOf(id), names, view: keptIn(view, plan.defaultMonths), table: list, columns: data ? columns : null, absent, first: active.cutoff, onStop });

  const pick = (f: ReportFilter) => (
    <Field key={f.id} label={f.label}>
      <Select placeholder={f.all} value={get(f.id)} onChange={(e) => set({ [f.id]: e.target.value })} options={[...new Set([...(get(f.id) ? [get(f.id)] : []), ...valuesOf(data!, f, get)])].map((v) => ({ value: v, label: named(f, v) }))} />
    </Field>
  );
  /** Another period: a month end that is not in it goes. */
  const show = (next: string | null) => {
    const to = inAddress(next);
    const there = firstsOf(monthsIn((name) => to[name] ?? "", plan.defaultMonths), active.cutoff);
    set({ ...to, ...(!there.some((m) => m.slice(0, 7) === end) && { end: null }) });
  };
  const { from, months: count } = period(months);
  const all = monthsAfter(active.cutoff);
  const nth = from ? all.findIndex((m) => m.startsWith(from)) : 0;
  const start = (skip: number) => show(skip ? rangeOf(all[skip]!, Math.min(count, REACH - skip)) : count === plan.defaultMonths ? null : String(count));
  const clear = () => set({ q: null, ...Object.fromEntries(filters_.map((f) => [f.id, null])) });
  const filters = (
    <>
      <SearchInput label={REPORTS.search} placeholder={REPORTS.placeholder} value={view.typed} onChange={view.type} />
      {whole && whole.views.length > 0 && (
        <Select className="nx-pick" aria-label={REPORTS.views} value={id} onChange={(e) => void choose(e.target.value)} options={[{ value: whole.id, label: REPORTS.whole }, ...whole.views.map((v) => ({ value: v.id, label: v.name }))]} />
      )}
      <Select className="nx-pick" aria-label={REPORTS.first} value={String(nth)} onChange={(e) => start(Number(e.target.value))} options={all.map((m, i) => ({ value: String(i), label: REPORTS.from(month(m)) }))} />
      <Period months={months} plan={plan} onChange={show} />
      {data?.ends && <Select className="nx-pick" aria-label={REPORTS.end} placeholder={REPORTS.lowest} value={end} onChange={(e) => set({ end: e.target.value })} options={firsts.map((m) => ({ value: m.slice(0, 7), label: REPORTS.endOf(month(m)) }))} />}
      <Select className="nx-pick" aria-label={REPORTS.group} value={group?.id ?? FLAT} onChange={(e) => set({ by: e.target.value === usual ? null : e.target.value })} options={[...(data?.groups ?? []).map((g) => ({ value: g.id, label: g.label })), { value: FLAT, label: REPORTS.noGroup }]} />
      {small ? filters_.map(pick) : (
        <Popover
          label="Filters"
          trigger={<Button icon={<SlidersHorizontal />} className={chosen.length ? "hd-btn-on" : undefined}>Filters{chosen.length > 0 && <span className="hd-pagebar-on" aria-label={`${chosen.length} on`}>{chosen.length}</span>}</Button>}
        >
          <div className="nx-choose">
            {filters_.map(pick)}
            {chosen.length > 0 && <Button onClick={clear}>{NO_FILTERS}</Button>}
          </div>
        </Popover>
      )}
    </>
  );

  const write = () => {
    if (!data || answer.old) return excel.write(0, data?.noun ?? { one: "row", other: "rows" }, async () => undefined);
    const now = shown(rows, columns, list.state);
    const said = [data.ends && end && `${REPORTS.end}: ${month(`${end}-01`)}`, ...chosen.map(({ f, value }) => `${f.label}: ${named(f, value)}`), text.trim() && `“${text.trim()}”`].filter(Boolean);
    excel.write(now.rows.length, data.noun, () => reportExcel(data, { months, ...(data.ends && end && { end }), rows: now.rows.map((r) => r.key), columns: now.columns.map((c) => c.id), group: group?.id ?? null, shown: said.join(", ") }));
  };
  const asks = (of: string) => chosen.find((c) => c.f.asks && c.f.id === of)?.value ?? "";
  const failed = every.error && !every.busy && !asked;
  const instead = outside(months, plan, active, failed ? every : answer, set);
  return (
    <DataPage
      title="Reports"
      strip={
        <>
          <Top
            title="Reports"
            views={<Views label="The reports" value={whole?.id ?? id} onChange={(next) => void choose(next)} tabs={(heads ?? []).map((r) => ({ value: r.id, label: r.name, count: every.old ? null : r.rows }))} />}
            filters={data ? filters : undefined}
            on={chosen.length + (text ? 1 : 0) + (months === plan.defaultMonths ? 0 : 1)}
            plan={plan}
            active={active}
            mayPublish={user.mayPublish}
            excel={{ onWrite: write, busy: excel.busy }}
            fault={excel.fault}
            notice={kept.notice}
          />
          {(asks("group") || asks("sec")) && (
            <Notice tone="warning" action={<Button onClick={() => set({ group: null, sec: null })}>{NO_FILTERS}</Button>}>
              <b>Plant-wide quantities.</b> {plantWide(asks("group"), asks("sec"))}
            </Notice>
          )}
        </>
      }
      table={
        failed ? (
          <div className="nx-scroll">{instead ?? <Failed title={REPORTS.failed} onRetry={every.again}>{every.error!.message}</Failed>}</div>
        ) : (
          <div className="nx-tight">
            <List
              key={id}
              list={list}
              answer={{ ...answer, data, busy: answer.busy || !id, waits: answer.waits ?? every.waits }}
              failed={REPORTS.failed}
              instead={instead}
              mayPublish={user.mayPublish}
              label={data?.name ?? "Report"}
              toolbar={<><Bar>{data && filters}</Bar>{data && kept.pick}</>}
              columns={columns}
              rows={rows}
              rowKey={(r) => String(r.key)}
              noun={data?.noun}
              // A name can be as long as its column, so the number stands under it.
              groupBy={group && { key: (r) => String(r.cells[at(group.id)]), head: (name, of) => <span className="nx-two"><strong>{name}</strong><small className="hd-note">{format.count(of.length, data!.noun)}</small></span> }}
              onOpen={data && isOpen(leadsTo(data, "", months)) ? (r) => void go(leadsTo(data, r.opens, months)) : undefined}
              note={data && REPORTS.means(data.one, data.page)}
              empty={data?.rows.length ? <Empty title={REPORTS.noneFits} action={<Button onClick={clear}>{NO_FILTERS}</Button>} /> : <Empty title={REPORTS.none} />}
            />
          </div>
        )
      }
    />
  );
}

/** Where a row leads: its material, its supplier, its order or what is to be done about its material, on the page that has it. */
function leadsTo({ opens }: Report, key: string, months: Months): string {
  if (opens === "order") return to.order(key, months);
  if (opens === "supplier") return to.supplier(key, months);
  if (opens === "action") return to.procurement({ view: "material", months, open: key });
  const [code = "", uom = ""] = key.split("|");
  return to.material({ code, uom }, months);
}

// ------------------------------------------------------------------ what can be chosen

/** What a filter can say in this plan. Of the two about who asks, a SEC item is one of the product group that is on. */
function valuesOf(of: Report, f: ReportFilter, get: (name: string) => string): string[] {
  const at = of.columns.findIndex((c) => c.id === f.id);
  const found = f.asks
    ? of.asks.filter((a) => f.id !== "sec" || !get("group") || (a.group || NONE) === get("group")).map((a) => (f.id === "sec" ? a.sec : a.group) || NONE)
    : of.rows.map((r) => String(r.cells[at]));
  // As its headings follow each other, such as the states of page 12.
  const turn = f.asks ? [] : (of.groups.find((g) => g.id === f.id)?.turn ?? []);
  return [...new Set(found)].sort((a, b) => turn.indexOf(a) - turn.indexOf(b) || Number(a === NONE) - Number(b === NONE) || a.localeCompare(b, undefined, { numeric: true }));
}
/** `month`: how a month is said, where that is what it chooses. What an address asks for that is none stays as it is. */
const nameOf = (f: ReportFilter, value: string, month?: (first: string) => string) => (f.asks && value === NONE ? (f.id === "sec" ? NO_SEC : GROUP.none) : month && DAY.test(value) && isMonth(value.slice(0, 7)) ? month(value) : value);

/** The rows that the filters leave, those under the first heading first. The table and the file take them in this order. */
function rowsOf(of: Report, text: string, chosen: { f: ReportFilter; value: string }[], group: string | undefined): ReportRow[] {
  const at = (id: string) => of.columns.findIndex((c) => c.id === id);
  const fits = wordsOf(text);
  const said = of.columns.flatMap((c, i) => (c.kind === "text" ? [i] : []));
  const own = chosen.filter(({ f }) => !f.asks).map(({ f, value }) => ({ i: at(f.id), value }));
  // One order has to have both: a group with a SEC item of another one is nobody.
  const who = chosen.filter(({ f }) => f.asks);
  const asks = of.asks.map((a) => who.every(({ f, value }) => ((f.id === "sec" ? a.sec : a.group) || NONE) === value));
  const left = of.rows.filter((r) => own.every(({ i, value }) => String(r.cells[i]) === value) && (!who.length || r.asks.some((i) => asks[i])) && fits(...said.map((i) => String(r.cells[i] ?? "")), ...of.columns.map((c) => underOf(r, c))));
  const turn = of.groups.find((g) => g.id === group)?.turn;
  if (!turn) return left;
  const place = new Map(turn.map((name, i) => [name, i]));
  const under = at(group!);
  return left.toSorted((a, b) => place.get(String(a.cells[under]))! - place.get(String(b.cells[under]))!);
}

// ------------------------------------------------------------------ the columns

/** What a row says in small letters under a cell, such as why an order has no material lines. */
const underOf = (r: ReportRow, { id, under }: ReportColumn) => {
  const said = under && r.under?.[id];
  return said == null ? "" : under!.says.replace("{}", typeof said === "number" ? quantity(said) : said);
};
const DAY = /^\d{4}-\d\d-\d\d$/;
function columnsOf(of: Report, format: Format, phone: boolean): Column<ReportRow>[] {
  return of.columns.map((c, i): Column<ReportRow> => ({
    id: c.id,
    header: c.head,
    kind: c.kind === "month" ? "date" : c.kind,
    // A word in place of a day, “as soon as possible”, comes before every day: a space does.
    value: (r) => { const v = r.cells[i] ?? null; return c.kind === "date" && typeof v === "string" && v && !DAY.test(v) ? ` ${v}` : v; },
    cell: (r) => {
      const said = <Say of={r.cells[i] ?? null} column={c} format={format} strong={i === 0} />;
      const more = underOf(r, c);
      return more ? <span className="nx-two">{said}<small className="hd-note" title={c.under!.means}>{more}</small></span> : said;
    },
    width: phone && i === 0 ? Math.min(c.width, 130) : c.width,
    pinned: i === 0,
    hidden: c.hidden,
    filterable: false, // what can be chosen stands in the bar, in the address and in the notes of the file
  }));
}
function Say({ of, column: { kind, means }, format, strong }: { of: Cell; column: ReportColumn; format: Format; strong: boolean }): ReactNode {
  if (of === "") return null;
  if (kind === "number") return <span title={of === null ? REPORTS.notKnown : means || undefined} data-tone={of !== null && Number(of) < 0 ? "danger" : undefined}>{inList(of as number | null)}</span>;
  if (of === null) return <span className="hd-muted">{REPORTS.notKnown}</span>;
  if (kind === "month") return <span className="nx-day">{format.monthShort(String(of))} {String(of).slice(0, 4)}</span>;
  if (kind === "date") return DAY.test(String(of)) ? <span className="nx-day">{format.date(String(of))}</span> : <span className="nx-few">{of}</span>;
  return strong ? <strong>{of}</strong> : <span className="nx-few" title={String(of)}>{of}</span>;
}
