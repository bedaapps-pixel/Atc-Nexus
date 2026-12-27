import { SlidersHorizontal } from "lucide-react";
import { Badge, Button, Empty, Failed, Field, Loading, Popover, SearchInput, Segmented, ZoomControl, fold, useHadi, useMedia, useToast, useZoom, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type RefObject } from "react";
import { buying, buyingExcel, type Action, type ActionRow, type Affecting, type Call, type Origin } from "../api/buying";
import { keyOf } from "../api/materials";
import { may } from "../api/session";
import { nameOf } from "../board";
import { Chooser } from "../Chooser";
import { ColumnsButton, Pull, seen, type Head } from "../Columns";
import { copy, useAnswer, useList, useSpot, useView, type Answered, type ListState } from "../hooks";
import { useKept } from "../KeptViews";
import { SidePanel, withSteps } from "../Panel";
import { Bar, Code, Excel, outside, Period, Taken, Top, Views, Waits, useExcel, useListOffer, type ExcelProps, type PageProps } from "../parts";
import { inList, quantity } from "../quantity";
import { inAddress, keptIn, monthsIn } from "../range";
import { useOffer } from "../ring/offers";
import { rowsBy } from "../search";
import { useFollow } from "../steps";
import { Ticks, useOneTask, type Sum } from "../Ticks";
import { among, either, joined, known, partsOf } from "../several";
import { isOn } from "../switches";
import { useEdge } from "../edge";
import { useFullList } from "../full";
import { ofAction } from "../tells/buying";
import { byRow, useTells } from "../tells/told";
import { MATERIALS, NO_FILTERS, ORDERS } from "../words";
import { ACTIONS, FIRST } from "../words/actions";
import { ACTION_ROWS, COLUMNS, COME, COPY, COUNTS, LATE_LINES, LATE_NEEDED, NO_ACTION, NO_SUPPLIER, ORIGIN, SOON_AS_POSSIBLE, STILL, STILL_MEANS, SUPPLIERS, UNASSIGNED, VIEWS, WAITS, whence } from "../words/buying";
import { LIKELY } from "../words/likely";
import { TICKS } from "../words/ticks";
import { BuyPanel, RequestPanel, holdSays, requestOf, verifySays } from "./BuyPanel";
import { LikelyView } from "./LikelyView";
import { SupplierPanel } from "./SupplierPanel";

const DO = Object.keys(ACTIONS) as Action[];
/** In the address. */
const LIKELY_VIEW = "likely";
type By = (typeof VIEWS)[number]["id"];
/** Its panel holds the request for all that is to be bought. Any other key is the one of a supplier, or `code|unit`. */
const ALL_TO_BUY = "unassigned";
/** What a filter of this page is called in the address. */
const FILTERS = ["q", "action", "origin", "country", "supplier", "material"] as const;
const NONE = Object.fromEntries(FILTERS.map((f) => [f, null]));

/** The tabs of the page. “Likely late” is a list of its own, so it is another page behind the same tabs, which keep the focus of the one that was pressed. */
export function BuyingView(props: PageProps) {
  const view = useView();
  const box = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);
  const ahead = isOn("likely") && view.get("view") === LIKELY_VIEW;
  useEffect(() => {
    if (pressed.current) box.current?.querySelector<HTMLElement>("[role=tab][aria-selected=true]")?.focus();
    pressed.current = false;
  }, [ahead]);
  const views = (
    <Views
      ref={box}
      label="Procurement: its views"
      value={ahead ? LIKELY_VIEW : (VIEWS.find((v) => v.id === view.get("view")) ?? VIEWS[0]).id}
      onChange={(v) => {
        pressed.current = true;
        view.set({ view: v === "supplier" ? null : v, open: null, part: null });
      }}
      tabs={[...VIEWS.map((v) => ({ value: v.id as string, label: v.label as string })), ...(isOn("likely") ? [{ value: LIKELY_VIEW, label: LIKELY.tab }] : [])]}
    />
  );
  return ahead ? <LikelyView {...props} views={views} /> : <ActionsView {...props} views={views} />;
}

