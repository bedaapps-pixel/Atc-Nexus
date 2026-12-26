import { SlidersHorizontal } from "lucide-react";
import { Badge, Button, Empty, Field, Notice, Popover, SearchInput, useHadi, useMedia, type Column, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useEffect, useEffectEvent, useMemo, useRef, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate, useNavigationType, useParams } from "react-router";
import { isOpen, to } from "../addresses";
import { longExcel, report, reportExcel, reports, type Cell, type Report, type ReportColumn, type ReportFilter, type ReportRow, type Share } from "../api/reports";
import { ofReports } from "../api/views";
import { Chooser } from "../Chooser";
import { useAnswer, useList, useLoad, useView, type Begins } from "../hooks";
import { REPORT_NAMES, REPORT_PAGE } from "../kept";
import { useKept } from "../KeptViews";
import { may } from "../api/session";
import { hears, isBuilt, rowsIn, useMine } from "../my-reports";
import { Bar, List, outside, Period, Top, Up, Views, useExcel, type PageProps } from "../parts";
import { inList, quantity } from "../quantity";
import { asked as period, firstsOf, inAddress, isMonth, keptIn, monthsAfter, monthsIn, rangeOf, REACH, type Months } from "../range";
import { useOffer } from "../ring/offers";
import { wordsOf } from "../search";
import { among, either, partsOf } from "../several";
import { shown } from "../table";
import { ofReport, ofReportHead } from "../tells/reports";
import { GROUP, NONE, NO_FILTERS, NO_SEC } from "../words";
import { KEPT } from "../words/kept";
import { FROM, MY, REPORTS, SHARE } from "../words/reports";
import { plantWide } from "../words/shortages";
import { Barred, builtOf, MyStrip, Said, TINT, Tops, waitsIn } from "./ReportLook";
import { TasksOfReport } from "./TasksAbout";

/** The rows as they are, in place of `by`: under no headings. */
const FLAT = "-";
/** What of the address does not ask for other rows of a long report. */
const ASIDE = ["months", "from", "end"];

/**
 * One report (p19, T090, T114): one page for all of them. Which there are, their ready-made views, their columns,
 * filters and groups the server says, so that a further one stands here by itself. No figure is worked out: each is the
 * one of its page (R048). Of a long one (T111) the server searches, filters, sorts and groups the rows too. One that a
 * person had Ask AI build (T153) comes the same way, and only to those who have it.
 */