function ActionsView({ plan, active, user, onStop, views }: PageProps & { views: ReactNode }) {
  const { format } = useHadi();
  const toast = useToast();
  const excel = useExcel(onStop);
  const small = useMedia("(max-width: 900px)");
  const view = useView();
  const tab = VIEWS.find((v) => v.id === view.get("view")) ?? VIEWS[0];
  const months = monthsIn(view.get, plan.defaultMonths);
  const text = view.get("q");
  const action = DO.find((a) => a === view.get("action"));
  const origin = known(view.get("origin"), ORIGIN);
  const [country, who, material] = [view.get("country"), view.get("supplier"), view.get("material")];
  const list = useList("procurement", plan.revision, [tab.id, months, action, origin, country, who, material].join(" "));
  // Asked for again when the day changes: a day to ask for that was still to come yesterday may have passed.
  const answer = useAnswer(`${plan.revision} ${months} ${plan.today}`, () => buying(plan.revision, months), onStop);
  const { data } = answer;

  /** All that the filters leave but the one by action, so that each action says how many rows it would show. */
  const fits = useMemo(() => {
    const says = saysOf(text);
    const [from, land, by, of] = [among(origin), among(joined(partsOf(country).map(fold))), among(who), among(material)];
    return (data?.actions ?? []).filter(
      (r) =>
        from(r.origin ?? "") && land(fold(r.country ?? "")) && by(r.supplierKey ?? "") && of(keyOf(r)) &&
        says(r),
    );
  }, [data, text, origin, country, who, material]);
  const rows = useMemo(() => (action ? fits.filter((r) => r.action === action) : fits), [fits, action]);
  const groups = useMemo(() => (data ? groupsOf(tab.id, rows, data.calls, data.materials) : []), [data, tab, rows]);
  // A key names a row of the file, so in another plan it is another delivery: ticks hold inside one revision only.
  const [ticked, setTicked] = useState({ revision: plan.revision, keys: NO_TICKS });
  const ticks = ticked.revision === plan.revision ? ticked.keys : NO_TICKS;
  const onTick = useCallback((keys: string[], on: boolean) => setTicked((was) => {
    const next = new Set(was.revision === plan.revision ? was.keys : NO_TICKS);
    for (const k of keys) if (on) next.add(k); else next.delete(k);
    return { revision: plan.revision, keys: next };
  }), [plan.revision]);
  /** Those the task was given for, as long as the plan is the same: what a filter hides was not in it and stays ticked. */
  const untick = (given: ActionRow[]) => setTicked((was) => {
    if (was.revision !== plan.revision) return was;
    const gone = new Set(given.map((r) => r.key));
    return { ...was, keys: new Set([...was.keys].filter((k) => !gone.has(k))) };
  });
  /** The ticked ones that are in sight, in the order of the list. None while other rows are read. */
  const picked = useMemo(() => (ticks.size && !answer.old ? groups.flatMap((g) => g.rows.filter((r) => ticks.has(r.key))) : []), [groups, ticks, answer.old]);
  const onGive = useOneTask(ACTION_ROWS);
  const count = (a?: Action) => (a ? fits.filter((r) => r.action === a) : fits).length;

  const press = (key: string, part?: string) => {
    if (key !== ALL_TO_BUY || part !== "copy") return view.show(key, part);
    const toBuy = rows.filter((r) => r.action === "purchase");
    void copy(requestOf(toBuy)).then((done) => {
      toast(done ? `The request is copied: ${format.count(toBuy.length, MATERIALS)}.` : COPY.refused);
      if (!done) view.show(ALL_TO_BUY);
    });
  };

  // Thousands of names in their order, worked out anew only for another plan or another choice, not for every letter.
  const inSuppliers = useMemo(() => withChosen(who, (data?.calls ?? []).map((c) => ({ value: c.key, label: nameOf(c) }))), [data, who]);
  const inCountries = useMemo(() => withChosen(country, countriesOf(data?.calls ?? [], country)), [data, country]);
  const allMaterials = useMemo(() => materialsOf(data?.materials ?? []), [data]);
  const inMaterials = useMemo(() => withChosen(material, allMaterials), [material, allMaterials]);
  const more = [
    <Field key="supplier" label="Supplier">
      <Chooser label="Supplier" several="suppliers" all="All suppliers" value={who} onChange={(v) => view.set({ supplier: v })} options={inSuppliers} />
    </Field>,
    <Field key="origin" label="Purchase type">
      <Chooser label="Purchase type" several="types" all="All types" value={origin} onChange={(v) => view.set({ origin: v })} options={(Object.keys(ORIGIN) as Origin[]).map((value) => ({ value, label: ORIGIN[value].label }))} />
    </Field>,
    <Field key="country" label="Country">
      <Chooser label="Country" several="countries" all="All countries" value={country} onChange={(v) => view.set({ country: v })} options={inCountries} />
    </Field>,
    <Field key="material" label="Material">
      <Chooser label="Material" several="materials" all="All materials" value={material} onChange={(v) => view.set({ material: v })} options={inMaterials} />
    </Field>,
  ];
  const chosen = [who, origin, country, material].filter(Boolean).length;
  const clear = { on: chosen + (action ? 1 : 0) + (text ? 1 : 0), onClear: () => view.set(NONE) };
  const show = (m: string | null) => view.set(inAddress(m));
  useOffer("months", { at: months, show });
  const filters = (
    <>
      <SearchInput label="Search the actions" placeholder="Supplier, PO, material" value={view.typed} onChange={view.type} />
      <Period months={months} plan={plan} onChange={show} />
      {small ? (
        more
      ) : (
        <Popover
          label="Filters"
          align="end"
          trigger={
            <Button icon={<SlidersHorizontal />} className={chosen ? "hd-btn-on" : undefined}>
              Filters{chosen > 0 && <span className="hd-pagebar-on" aria-label={`${chosen} on`}>{chosen}</span>}
            </Button>
          }
        >
          <div className="nx-choose">
            {more}
            {chosen > 0 && <Button onClick={() => view.set({ supplier: null, origin: null, country: null, material: null })}>{NO_FILTERS}</Button>}
          </div>
        </Popover>
      )}
    </>
  );
  const choose = (a: string) => view.set({ action: a === "all" ? null : a });
  const actions = small ? (
    <Chooser label="Action" value={action ?? "all"} onChange={choose} options={[undefined, ...DO].map((a) => ({ value: a ?? "all", label: a ? ACTIONS[a].label : "All", tone: a && ACTIONS[a].tone, count: data ? count(a) : undefined }))} />
  ) : (
    // The number stands after the words, and the words are the darker of the two.
    <Segmented label="Action" value={action ?? "all"} onChange={choose} options={[undefined, ...DO].map((a) => ({ value: a ?? "all", icon: <span>{a ? ACTIONS[a].label : "All"} </span>, label: data ? format.number(count(a)) : "…" }))} />
  );

  const suppliers = partsOf(who).map((key) => { const c = data?.calls.find((x) => x.key === key); return c ? nameOf(c) : labelOf(key); });
  const shows = [tab.label, action && ACTIONS[action].label, either(suppliers), either(partsOf(origin).map((o) => ORIGIN[o as Origin].label)), either(partsOf(country)), either(partsOf(material).map(labelOf)), text.trim() && `“${text.trim()}”`].filter(Boolean).join(", ");
  const write = () => {
    const now = answer.old ? [] : groups.flatMap((g) => g.rows.map((r) => r.key));
    excel.write(now.length, ACTION_ROWS, () => buyingExcel(plan.revision, months, tab.id, now, shows));
  };

  const absent = !data || answer.old ? [] : [
    ...partsOf(who).map((key) => !data.calls.some((c) => c.key === key) && `the supplier “${labelOf(key)}”`),
    ...partsOf(country).map((land) => !data.calls.some((c) => fold(c.country) === fold(land)) && `the country “${land}”`),
    ...partsOf(material).map((key) => !data.materials.some((m) => keyOf(m) === key) && `the material “${labelOf(key)}”`),
  ];
  // On a phone each row is a card, and a card has every figure.
  const phone = useMedia("(max-width: 640px)");
  const kept = useKept({ page: "procurement", view: keptIn(view, plan.defaultMonths), table: list, columns: phone ? null : HEADS, absent, first: active.cutoff, onStop });

  const { open } = view;
  const call = open ? data?.calls.find((c) => c.key === open) : undefined;
  const about = open ? data?.materials.find((m) => keyOf(m) === open) : undefined;
  const panel = { plan, months, onStop, onClose: view.close, onFollow: view.follow };
  return (
    <DataPage
      title="Procurement"
      strip={
        <Top
          title="Procurement"
          views={views}
          filters={filters}
          shows={shows}
          months={months}
          on={chosen + (text ? 1 : 0) + (months === plan.defaultMonths ? 0 : 1)}
          clear={clear}
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
          fault={excel.fault}
          notice={kept.notice}
        />
      }
      table={
        <Grouped
          shows={`${tab.id} ${action} ${months}`}
          excel={isOn("excel") ? { onWrite: write, busy: excel.busy } : undefined}
          list={list}
          answer={answer}
          instead={outside(months, plan, active, answer, view.set)}
          mayPublish={user.mayPublish}
          by={tab.id}
          groups={groups}
          open={open}
          onOpen={press}
          ticks={phone ? null : ticks}
          onTick={onTick}
          chosen={phone ? 0 : picked.length}
          onClear={() => setTicked({ revision: plan.revision, keys: NO_TICKS })}
          bulk={
            <Ticks
              adds={COLUMNS.qty.label}
              sums={sumsOf(picked)}
              onExcel={() => excel.write(picked.length, ACTION_ROWS, () => buyingExcel(plan.revision, months, tab.id, picked.map((r) => r.key), TICKS.only(format.count(picked.length, ACTION_ROWS), "Procurement")))}
              busy={excel.busy}
              onTask={picked[0] && onGive && (() => onGive(picked[0]!.code, picked.map((r) => [ACTIONS[r.action].label, `${r.code} ${r.name}`, r.qty !== null && `${COLUMNS.qty.label.toLowerCase()} ${quantity(r.qty)} ${r.uom}`, r.open !== null && `open ${quantity(r.open)} ${r.uom}`, r.supplierKey && r.supplier, r.po, r.first && `needed ${format.date(r.first)}`].filter(Boolean).join(", ")), () => untick(picked)))}
            />
          }
          toolbar={<>{actions}<Bar clear={clear}>{filters}</Bar>{kept.button}</>}
          empty={
            data?.actions.length ? (
              <Empty title="No action fits" action={<Button onClick={() => view.set(NONE)}>{NO_FILTERS}</Button>} />
            ) : (
              <Empty title={NO_ACTION} />
            )
          }
        />
      }
      panel={withSteps(
        !open || !data || answer.waits || answer.error ? null : open === ALL_TO_BUY ? (
          <RequestPanel rows={rows.filter((r) => r.action === "purchase")} onClose={view.close} />
        ) : call ? (
          <SupplierPanel key={call.key} {...panel} call={call} mayMark={may(user, "reasons")} mayRead={may(user, "assistant") && isOn("assistant")} onCopied={answer.again} />
        ) : about ? (
          <BuyPanel key={open} {...panel} material={about} rows={data.actions.filter((r) => keyOf(r) === open)} part={view.part} />
        ) : (
          <SidePanel title={open.replace(/^(supplier|po|transfer):|\|.*$/g, "")} onClose={view.close} panelKey={open}>
            <p data-gone>There is nothing to buy, to expedite or to ask about it in these months.</p>
          </SidePanel>
        ),
        open,
        () => besides(groups, tab.id, open),
        (key) => view.show(key),
      )}
    />
  );
}

const saysOf = rowsBy((r: ActionRow) => [r.supplier ?? NO_SUPPLIER.label, r.country ?? "", r.po ?? "", r.transfer ?? "", r.code, r.name].join(" "));
const NO_TICKS: ReadonlySet<string> = new Set();
/** What is to be done is counted each by itself: what is to be bought and what is late are two different quantities. */
const sumsOf = (rows: ActionRow[]): Sum[] => FIRST.flatMap((a) => { const parts = rows.filter((r) => r.action === a); return a !== "data" && parts.length ? [{ ...ACTIONS[a], parts }] : []; });

// ------------------------------------------------------------------ what can be chosen

type Choice = { value: string; label: string };
/** A key of a supplier or of a material that this plan does not have. */
const labelOf = (key: string) => key.replace(/^(supplier|po|transfer):/, "").replace("|", ", ");
/** What the address asks for stands in the list also when this plan does not have it: a filter that is on is seen. */
const withChosen = (chosen: string, all: Choice[]): Choice[] => [...partsOf(chosen).filter((v) => !all.some((o) => o.value === v)).map((value) => ({ value, label: labelOf(value) })), ...all];
/** Each country once, however it is written. `now`: those that are chosen keep their writing. */
const countriesOf = (calls: Call[], now: string): Choice[] =>
  [...new Map([...calls.map((c) => c.country), ...partsOf(now)].filter(Boolean).map((c) => [fold(c), c])).values()].sort((a, b) => a.localeCompare(b)).map((c) => ({ value: c, label: c }));