export function ReportView({ plan, active, user, onStop }: PageProps) {
  const { format } = useHadi();
  const { id = "" } = useParams();
  const view = useView();
  const { get, set } = view;
  const go = useNavigate();
  const excel = useExcel(onStop);
  const small = useMedia("(max-width: 900px)");
  const phone = useMedia("(max-width: 640px)");
  const months = monthsIn(get, plan.defaultMonths);
  const firsts = firstsOf(months, active.cutoff);
  const text = get("q");
  // Of a kept view or a link of before, for a month that is not shown: the report opens without it.
  const end = firsts.some((m) => m.slice(0, 7) === get("end")) ? get("end") : "";

  const { mine, look: version } = useMine(plan.revision, onStop, months);
  const every = useAnswer(`${plan.revision} ${months}`, () => reports(plan.revision, months), onStop);
  const reads = every.data?.reports;
  const heads = useMemo(() => reads && [...builtOf(mine), ...reads], [reads, mine]);
  /** The report that is open, or the one whose ready-made view is. */
  const whole = heads?.find((r) => r.id === id || r.views.some((v) => v.id === id));
  const head = whole && [whole, ...whole.views].find((r) => r.id === id);

  const { search } = useLocation();
  const list = useList(REPORT_PAGE(id), plan.revision, search);
  const { sort, page } = list.state;
  const by = JSON.stringify([...new URLSearchParams(search)].filter(([name]) => !ASIDE.includes(name)));
  const ask = useMemo(() => {
    const { q = "", by: group = "", ...chosen } = Object.fromEntries(JSON.parse(by) as [string, string][]);
    return { q: q.trim(), by: group, chosen, sort: sort.map((s) => `${s.desc ? "-" : ""}${s.id}`).join(), page };
  }, [by, sort, page]);
  const asks = by === "[]" && !ask.sort && page === 1 ? "" : JSON.stringify(ask);
  const about = `${plan.revision} ${months} ${id} ${end}`;
  // Whether its rows come in parts the list of all reports says. Without a choice in the address it is the same question.
  const known = head ?? (every.error || isBuilt(id) ? { long: false } : undefined);
  const long = !!known?.long;
  const answer = useAnswer(!known && asks ? null : `${about} ${version ?? ""} ${long ? asks : ""}`, async () => ({ about, version, by: ask.by, of: await report(id, plan.revision, months, end, long && asks ? ask : undefined, version) }), onStop);
  const data = answer.data?.of ?? null;
  const look = data?.look;
  // Other rows of the same report are on their way, or the same set up in another way: those that are here stay meanwhile.
  const old = answer.data?.about !== about;
  const names = useMemo(() => [...REPORT_NAMES, ...(data?.ends ? ["end"] : []), ...(data?.filters ?? []).map((f) => f.id)], [data]);

  /** What it opens under stays out of the address. */
  const usual = look?.group || (data?.grouped ? (data.groups[0]?.id ?? FLAT) : FLAT);
  const headed = get("by") || usual;
  const group = headed === FLAT ? undefined : (data?.groups.find((g) => g.id === headed) ?? data?.groups.find((g) => g.id === usual));
  const chosen = (data?.filters ?? []).flatMap((f) => (get(f.id) ? [{ f, value: get(f.id) }] : []));
  const opens = data?.opens;
  const leads = useMemo(() => (opens ? (r: ReportRow) => leadsTo({ opens }, r.opens) : undefined), [opens]);
  const columns = useMemo(() => (data ? columnsOf(data, format, phone) : []), [data, format, phone]);
  // `chosen` is made anew each time from what stands in the address: `by` says whether it is another.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => (!data ? [] : data.long ? data.rows : rowsOf(data, text, chosen, group?.id)), [data, text, group?.id, by]);
  useLaidOut(id, answer.old ? null : data, answer.data?.version, list, () => { if (get("by")) set({ by: null }); });
  /** As the server takes what is chosen here. */
  const picks = { q: text.trim(), chosen: Object.fromEntries(chosen.map(({ f, value }) => [f.id, value])) };
  const at = (of: string) => data!.columns.findIndex((c) => c.id === of);

  const filters_ = data?.filters ?? [];
  const month = (first: string) => `${format.monthShort(first)} ${first.slice(0, 4)}`;
  const named = (f: ReportFilter, value: string) => nameOf(f, value, data?.columns[at(f.id)]?.kind === "month" ? month : undefined);
  const absent = data ? chosen.flatMap(({ f, value }) => { const there = valuesOf(data, f, get); return partsOf(value).filter((v) => !there.includes(v)).map((v) => `${f.label} “${named(f, v)}”`); }) : [];
  if (data?.ends && get("end") !== end) absent.push(`${REPORTS.end} “${isMonth(get("end")) ? month(`${get("end")}-01`) : get("end")}”`);
  const kept = useKept({ page: REPORT_PAGE(id), names, view: keptIn(view, plan.defaultMonths), table: list, columns: data ? columns : null, absent, first: active.cutoff, onStop });

  // ------------------------------------------------------------------ another report, or a view of this one

  // Those that the person kept under the ready-made views stand in the same strip, so it is the same on each of them.
  const own = useLoad("own", ofReports, onStop);
  const family = whole ? [whole, ...whole.views] : [];
  const keptOf = (of: string) => (of === id ? kept.all : (own.data?.views[REPORT_PAGE(of)] ?? []));
  const tabs = whole && [
    // The one that is open stays in the strip, also when it is off the list.
    ...family.filter((r) => r === whole || r.id === id || !mine.removed.includes(r.id)).map((r) => ({ value: r.id, label: r === whole ? REPORTS.whole : (mine.names[r.id] ?? r.name), count: every.old ? null : rowsIn(r, mine) })),
    ...family.flatMap((r) => keptOf(r.id).map((v) => ({ value: `${r.id} ${v.id}`, label: v === kept.on && kept.changed ? `${v.name}, ${KEPT.changed}` : v.name }))),
  ];
  /** Another report takes along only the period. It has an address of its own, so Back leads to this one. */
  const leaves = useRef(false); // pressed twice, or on before the next one is drawn: one step for Back, and the last counts
  const lead = (next: string, focus: string, view?: string) => {
    const stay = months === plan.defaultMonths || view ? undefined : months;
    void go(to.report(next, { months: stay, kept: view ? Number(view) : undefined }), { replace: leaves.current, state: { begins: !view, focus } satisfies Begins });
    leaves.current = true;
  };
  const choose = (tab: string) => {
    const [next = "", view] = tab.split(" ");
    if (next !== id) return lead(next, "tab", view);
    kept.choose(kept.all.find((v) => String(v.id) === view) ?? null);
  };
  const strip = useRef<HTMLDivElement>(null);
  const pick = useRef<HTMLButtonElement>(null);
  // What was pressed went with the report before: its place here has the focus. Back finds it by itself (`useBack`).
  const { state } = useLocation();
  const focus = useNavigationType() === "POP" ? undefined : (state as Begins | null)?.focus;
  const there = !!whole;
  useEffect(() => {
    if (!there || !focus || document.activeElement !== document.body) return;
    (focus === "tab" ? strip.current?.querySelector<HTMLElement>("[role=tab][aria-selected=true]") : pick.current)?.focus();
  }, [there, focus]);
  const views = (
    <>
      <Up href={to.reports()}>{REPORTS.all}</Up>
      <Chooser ref={pick} className="nx-report" label={REPORTS.choose} value={whole?.id ?? ""} onChange={(v) => lead(v, "report")} options={heads?.filter((r) => r === whole || !mine.removed.includes(r.id)).map((r) => ({ value: r.id, label: mine.names[r.id] ?? r.name })) ?? [{ value: "", label: data?.name ?? "" }]} />
      {tabs && <Views ref={strip} label={REPORTS.ofIt(whole.name)} value={kept.on ? `${id} ${kept.on.id}` : id} onChange={choose} tabs={tabs} />}
    </>
  );

  // ------------------------------------------------------------------ what can be chosen of it

  const choice = (f: ReportFilter) => (
    <Field key={f.id} label={f.label}>
      <Chooser label={f.label} several={REPORTS.several(f.label, f.all)} all={f.all} value={get(f.id)} onChange={(v) => set({ [f.id]: v })} options={[...new Set([...valuesOf(data!, f, get), ...partsOf(get(f.id))])].map((v) => ({ value: v, label: named(f, v) }))} />
    </Field>
  );
  /** Another period: a month end that is not in it goes. */
  const show = (next: string | null) => {
    const to = inAddress(next);
    const there = firstsOf(monthsIn((name) => to[name] ?? "", plan.defaultMonths), active.cutoff);
    set({ ...to, ...(!there.some((m) => m.slice(0, 7) === end) && { end: null }) });
  };
  useOffer("months", { at: months, show });
  const { from, months: count } = period(months);
  const all = monthsAfter(active.cutoff);
  const nth = from ? all.findIndex((m) => m.startsWith(from)) : 0;
  const start = (skip: number) => show(skip ? rangeOf(all[skip]!, Math.min(count, REACH - skip)) : count === plan.defaultMonths ? null : String(count));
  const clear = () => set({ q: null, ...Object.fromEntries(filters_.map((f) => [f.id, null])) });
  const off = { on: chosen.length + (text ? 1 : 0), onClear: clear };
  const filters = (
    <>
      <SearchInput label={REPORTS.search} placeholder={REPORTS.placeholder} value={view.typed} onChange={view.type} />
      <Chooser label={REPORTS.first} value={String(nth)} onChange={(v) => start(Number(v))} options={all.map((m, i) => ({ value: String(i), label: REPORTS.from(month(m)) }))} />
      <Period months={months} plan={plan} onChange={show} />
      {data?.ends && <Chooser label={REPORTS.end} all={REPORTS.lowest} value={end} onChange={(v) => set({ end: v })} options={firsts.map((m) => ({ value: m.slice(0, 7), label: REPORTS.endOf(month(m)) }))} />}
      <Chooser label={REPORTS.group} value={group?.id ?? FLAT} onChange={(v) => set({ by: v === usual ? null : v })} options={[...(data?.groups ?? []).map((g) => ({ value: g.id, label: g.label })), { value: FLAT, label: REPORTS.noGroup }]} />
      {small ? filters_.map(choice) : (
        <Popover
          label="Filters"
          trigger={<Button icon={<SlidersHorizontal />} className={chosen.length ? "hd-btn-on" : undefined}>Filters{chosen.length > 0 && <span className="hd-pagebar-on" aria-label={`${chosen.length} on`}>{chosen.length}</span>}</Button>}
        >
          <div className="nx-choose">
            {filters_.map(choice)}
            {chosen.length > 0 && <Button onClick={clear}>{NO_FILTERS}</Button>}
          </div>
        </Popover>
      )}
    </>
  );

  const shows = [data?.ends && end && `${REPORTS.end}: ${month(`${end}-01`)}`, ...chosen.map(({ f, value }) => `${f.label}: ${either(partsOf(value).map((v) => named(f, v)))}`), text.trim() && `“${text.trim()}”`].filter(Boolean).join(", ");
  const write = () => {
    if (!data || old) return excel.write(0, data?.noun ?? { one: "row", other: "rows" }, async () => undefined);
    const now = shown(rows, columns, list.state);
    const both = { months, ...(data.ends && end && { end }), columns: now.columns.map((c) => c.id), shown: shows };
    if (data.long) excel.write(data.long.total, data.noun, () => longExcel(data, ask, both));
    else excel.write(now.rows.length, data.noun, () => hears(reportExcel(data, { ...both, ...picks, rows: now.rows.map((r) => r.key), group: group?.id ?? null })));
  };
  const who = (of: string) => chosen.find((c) => c.f.asks && c.f.id === of)?.value ?? "";
  const { size = 0, total = 0 } = data?.long ?? {};
  const first = (page - 1) * size;
  // One that was built is there for whoever has it. To anybody else the server says so, and it can be shown to them later.
  const nobodys = isBuilt(id) && answer.error?.code === "gone" && !answer.busy;
  const instead = outside(months, plan, active, answer, set) ?? (nobodys ? <Empty title={MY.notThere} action={<Button onClick={() => void go(to.reports())}>{MY.toAll}</Button>}>{MY.notThereMeans}</Empty> : null);
  if (heads && !whole && !isBuilt(id)) return <Navigate to={to.reports()} replace />; // an old link, or a name that never was
  const over = look && (look.later ?? look.over);
  /** What is over the table counts the rows that are left, so it is asked for when they are not all of them. One that counts the rows of another report goes by what is chosen, also when that leaves every row here. And one that could not be worked out just now is asked for again. Where only the first rows are here, a choice says nothing of the others, and the server says so. */
  const which = !data || !over ? undefined : data.long ? { ask } : rows.length < data.rows.length || waitsIn(look.over) || (off.on > 0 && (look.first || [...over.figures, ...over.charts].some((x) => x.from))) ? { rows, ...picks } : undefined;
  return (
    <DataPage
      title={data?.name ?? REPORTS.all}
      strip={
        <>
          <Top
            title={data?.name ?? REPORTS.all}
            views={views}
            filters={data ? filters : undefined}
            shows={[group && `grouped ${group.label.toLowerCase()}`, shows].filter(Boolean).join(" · ")}
            months={months}
            clear={off}
            on={off.on + (months === plan.defaultMonths ? 0 : 1)}
            plan={plan}
            active={active}
            mayPublish={user.mayPublish}
            // How many rows a long one has is known when they are here.
            part={total > size ? REPORTS.part(format.number(first + 1), format.number(Math.min(first + size, total)), format.number(total)) : undefined}
            fault={excel.fault}
            notice={kept.notice}
          />
          {data && !data.long && (who("group") || who("sec")) && (
            <Notice tone="warning" action={<Button onClick={() => set({ group: null, sec: null })}>{NO_FILTERS}</Button>}>
              <b>Plant-wide quantities.</b> {plantWide(who("group"), who("sec"))}
            </Notice>
          )}
          {whole && <MyStrip key={id} id={id} name={mine.names[id] ?? head!.name} mine={mine} look={old ? undefined : look} forAll={may(user, "accounts")} onStop={onStop} />}
          {data && look && over && !old && over.figures.length + over.charts.length > 0 && !instead && (
            <Tops of={data} look={look} months={months} end={end || undefined} rows={which} asks={JSON.stringify([answer.data?.version, picks])} onStop={onStop} />
          )}
          {data && look && !old && <Said look={look} grouped={!!group} rows={data.rows.length} />}
        </>
      }
      table={
        <div className="nx-tight" data-amber={look?.rules.some((r) => r.tone === "amber") || undefined}>
          <List
            list={list}
            excel={{ onWrite: write, busy: excel.busy || (long && answer.busy && !old) }}
            answer={{ ...answer, data, old, busy: answer.busy || (!known && !!asks), waits: answer.waits ?? every.waits }}
            failed={REPORTS.failed}
            instead={instead}
            mayPublish={user.mayPublish}
            label={data?.name ?? "Report"}
            toolbar={<><Bar clear={data ? off : undefined}>{data && filters}</Bar>{data && <TasksOfReport id={id} name={look?.name ?? data.name} />}{data && kept.keep}</>}
            columns={columns}
            rows={rows}
            rowKey={(r) => String(r.key)}
            leads={leads}
            tells={(r, column) => ofReport(data!, r, column)}
            means={(column) => ofReportHead(data, column)}
            noun={data?.noun}
            server={data?.long ? { total, pageSize: size } : undefined}
            expand={data?.long ? (r) => <From of={r} columns={data.columns} format={format} /> : undefined}
            // A name can be as long as its column, so the number stands under it. Of a long one it comes with the rows under it.
            groupBy={group && !(data?.long && answer.data?.by !== ask.by) ? { key: (r) => String(r.cells[at(group.id)]), head: (name, of) => <span className="nx-two"><strong>{name}</strong><small className="hd-note">{format.count(data!.long?.groups[name] ?? of.length, data!.noun)}</small></span> } : undefined}
            onOpen={data?.opens && isOpen(leadsTo(data, "", months)) ? (r) => void go(leadsTo(data, r.opens, months)) : undefined}
            note={data && (data.long ? `${REPORTS.partMeans(data.one, data.page)} ${data.long.said}` : REPORTS.means(data.one, data.page, data.figures))}
            empty={data?.rows.length || chosen.length || text ? <Empty title={REPORTS.noneFits} action={<Button onClick={clear}>{NO_FILTERS}</Button>} /> : <Empty title={REPORTS.none} />}
          />
        </div>
      }
    />
  );
}

/**
 * Ask AI, or the way back from it, put the columns, the order or the headings in another way while the page was open.
 * What the person had set by hand on that very thing would hide it, so it gives way; the rest of it stays.
 */
function useLaidOut(id: string, of: Report | null, version: number | undefined, list: ReturnType<typeof useList>, ungroup: () => void) {
  const before = useRef<{ id: string; version: number | undefined; order: string[]; hidden: Record<string, boolean>; sorted: string; group: string } | null>(null);
  const lay = useEffectEvent((now: Report) => {
    const next = {
      id, version, order: now.columns.map((c) => c.id), sorted: JSON.stringify(now.look?.sort ?? []), group: now.look?.group ?? "",
      hidden: Object.fromEntries(now.columns.map((c) => [c.id, !!c.hidden])),
    };
    const was = before.current;
    before.current = next;
    // In another period there are other columns: that is no change of the set-up, and takes nothing from the person.
    if (was?.id !== id || was.version === version) return;
    const { sort, order, hidden } = list.state;
    const both = (some: string[], other: string[]) => some.filter((c) => other.includes(c)).join();
    const moved = both(next.order, was.order) !== both(was.order, next.order);
    const kept = Object.fromEntries(Object.entries(hidden).filter(([c]) => !(c in next.hidden) || !(c in was.hidden) || next.hidden[c] === was.hidden[c]));
    const state = { ...list.state, sort: next.sorted === was.sorted ? sort : [], order: moved ? [] : order, hidden: kept };
    if (JSON.stringify(state) !== JSON.stringify(list.state)) list.onState({ ...state, page: 1 });
    if (next.group !== was.group) ungroup();
  });
  useEffect(() => { if (of) lay(of); }, [of]);
}