const materialsOf = (all: Affecting[]): Choice[] => all.map((m) => ({ value: keyOf(m), label: `${m.code}, ${m.name}, ${m.uom}` })).sort((a, b) => a.label.localeCompare(b.label));

// ------------------------------------------------------------------ the rows under their headings

interface Group {
  key: string;
  rows: ActionRow[];
  /** How many rows it has in all, also while only its first ones are drawn. */
  size: number;
  call?: Call;
  material?: Affecting;
}
/** Both views hold the same rows. The order of the headings is the one of the server (R035, R036). */
function groupsOf(by: By, rows: ActionRow[], calls: Call[], materials: Affecting[]): Group[] {
  const under = new Map<string, ActionRow[]>();
  for (const r of rows) {
    const key = by === "material" ? keyOf(r) : (r.supplierKey ?? (r.action === "purchase" ? ALL_TO_BUY : ""));
    const there = under.get(key);
    if (there) there.push(r); else under.set(key, [r]);
  }
  const group = (key: string, more: Partial<Group> = {}): Group[] => (under.has(key) ? [{ key, rows: under.get(key)!, size: under.get(key)!.length, ...more }] : []);
  if (by === "supplier") return [...calls.flatMap((call) => group(call.key, { call })), ...group(ALL_TO_BUY), ...group("")];
  return materials.flatMap((material) => group(keyOf(material), { material })).map((g) => ({ ...g, rows: g.rows.toSorted((a, b) => FIRST.indexOf(a.action) - FIRST.indexOf(b.action)) }));
}

/** What the panel goes on to: from a heading to the next one, and from what a row opens to that of the next row, each once. */
function besides(groups: Group[], by: By, open: string | null): string[] {
  const heads = groups.map((g) => g.key).filter(Boolean);
  if (open && heads.includes(open)) return heads;
  return [...new Set(groups.flatMap((g) => g.rows.map((r) => opensOf(r, by))).filter((key) => !!key))] as string[];
}