/** Under a row that is opened: where its quantity comes from, each delivery with its transfer and its row (C4). */
function From({ of, columns, format }: { of: ReportRow; columns: ReportColumn[]; format: Format }) {
  const unit = String(of.cells[columns.findIndex((c) => c.id === "uom")] ?? "");
  if (!of.detail?.length) return <p className="nx-from">{of.cells.includes(null) ? SHARE.unknown : SHARE.nothing}</p>;
  const said = (s: Share) => [
    s.from === "late" && (s.due ? SHARE.due(format.date(s.due)) : SHARE.noDue),
    s.usable && SHARE.usable(format.date(s.usable)),
    s.row !== undefined && (s.transfer ? SHARE.transfer(s.transfer, s.row) : SHARE.row(s.row)),
  ].filter(Boolean).map((x) => ` ${x}.`).join("");
  return (
    <ul className="nx-from">
      {of.detail.map((s, i) => (
        <li key={i}>
          <Badge tone={FROM[s.from].tone}>{FROM[s.from].says}</Badge>
          <span><b>{quantity(s.qty)} {unit}</b>{s.row !== undefined && <> of {s.po ?? SHARE.noPo}, {s.supplier ?? SHARE.noSupplier}.{said(s)}</>}</span>
        </li>
      ))}
    </ul>
  );
}