interface GroupedProps {
  /** Which list it is. Another one is drawn anew from its top, and what was pressed to get it keeps the focus. */
  shows: string;
  list: ListState;
  answer: Answered<unknown>;
  /** From `outside`: it stands in place of the rows. */
  instead: ReactNode;
  mayPublish: boolean;
  by: By;
  groups: Group[];
  open: string | null;
  onOpen: (key: string, part?: string) => void;
  /** The keys of the ticked rows. Null: on a phone nothing is ticked. */
  ticks: ReadonlySet<string> | null;
  onTick: (keys: string[], on: boolean) => void;
  /** How many are ticked and in sight, and what stands over the rows for them. */
  chosen: number;
  bulk: ReactNode;
  onClear: () => void;
  toolbar: ReactNode;
  excel?: ExcelProps;
  empty: ReactNode;
}
/** The table of both views. `DataTable` has no headings between its rows, so this one is drawn here, in its look and with its states. On a phone each row is a card. */
function Grouped({ shows, list, answer, instead, mayPublish, by, groups, open, onOpen, ticks, onTick, chosen, bulk, onClear, toolbar, excel, empty }: GroupedProps) {
  const { format } = useHadi();
  const phone = useMedia("(max-width: 640px)");
  const zoom = useZoom({ name: "procurement", on: !phone });
  const box = useRef<HTMLDivElement>(null);
  const { error, again, waits } = answer;
  const full = useFullList(!waits);
  useTells(box, (key, column) => byRow(groups.flatMap((g) => g.rows), (r) => r.key, (r) => ofAction(r, column, format))(key, column));
  const tab = VIEWS.find((v) => v.id === by)!;
  const label = `Procurement: ${tab.label}`;
  const rows = groups.reduce((n, g) => n + g.rows.length, 0);
  const { reading, first } = useListOffer(answer, instead, { count: () => rows, says: () => format.count(rows, ACTION_ROWS) }); // its order is that of the server
  if (waits) return <Waits of={waits} mayPublish={mayPublish} />;
  const late = groups.flatMap((g) => g.rows).filter((r) => r.action === "late");
  const pairs = new Set(groups.flatMap((g) => g.rows.map(keyOf))).size;
  const ofLate = (some: ActionRow[]) => [format.count(some.length, LATE_LINES), format.count(new Set(some.map(keyOf)).size, MATERIALS)] as const;
  const unsure = late.filter((r) => r.qty === null);
  const body = () => {
    if (instead) return instead;
    if (error && !reading) return <Failed title="The actions could not be read" onRetry={again}>{error.message}</Failed>;
    if (first) return <Loading rows={8} label={`Loading: ${label}`} />;
    return (
      <>
        {!rows ? empty : <Table key={shows} label={label} box={box} list={list} size={zoom.zoom} into={zoom.box} busy={reading} by={by} groups={groups} open={open} onOpen={onOpen} ticks={ticks} onTick={onTick} phone={phone} />}
        <div className="hd-table-foot">
          <span>{tab.means}{late.length > 0 && ` ${LATE_NEEDED(ofLate(late), ofLate(late.filter((r) => r.qty)), unsure.length ? ofLate(unsure) : null)}`}</span>
          <span className="hd-end">{[by === "supplier" && groups.some((g) => g.call) && format.count(groups.filter((g) => g.call).length, SUPPLIERS), format.count(pairs, MATERIALS), format.count(rows, ACTION_ROWS)].filter(Boolean).join(", ")}</span>
          {excel && <Excel {...excel} />}
          {!phone && rows > 0 && <ZoomControl zoom={zoom} label={label} fit={false} />}
        </div>
      </>
    );
  };
  return (
    <div ref={box} className="nx-list">
      <div className="hd-table-wrap" data-fill>
        <div className="hd-toolbar nx-actions-bar">{toolbar}{full}{!phone && <div className="hd-end hd-row"><ColumnsButton state={list.state} onState={list.onState} heads={CELLS} stays={`${COLUMNS.action}, ${by === "supplier" ? COLUMNS.material : COLUMNS.supplier}`} /></div>}</div>
        {/* A row that a filter hides stays ticked (newest.ts). */}
        <i hidden data-unsaved={!!ticks?.size || undefined} />
        <span className="hd-sr" aria-live="polite">{chosen > 0 && TICKS.chosen(format.number(chosen))}</span>
        {chosen > 0 && (
          <div className="hd-bulk" role="region" aria-label={TICKS.chosen(format.number(chosen))}>
            <strong>{TICKS.chosen(format.number(chosen))}</strong>
            {bulk}
            {/* The bar goes away with its button, so the focus goes back to the list. */}
            <Button variant="quiet" onClick={() => { onClear(); box.current?.querySelector<HTMLElement>("thead .hd-box")?.focus({ preventScroll: true }); }}>{TICKS.clear}</Button>
          </div>
        )}
        {body()}
      </div>
    </div>
  );
}