/** Where a row leads: its material, its supplier, its order or what is to be done about its material, on the page that has it. */
function leadsTo({ opens }: Pick<Report, "opens">, key: string, months?: Months): string {
  if (opens === "order") return to.order(key, months);
  if (opens === "supplier") return to.supplier(key, months);
  if (opens === "action") return to.procurement({ view: "material", months, open: key });
  const [code = "", uom = ""] = key.split("|");
  return to.material({ code, uom }, months);
}

// ------------------------------------------------------------------ what can be chosen

/** What a filter can say in this plan. Of the two about who asks, a SEC item is one of a product group that is on. */
function valuesOf(of: Report, f: ReportFilter, get: (name: string) => string): string[] {
  if (of.long) return of.long.choices[f.id] ?? [];
  const at = of.columns.findIndex((c) => c.id === f.id);
  const inGroup = among(f.id === "sec" ? get("group") : "");
  const found = f.asks
    ? of.asks.filter((a) => inGroup(a.group || NONE)).map((a) => (f.id === "sec" ? a.sec : a.group) || NONE)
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
  const own = chosen.filter(({ f }) => !f.asks).map(({ f, value }) => ({ i: at(f.id), fits: among(value) }));
  // One order has to have both: a group with a SEC item of another one is nobody.
  const who = chosen.filter(({ f }) => f.asks).map(({ f, value }) => ({ f, fits: among(value) }));
  const asks = of.asks.map((a) => who.every(({ f, fits }) => fits((f.id === "sec" ? a.sec : a.group) || NONE)));
  const left = of.rows.filter((r) => own.every(({ i, fits }) => fits(String(r.cells[i]))) && (!who.length || r.asks.some((i) => asks[i])) && fits(...said.map((i) => String(r.cells[i] ?? "")), ...of.columns.map((c) => underOf(r, c))));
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
const UNIT = "uom";
/** A bar and its number have room for each other. Those columns take it from the widest one of words, so that the table stays as wide as the page. */
const BARRED = 130;
const WORDS = 160;
/** What a letter of a heading takes, and the room beside it for the sign of the order and the line to pull. */
const LETTER = 8;
const BESIDE_HEAD = 34;
function widthsOf({ columns, look }: Report): number[] {
  // A heading somebody named is as wide as its longest word, which else breaks in the middle.
  const wide = (head: string): number => Math.max(...head.split(/\s+/).map((word) => word.length)) * LETTER + BESIDE_HEAD;
  const all = columns.map((c) => (look ? Math.max(c.width, wide(c.head), look.bars[c.id] ? BARRED : 0) : c.width));
  const more = columns.reduce((sum, c, i) => sum + (c.hidden ? 0 : all[i]! - c.width), 0);
  const widest = columns.reduce((best, c, i) => (i && !c.hidden && c.kind === "text" && c.width > (columns[best]?.width ?? 0) ? i : best), -1);
  if (widest > 0) all[widest] = Math.max(Math.min(all[widest]!, WORDS), all[widest]! - more);
  return all;
}
function columnsOf(of: Report, format: Format, phone: boolean): Column<ReportRow>[] {
  const { look } = of;
  const unit = of.columns.findIndex((c) => c.id === UNIT);
  const widths = widthsOf(of);
  /** The mark by which Ask AI finds the column, its colour and its bar. */
  const dressed = (r: ReportRow, i: number, said: ReactNode): ReactNode => {
    const { id } = of.columns[i]!;
    const own = r.tones?.[id];
    const row = i === 0 ? r.tones?.[""] : undefined;
    const bars = look!.bars[id];
    return (
      <>
        {bars ? <Barred value={r.cells[i]} most={bars[String(r.cells[unit] ?? "")] ?? bars[""]} tint={own && TINT[own]}>{said}</Barred> : own ? <span data-tint={TINT[own]}>{said}</span> : said}
        {(own || row) && <span className="hd-sr"> {[own && REPORTS.toned(own), row && REPORTS.tonedRow(row)].filter(Boolean).join(", ")}</span>}
        <i hidden data-shows={`column:${id}`} data-row-tint={row && TINT[row]} />
      </>
    );
  };
  return of.columns.map((c, i): Column<ReportRow> => ({
    id: c.id,
    header: c.head,
    kind: c.kind === "month" ? "date" : c.kind,
    // A word in place of a day, “as soon as possible”, comes before every day: a space does.
    value: (r) => { const v = r.cells[i] ?? null; return c.kind === "date" && typeof v === "string" && v && !DAY.test(v) ? ` ${v}` : v; },
    cell: (r) => {
      const said = <Say of={r.cells[i] ?? null} column={c} format={format} strong={i === 0} />;
      const more = underOf(r, c);
      const whole = more ? <span className="nx-two">{said}<small className="hd-note" title={c.under!.means}>{more}</small></span> : said;
      return look ? dressed(r, i, whole) : whole;
    },
    width: phone && i === 0 ? Math.min(c.width, 130) : widths[i],
    pinned: i === 0,
    hidden: c.hidden,
    sortable: c.sorts,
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