interface TableProps extends Pick<GroupedProps, "list" | "by" | "groups" | "open" | "onOpen" | "ticks" | "onTick"> {
  label: string;
  box: RefObject<HTMLDivElement | null>;
  /** From `useZoom`. */
  size: number;
  into: (of: HTMLElement | null) => void;
  busy: boolean;
  phone: boolean;
}
function Table({ label, box, list, size, into, busy, by, groups, open, onOpen, ticks, onTick, phone }: TableProps) {
  useEdge(box);
  useSpot(box, list.spot);
  useFollow(box, open);
  const { state, onState } = list;
  const cells = useMemo(() => (phone ? CELLS : seen({ state, heads: CELLS })), [phone, state]);
  const first = phone ? 0 : (state.widths[NAME.id] ?? 0);
  const px = (width: number) => `calc(${width}px * var(--nx-wider, 1))`;
  const across = {
    zoom: size === 1 ? undefined : size,
    "--first": first ? px(first) : undefined,
    // The right edge stands still: what a first column of its own width leaves is the last one's.
    "--cells": cells.map((c, i) => (first && i === cells.length - 1 ? `minmax(${px(c.width)}, 1fr)` : px(c.width))).join(" "),
    "--least": px((first || FIRST_LEAST) + cells.reduce((sum, c) => sum + c.width, 0)),
  } as CSSProperties;
  // One ear for all the buttons, so that opening a panel draws only the rows whose mark changes.
  const press = (e: MouseEvent<HTMLElement>) => {
    const { opens, part } = (e.target as HTMLElement).closest<HTMLElement>("[data-opens]")?.dataset ?? {};
    if (opens) onOpen(opens, part);
  };
  // What is in sight is drawn first, the rest right after it: a year of a large plant has thousands of rows.
  const some = useMemo(() => (list.spot.get().top ? groups : head(groups)), [groups, list.spot]);
  const drawn = useDeferredValue(groups, some);
  return (
    <div className="hd-scroll nx-room" ref={into} tabIndex={0} role="region" aria-label={label} aria-busy={busy || undefined}>
      {/* The roles are said, since the parts of this table are drawn as blocks and a browser would forget them. */}
      <table role="table" className="hd-table nx-groups" style={across} onClick={press}>
        <caption className="hd-sr">{label}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader" data-pin>
              <span className="nx-pair">{ticks && <Box label={TICKS.all} keys={() => groups.flatMap(keysOf)} on={groups.reduce((n, g) => n + onIn(g, ticks), 0)} of={groups.reduce((n, g) => n + g.rows.length, 0)} onTick={onTick} />}<span>{COLUMNS.action}</span><span>{by === "supplier" ? COLUMNS.material : COLUMNS.supplier}</span></span>
              <Pull state={state} onState={onState} head={{ ...NAME, header: by === "supplier" ? COLUMNS.material : COLUMNS.supplier, width: first }} size={size} least={240} />
            </th>
            {cells.map((c) => <th key={c.id} scope="col" role="columnheader" data-kind={c.kind} title={c.means}>{c.header}<Pull state={state} onState={onState} head={c} size={size} /></th>)}
          </tr>
        </thead>
        {/* Another number of rows is another element: a browser remembers how high one was that is out of sight now. */}
        {drawn.map((g) => <Rows key={`${g.key} ${g.size}`} group={g} cells={cells} by={by} opened={g.key === open} open={open && g.rows.some((r) => opensOf(r, by) === open) ? open : null} ticks={ticks && (onIn(g, ticks) ? ticks : NO_TICKS)} onTick={onTick} />)}
      </table>
    </div>
  );
}
/** The first groups, a screen of rows or a little more. */
function head(groups: Group[]): Group[] {
  let rows = 0;
  return groups.filter((g) => rows < 40 && (rows += g.rows.length + 1)).map((g) => (g.rows.length > 60 ? { ...g, rows: g.rows.slice(0, 60) } : g));
}

/** What the name in a row opens: the material, or in By Material the supplier. */
const opensOf = (r: ActionRow, by: By) => (by === "supplier" ? keyOf(r) : r.supplierKey);

const keysOf = (g: Group) => g.rows.map((r) => r.key);
const onIn = (g: Group, ticks: ReadonlySet<string>) => (ticks.size ? g.rows.filter((r) => ticks.has(r.key)).length : 0);
/** One tick for one row or for several: on, off, or in between, as in `DataTable`. */
const Box = ({ label, keys, on, of, onTick }: { label: string; keys: () => string[]; on: number; of: number; onTick: GroupedProps["onTick"] }) => (
  <input type="checkbox" className="hd-box" aria-label={label} checked={on === of} ref={(el) => { if (el) el.indeterminate = on > 0 && on < of; }} onChange={() => onTick(keys(), on < of)} />
);

/** A letter in the search makes every group anew, and most of them hold what they held: those are not drawn again. Its heading comes with the same answer as its rows. */
const sameRows = (a: ActionRow[], b: ActionRow[]) => a === b || (a.length === b.length && a.every((r, i) => r === b[i]));
const Rows = memo(function Rows({ group, cells, by, opened, open, ticks, onTick }: { ticks: GroupedProps["ticks"]; onTick: GroupedProps["onTick"]; group: Group; cells: Cell[]; by: By; /** Its own panel is open. */ opened: boolean; /** The panel of one of its rows is. */ open: string | null }) {
  const { format } = useHadi();
  const id = `g-${group.key || "none"}`;
  const from = cells.findIndex((c) => c.id in DAYS_OF);
  const after = cells.findIndex((c, i) => i > from && !(c.id in DAYS_OF));
  const span = { from, of: (after < 0 ? cells.length : after) - from };
  return (
    <tbody role="rowgroup" aria-labelledby={id} style={{ "--rows": group.rows.length } as CSSProperties}>
      <tr role="row" className="nx-group" data-open={opened || undefined}>
        <td role="cell" colSpan={cells.length + 1}>
          <div className="nx-head">
            {ticks && <Box label={TICKS.tick(headOf(group))} keys={() => keysOf(group)} on={onIn(group, ticks)} of={group.rows.length} onTick={onTick} />}
            {group.material ? <MaterialHead id={id} m={group.material} rows={group.rows} /> : <SupplierHead id={id} group={group} />}
          </div>
        </td>
      </tr>
      {group.rows.map((r) => {
        const own = by === "supplier" && (r.hold ? holdSays(format, r.hold) : r.check && verifySays(r.check));
        return (
          <tr role="row" key={r.key} data-open={(open && opensOf(r, by) === open) || undefined} data-ticked={ticks?.has(r.key) || undefined}>
            <th scope="row" role="rowheader" data-pin data-row={r.key}>
              <span className="nx-pair">
                {ticks && <Box label={TICKS.tick(nameOfRow(r, by, format))} keys={() => [r.key]} on={ticks.has(r.key) ? 1 : 0} of={1} onTick={onTick} />}
                <span><Badge tone={ACTIONS[r.action].tone}>{ACTIONS[r.action].label}</Badge></span>
                {by === "supplier" ? <MaterialOf r={r} says={span.from < 0 && own} /> : <SupplierOf r={r} />}
              </span>
            </th>
            {cells.map((c, i) => {
              // What a hold would cover, or which totals differ, stands where a delivery has its days: over those that stand together.
              if (own && c.id in DAYS_OF) {
                if (i > span.from && i < span.from + span.of) return null;
                if (i === span.from) return <td key={c.id} role="cell" colSpan={span.of} style={{ "--span": span.of } as CSSProperties} className="nx-says">{own}</td>;
              }
              const shown = c.cell(r, format);
              return (
                <td key={c.id} role="cell" data-kind={c.kind} data-id={c.id} data-none={shown === null || undefined}>
                  <span className="nx-of">{c.header} </span>{shown ?? "—"}
                </td>
              );
            })}
          </tr>
        );
      })}
    </tbody>
  );
}, ({ group: was, ...before }, { group, ...now }) => sameRows(was.rows, group.rows) && (Object.keys(now) as (keyof typeof now)[]).every((k) => Object.is(before[k], now[k])));
/** One material can be late twice, also in one PO: the day tells them apart. */
const nameOfRow = (r: ActionRow, by: By, format: Format) => [ACTIONS[r.action].label, r.code, by === "material" && r.supplierKey && r.supplier, r.po || r.transfer || r.uom, r.due && format.date(r.due)].filter(Boolean).join(", ");
/** What a heading says, in words. */
const headOf = (g: Group) => g.call ? nameOf(g.call) : (g.material && `${g.material.code}, ${g.material.uom}`) ?? (g.key === ALL_TO_BUY ? UNASSIGNED : NO_SUPPLIER).label;
const DAYS_OF = { due: 1, usable: 1, target: 1, days: 1 };

function SupplierHead({ id, group }: { id: string; group: Group }) {
  const { format } = useHadi();
  const c = group.call;
  if (!c) {
    const buy = group.key === ALL_TO_BUY;
    const said = buy ? UNASSIGNED : NO_SUPPLIER;
    return (
      <>
        {buy ? <button type="button" id={id} className="hd-link" data-opens={ALL_TO_BUY}>{said.label}</button> : <b id={id}>{said.label}</b>}
        <span className="hd-muted">{said.means}</span>
        <span>{format.count(new Set(group.rows.map(keyOf)).size, MATERIALS)}</span>
        {buy && <Button data-opens={ALL_TO_BUY} data-part="copy">{COPY.request}</Button>}
      </>
    );
  }
  return (
    <>
      <button type="button" id={id} className="hd-link" data-opens={c.key}>{nameOf(c)}</button>
      <span>{whence(c.origin, c.country)}</span>
      {c.dates > 0 && <b data-tone="warning">{format.count(c.dates, LATE_LINES)}, oldest {c.oldest} {c.oldest === 1 ? "day" : "days"}</b>}
      <span title={COUNTS.wait}>{WAITS(c.orders, c.ordersForLate, format.count(c.orders, ORDERS))}</span>
      {c.frees > 0 && <span className="hd-muted" title={COUNTS.frees}>{c.frees} can start after its answer</span>}
      <Button data-opens={c.key} aria-label={`Message to ${nameOf(c)}`}>{COPY.open}</Button>
      {c.copied && <span className="hd-note" title={`By ${c.copied.by}`}>{COPY.done(format.dateShort(c.copied.at))}</span>}
    </>
  );
}

function MaterialHead({ id, m, rows }: { id: string; m: Affecting; rows: ActionRow[] }) {
  const { format } = useHadi();
  const hold = rows.find((r) => r.hold)?.hold;
  const check = rows.find((r) => r.check)?.check;
  const off = rows.find((r) => r.off)?.off;
  return (
    <>
      <span className="nx-head-code"><button type="button" id={id} className="hd-link" data-opens={keyOf(m)}>{m.code}</button><Code>{m.code}</Code></span>
      <span className="nx-wraps">{m.name}</span>
      <span className="hd-muted">{m.uom}</span>
      <span>{affects(format, m)}</span>
      {hold && <span className="hd-note">{holdSays(format, hold)}</span>}
      {check && <span className="hd-note">{verifySays(check)}</span>}
      {!!off && <span className="hd-note"><Taken off={off} /></span>}
    </>
  );
}
const affects = (format: Format, m: Affecting) => (m.orders === null ? "Whom it affects is not known" : m.orders ? `${format.count(m.orders, ORDERS)} affected` : "No order needs it now");

/** `says`: what stands over the days, where the person has hidden all of them. */
const MaterialOf = ({ r, says }: { r: ActionRow; says: string | null | false }) => (
  <span className="nx-two">
    <button type="button" className="hd-link nx-wraps" title={r.code} data-opens={keyOf(r)} data-part={r.action}>{r.code}</button>
    <span className="hd-note nx-wraps" title={r.name}>{r.name}</span>
    {!!r.off && <span className="hd-note"><Taken off={r.off} /></span>}
    {says && <span className="hd-note">{says}</span>}
  </span>
);
const SupplierOf = ({ r }: { r: ActionRow }) =>
  r.supplierKey ? (
    <span className="nx-two">
      <button type="button" className="hd-link nx-wraps" title={r.supplier!} data-opens={r.supplierKey}>{r.supplier}</button>
      <span className="hd-note nx-wraps">{whence(r.origin!, r.country!)}</span>
    </span>
  ) : (
    <span className="hd-muted">{r.action === "purchase" ? UNASSIGNED.label : NO_SUPPLIER.label}</span>
  );

interface Cell {
  id: string;
  header: string;
  means?: string;
  kind?: "number" | "date";
  width: number;
  /** `null`: this action does not have it. */
  cell: (r: ActionRow, format: Format) => ReactNode;
}
const Much = ({ q, uom, strong }: { q: number; uom: string; strong?: boolean }) => (
  <span className="nx-two" title={`${quantity(q)} ${uom}`}>{strong ? <b>{inList(q)}</b> : <span>{inList(q)}</span>}<span className="hd-note nx-one">{uom}</span></span>
);
/** What stands after the action and its material, each day on one line. Together with those they fit beside the menu on a screen of 1280. */
const CELLS: Cell[] = [
  { id: "po", header: COLUMNS.po, width: 106, cell: (r) => (r.po ? <Code>{r.po}</Code> : r.transfer ? <span className="nx-two"><span>No PO</span><span className="hd-note">{r.transfer}</span></span> : null) },
  { id: "open", header: COLUMNS.open.label, means: COLUMNS.open.means, kind: "number", width: 78, cell: (r) => (r.open === null ? null : <Much q={r.open} uom={r.uom} />) },
  { id: "qty", header: COLUMNS.qty.label, means: COLUMNS.qty.means, kind: "number", width: 80, cell: (r) => (r.qty === null ? null : <Much q={r.qty} uom={r.uom} strong />) },
  { id: "first", header: COLUMNS.first.label, means: COLUMNS.first.means, kind: "date", width: 100, cell: (r, f) => (r.first ? f.date(r.first) : null) },
  { id: "due", header: COLUMNS.due, kind: "date", width: 100, cell: (r, f) => (r.due ? f.date(r.due) : null) },
  { id: "usable", header: COLUMNS.usable, kind: "date", width: 100, cell: (r, f) => (r.usable ? f.date(r.usable) : r.action === "late" ? <span className="hd-muted">Not known</span> : null) },
  { id: "target", header: COLUMNS.target.label, means: COLUMNS.target.means, kind: "date", width: 100, cell: (r, f) => (r.target && !r.passed ? f.date(r.target) : r.action === "purchase" || r.action === "expedite" ? <span className="nx-soon">{r.passed ? COME : SOON_AS_POSSIBLE}</span> : null) },
  {
    id: "days", header: COLUMNS.days.label, means: COLUMNS.days.means, kind: "number", width: 92,
    cell: (r) => (r.days !== null ? <span className="nx-two"><b data-tone="warning">{r.days} overdue</b>{r.still && <span className="hd-note" title={STILL_MEANS}>{STILL}</span>}</span> : r.daysEarlier !== null ? `${r.daysEarlier} earlier` : null),
  },
  { id: "orders", header: COLUMNS.orders.label, means: COLUMNS.orders.means, kind: "number", width: 68, cell: (r) => r.orders },
];
/** The least that is left for the action and its material. */
const FIRST_LEAST = 300;
/** That column: it takes what the others leave until somebody pulls it. */
const NAME: Head = { id: "name", header: COLUMNS.material, width: 0 };
const HEADS: Head[] = [NAME, ...CELLS];
