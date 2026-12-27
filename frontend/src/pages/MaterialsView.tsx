import { Button, Empty, Facts, SearchInput, Status, useHadi, useMedia, type Column, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useMemo, type ReactNode } from "react";
import { AskedAbout } from "../AskedAbout";
import { to } from "../addresses";
import { idleMaterials, keyOf, materialPeriods, materials, materialsExcel, type ActionKind, type By, type Condition, type Figures, type IdleMaterial, type PeriodRow, type Span } from "../api/materials";
import { may } from "../api/session";
import { Chooser } from "../Chooser";
import { DateFrame, Shapes } from "../DateRows";
import { useAnswer, useList, useTable, useView } from "../hooks";
import { SidePanel, withSteps } from "../Panel";
import { useKept } from "../KeptViews";
import { Elsewhere, Changed, Follow, FollowThese, MarkFilter, MarksFoot, MarksSmall, Remarks, awaiting, markIn, markSaid, marksColumn, useMarked, useMarks, type Marks } from "../Marks";
import { Bar, Code, CopyButton, List, Taken, To, Top, Views, useExcel, type PageProps } from "../parts";
import { inAddress } from "../range";
import { useOffer } from "../ring/offers";
import { inList, quantity } from "../quantity";
import { finder } from "../search";
import { among, either, partsOf } from "../several";
import { shown, ticked, ticksIn, unticked } from "../table";
import { Ticks, toBuy, useOneTask } from "../Ticks";
import { EXCLUDED, HANGS, MATERIALS, NO_FILTERS, TABS } from "../words";
import { DATA_ISSUE } from "../words/actions";
import { MAP, TICKED } from "../words/dates";
import { DO, IDLE, LATE, OLDER, PRESS } from "../words/materials";
import { CARRIED, CARRIED_MEANS, JUDGED, NO_DATE, NO_DATE_MEANS, REACHES } from "../words/periods";
import { headOf, ofColumn } from "../tells/figures";
import { MaterialPanel, partOf } from "./MaterialPanel";
import { TICKS } from "../words/ticks";
import { MapLegend, MaterialsMap } from "./MaterialsMap";
import { TasksAbout } from "./TasksAbout";
import { MissedOn, Periods, begins, keyIn, missedAt, viewOf } from "./periods";

/** A row, with what it says only by half month or week, or from a later month on. */
type Row = Figures & Partial<Pick<PeriodRow, "carried" | "missed">>;

export function MaterialsView({ plan, active, user, onStop }: PageProps) {
  const { format } = useHadi();
  const { get, set, typed, type, open, part, show, close } = useView();
  const excel = useExcel(onStop);
  const phone = useMedia("(max-width: 640px)");
  const small = useMedia("(max-width: 900px)");
  const narrow = useMedia("(max-width: 389px)");
  const wide = useMedia("(min-width: 1600px)");
  const idle = get("view") === "idle";
  const tab = TABS.find((t) => t.id === get("view")) ?? TABS[0]!;
  const view = idle ? "idle" : tab.id;
  const range = viewOf(get, plan, active);
  const { cut, count: months } = range;
  const text = get("q");
  const category = idle ? "" : get("category");
  const todo = idle ? "" : get("do");
  const marks = useMarks("material", cut ? 0 : months);
  const mark = idle ? "" : markIn(marks, get("mark"));
  const marked = useMarked(marks, mark);
  const list = useList("materials", plan.revision, view);
  const idleTable = useTable("idle", plan.revision);

  const answer = useAnswer(
    `${plan.revision} ${months} ${cut?.by} ${cut?.from}`,
    async (): Promise<Shown> => {
      if (cut) return materialPeriods(plan.revision, months, cut);
      const whole = await materials(plan.revision, months);
      return { ...whole, by: "month", periods: whole.months.map((first) => ({ first })) };
    },
    onStop,
  );
  const nobody = useAnswer(`${plan.revision} ${text}`, () => idleMaterials(text, plan.revision), onStop);
  const { data, error, busy } = answer;

  /** The rows of this view under another choice of one filter: what it would leave. */
  const leaves = useMemo(() => {
    const fits = finder(text);
    // “Verify Supply” is about two totals that differ. What cannot be read stands in its own view, To check.
    const asks = (r: Row, kinds: string[]) => r.actions.some((a) => kinds.includes(a.kind) && (a.kind !== "check" || r.disputed));
    const said = (data?.rows ?? []).filter(fits);
    return (now: Chosen) => {
      const [inCategory, kinds] = [among(now.category), partsOf(now.todo)];
      return said.filter((r) => inCategory(r.category) && (!kinds.length || asks(r, kinds)) && now.marked(keyOf(r)));
    };
  }, [data, text]);
  const found = useMemo(() => leaves({ category, todo, marked }), [leaves, category, todo, marked]);
  const has = (r: Row, of: Condition[]) => r.conditions.some((c) => of.includes(c));
  const rows = useMemo(() => found.filter((r) => has(r, tab.of)), [found, tab]);
  // Those of the address stand in the list also when this plan does not have them: a filter that is on is seen.
  const categories = useMemo(() => [...new Set([...(data?.rows.map((r) => r.category) ?? []), ...partsOf(category)])].sort(), [data, category]);
  const columns = useMemo(
    () => columnsOf({ by: data?.by ?? "month", periods: data?.periods ?? [], rows: data?.rows ?? [], since: range.every[0]!, later: !!data && data.months[0] !== range.every[0], format, phone, narrow, wide, marks, onOpen: (r, at) => show(keyOf(r), at) }),
    // `show` is another one each time and always does the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, range.every[0], format, phone, narrow, wide, marks],
  );

  const ofIdle = useMemo(
    () => idleColumns(phone, narrow, wide, marks, (r) => show(keyOf(r))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [phone, narrow, wide, marks],
  );

  const absent = data ? partsOf(category).filter((c) => !data.rows.some((r) => r.category === c)).map((c) => `the category “${c}”`) : [];
  const kept = useKept({
    page: "materials", view: { get, set }, columns, absent, first: active.cutoff, onStop,
    table: {
      ...(idle ? idleTable : list),
      onView: (next, at) => {
        const [one, other] = at?.view === "idle" ? [idleTable, list] : [list, idleTable];
        one.onView(next);
        other.onView(null);
      },
    },
  });

  const many = (now: Chosen) => leaves(now).filter((r) => has(r, tab.of)).length;
  const todos = Object.entries(DO).map(([value, a]) => ({ value, label: a.label, tone: a.tone, count: () => many({ category, todo: value, marked }) }));
  const words = [tab.label, either(partsOf(todo).flatMap((a) => DO[a as ActionKind]?.label ?? [])), category && `Category ${either(partsOf(category))}`, either(markSaid(mark)), text && `“${text}”`].filter(Boolean).join(", ");
  const opened = open && data?.rows.find((r) => keyOf(r) === open);
  const unasked = open && nobody.data?.rows.find((r) => keyOf(r) === open);
  const write = () => {
    // The rows of one plan have other numbers in the next one.
    const seen = answer.old ? [] : shown(rows, columns, list.state).rows;
    excel.write(seen.length, MATERIALS, () => materialsExcel(plan.revision, months, seen.map((r) => r.n), [words, ...ticked(columns, list.state, format.monthShort)].join(", "), cut ?? {}));
  };
  /** The ticked ones, in the order of the list. One that a filter in a head hides stays ticked: the bar counts it and says that it is not in sight. */
  const inOrder = (of: Row[]) => { const on = new Set(of); return shown(rows, columns, { ...list.state, filters: {} }).rows.filter((r) => on.has(r)); };
  const onGive = useOneTask(MATERIALS);
  const over = (of: Row[], clear: () => void) => {
    const these = inOrder(of);
    return (
      <Ticks
        sums={[
          { label: "On Hand", parts: these.map((r) => ({ qty: r.onHand, uom: r.uom })) },
          { ...DO.buy, parts: these.flatMap((r) => toBuy(r.uom, r.actions.find((a) => a.kind === "buy"), r.actions.some((a) => a.kind === "check"))) },
        ]}
        onExcel={() => excel.write(these.length, MATERIALS, () => materialsExcel(plan.revision, months, these.map((r) => r.n), TICKS.only(format.count(these.length, MATERIALS), "Material Explorer"), cut ?? {}))}
        busy={excel.busy}
        onTask={these[0] && onGive && (() => onGive(these[0]!.code, these.map((r) => [`${r.code} ${r.name}`, r.onHand !== null && `on hand ${quantity(r.onHand)} ${r.uom}`, ...r.actions.map((a) => (a.kind === "check" && !r.disputed ? DATA_ISSUE : DO[a.kind].label)), r.first && `needed ${format.date(r.first)}`].filter(Boolean).join(", ")), clear))}
      >
        <FollowThese marks={marks} keys={these.map(keyOf)} />
      </Ticks>
    );
  };

  useOffer("months", idle ? undefined : { at: range.reach, show: (m) => set(inAddress(m)) });
  const map = !idle && get("show") === "map";
  const drawn = useMemo(() => (map ? shown(rows, columns, list.state).rows : []), [map, rows, columns, list.state]);
  const shapes = !idle && <Shapes value={map ? "map" : "list"} other="map" onChange={(s) => set({ show: s === "map" ? s : null, near: null })} />;
  const filters = (
    <>
      <SearchInput label="Search the materials" placeholder="Code, name, category" value={typed} onChange={type} />
      {!idle && (
        <>
          <Chooser label="Action" several="actions" all="All actions" value={todo} onChange={(v) => set({ do: v })} options={todos} />
          <Chooser label="Category" several="categories" all="All categories" value={category} onChange={(v) => set({ category: v })} options={categories.map((c) => ({ value: c, label: c, count: () => many({ category: c, todo, marked }) }))} />
          <MarkFilter marks={marks} value={mark} onChange={(v) => set({ mark: v })} many={(by) => many({ category, todo, marked: by })} />
          <Periods of={range} plan={plan} format={format} set={set} />
        </>
      )}
    </>
  );
  const table = idle ? idleTable : list;
  const clear = { on: [text, category, todo, mark].filter(Boolean).length + ticksIn(table.state), onClear: () => { set({ q: null, category: null, do: null, mark: null }); table.onState(unticked(table.state)); } };
  const first = data?.months[0];
  const whole = data?.by === "month";
  const later = !!first && first !== range.every[0];
  const nothing = !text && !category && !todo && !mark ? (
    <Empty title={tab.none(months)}>{view === "short" && "See also what waits for a delivery."}</Empty>
  ) : (
    <Empty title="No material fits" action={<Button onClick={() => set({ q: null, category: null, do: null, mark: null, view: "all" })}>{NO_FILTERS}</Button>} />
  );
  // The map has no heads to take a tick off from.
  const byTicks = <Empty title="No material fits" action={<Button onClick={() => list.onState(unticked(list.state))}>{NO_FILTERS}</Button>}>{TICKED}</Empty>;
  const shared = { mayPublish: user.mayPublish, toolbar: <><Bar clear={clear}>{shapes}{filters}</Bar>{kept.button}</>, noun: MATERIALS, openKey: open };
  return (
    <DataPage
      title="Material Explorer"
      strip={
        <Top
          title="Material Explorer"
          views={<>
            <Views
              label="Materials by what they need"
              value={view}
              onChange={(v) => set({ view: v === "short" ? null : v, open: null, part: null })}
              tabs={[
                ...TABS.map((t) => ({ value: t.id, label: t.label, count: data ? found.filter((r) => has(r, t.of)).length : null })),
                { value: "idle", label: IDLE.label, count: nobody.data && !nobody.old ? nobody.data.total : nobody.busy ? null : undefined },
              ]}
            />
            {small && shapes}
          </>}
          shows={words}
          ticks={ticked(columns, list.state, format.monthShort)}
          months={idle ? undefined : months}
          on={(mark ? 1 : 0) + (category ? 1 : 0) + (todo ? 1 : 0) + (text ? 1 : 0) + (idle || !(range.skip || range.by !== range.usual || months !== plan.defaultMonths) ? 0 : 1)}
          clear={clear}
          filters={filters}
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
          fault={excel.fault}
          notice={kept.notice}
        />
      }
      table={
        <div className="nx-tight">
          {idle ? (
            <List
              key={view}
              {...shared}
              list={{ ...idleTable, name: "idle", spot: list.spot }}
              answer={nobody}
              failed="What is in stock could not be read"
              label={`Material Explorer: ${IDLE.label}`}
              columns={ofIdle}
              rows={nobody.data?.rows ?? []}
              total={nobody.data?.total}
              rowKey={keyOf}
              leads={to.idle}
              empty={text ? <Empty title="No material fits" action={<Button onClick={() => set({ q: null })}>{NO_FILTERS}</Button>} /> : IDLE.none}
              note={nobody.data && nobody.data.total > nobody.data.rows.length ? `${IDLE.means} The first ${nobody.data.rows.length} of ${format.number(nobody.data.total)}, by code: search for the others.` : IDLE.means}
            />
          ) : map ? (
            <DateFrame answer={awaiting(answer, marks, mark)} failed="The materials could not be read" empty={!rows.length ? nothing : drawn.length ? null : byTicks} mayPublish={user.mayPublish} toolbar={shared.toolbar} excel={{ onWrite: write, busy: excel.busy }} legend={<MapLegend />} note={`${tab.means} ${MAP.means}`}>
              {data && <MaterialsMap key={view} revision={data.revision} by={data.by} months={data.months} periods={data.periods} near={{ said: get("near"), say: (near) => set({ near }) }} rows={drawn} openKey={open} onOpen={show} onStop={onStop} />}
            </DateFrame>
          ) : (
            <List
              key={view}
              {...shared}
              excel={{ onWrite: write, busy: excel.busy }}
              list={list}
              answer={awaiting(answer, marks, mark)}
              failed="The materials could not be read"
              label={`Material Explorer: ${tab.label}`}
              columns={columns}
              rows={rows}
              rowKey={keyOf}
              leads={to.material}
              bulk={phone ? undefined : over}
              tells={(r, column) => ofColumn(r, column, { periods: data?.periods ?? [], by: data?.by ?? "month", later }, format)}
              empty={nothing}
              note={
                <>
                  {tab.means} {PRESS} <MarksFoot marks={marks} many={(by) => leaves({ category, todo, marked: by }).length} onMark={(m) => { set({ view: "all", mark: m }); table.onState(unticked(table.state)); }} />
                  {later && ` ${CARRIED_MEANS(format.month(range.every[range.skip - 1]))}`}
                  {!whole && ` ${JUDGED}`}
                  {!whole && !later && ` “${NO_DATE}”: ${NO_DATE_MEANS}`}
                  {range.short && ` ${REACHES(format.month(range.every.at(-1)))}`}
                  {whole && rows.some((r) => r.older) && <span className="nx-old nx-legend">under Demand: {OLDER(format.month(first))}</span>}
                  {rows.some((r) => r.credit) && <> <span className="nx-old nx-legend">under {later ? CARRIED : whole ? "Incoming" : NO_DATE}: {LATE}</span></>}
                </>
              }
            />
          )}
        </div>
      }
      panel={withSteps(
        open &&
        (unasked && !opened ? (
          <Unasked of={unasked} marks={marks} mayExclude={may(user, "leave_out")} onClose={close} />
        ) : data && !busy && !error ? (
          opened ? (
            <MaterialPanel key={`${data.revision} ${open}`} marks={marks} n={opened.n} view={range} revision={data.revision} at={partOf(part)} mayExclude={may(user, "leave_out")} onStop={onStop} onClose={close} onPart={(p) => set({ open, part: p })} />
          ) : nobody.busy ? null : (
            <SidePanel title={open.split("|")[0]} onClose={close} panelKey={open}>
              <Elsewhere marks={marks} about={{ kind: "material", key: open, label: open.split("|")[0]! }}>
                {(there) => <p data-gone>{there ? `No open order asks for ${open.split("|")[0]}, and it is only on its way.` : <>{open.split("|")[0]} is not in the plan in use. {EXCLUDED.absent}</>}</p>}
              </Elsewhere>
            </SidePanel>
          )
        ) : null),
        open,
        () => (idle ? shown(nobody.data?.rows ?? [], ofIdle, idleTable.state).rows : shown(rows, columns, list.state).rows).map(keyOf),
        (key) => show(key),
      )}
    />
  );
}

/** Nothing was worked out for it, so there is nothing more to say than what the files do. */
function Unasked({ of: m, marks, mayExclude, onClose }: { of: IdleMaterial; marks: Marks | null; mayExclude: boolean; onClose: () => void }) {
  const about = { kind: "material", key: keyOf(m), label: m.code } as const;
  return (
    <SidePanel title={m.code} sub={<><Code>{m.name}</Code><Follow marks={marks} about={about} /></>} onClose={onClose} panelKey={keyOf(m)}>
      <Status tone="neutral">{IDLE.label}</Status>
      <Changed marks={marks} of={about.key} />
      <p>{IDLE.means}</p>
      <Facts items={[{ label: `On hand, in ${m.uom}`, value: quantity(m.onHand) }, { label: "On quality hold", value: quantity(m.held) }]} />
      <Remarks about={about} />
      <AskedAbout kind="material" id={keyOf(m)} />
      <TasksAbout about={about} />
      {mayExclude && <p><To href={to.exclude(m)}>{EXCLUDED.exclude}</To></p>}
    </SidePanel>
  );
}

/** What the filters hold. */
interface Chosen {
  category: string;
  todo: string;
  /** Whether a row has one of the chosen marks. */
  marked: (key: string) => boolean;
}
/** What the server said, whole months or not: those have no last day. */
interface Shown {
  revision: number;
  months: string[];
  by: By;
  periods: (Span | { first: string; last?: undefined })[];
  rows: Row[];
}
interface Layout extends Pick<Shown, "by" | "periods" | "rows"> {
  /** The first day of the plan. From it on each month is there once, so a day needs no year. */
  since: string;
  /** It begins after the month of the files, so what was left or missing before is carried in. */
  later: boolean;
  format: Format;
  phone: boolean;
  narrow: boolean;
  marks: Marks | null;
  wide: boolean;
  onOpen: (r: Row, at?: string) => void;
}
/** The code opens the material, and beside it, or under a long one, it can be copied. */
const codeColumn = <T extends { code: string; uom: string }>(phone: boolean, narrow: boolean, wide: boolean, marks: Marks | null, onOpen: (r: T) => void): Column<T> => ({
  id: "code",
  header: "Code",
  value: (r) => r.code,
  cell: (r) => (
    <>
      <span className="nx-both">
        <button type="button" className="hd-open" onClick={() => onOpen(r)}><strong>{r.code}</strong></button>
        <CopyButton>{r.code}</CopyButton>
      </span>
      {phone && <span className="nx-marks-small"><MarksSmall marks={marks} of={keyOf(r)} /></span>}
    </>
  ),
  width: narrow ? 96 : phone ? 126 : wide ? 150 : 135, // at 1440 the ticks, the marks and three whole months stand beside it
  pinned: true,
  filterable: false,
});
const nameColumn = <T extends { name: string }>(phone: boolean, wide: boolean, under: (r: T) => ReactNode): Column<T> => ({
  id: "name",
  header: "Description",
  value: (r) => r.name,
  cell: (r) => (
    <span className="nx-two">
      <span className="nx-name" title={r.name}><Code>{r.name}</Code></span>
      <span className="hd-note nx-needs">{under(r)}</span>
    </span>
  ),
  width: wide ? 300 : 195, // “KG, needed 16 Nov 2026” on one line, and on a wide screen most names
  pinned: !phone, // two of them would leave no room there
  filterable: false,
});

/** `more`: something stands after it. */
const Unit = ({ of, more }: { of: string; more?: boolean }) => <span className="nx-one" title={of}>{of}{more && ","}</span>;

/**
 * Page 17: two columns that stand still, what there is, and three for each month. On a screen of 1440
 * they and three whole months are in sight, also with seven figures below zero, and 18 stay free. In the letters of the
 * system, which are wider, “9,999,999” is 67 wide and “−9,999,999”, which is bold, 84: beside them stand 8 of the cell and 1 of the line between two columns. Each head names its month itself, so
 * that it is known also when the list has moved, in the choice of columns and to who hears it.
 */
function columnsOf({ by, periods, rows, since, later, format, phone, narrow, wide, marks, onOpen }: Layout): Column<Row>[] {
  const month = format.monthShort;
  const short: Column<Row> = { id: "short", header: phone ? "Short" : "Short from", kind: "date", value: (r) => r.shortFrom, cell: (r) => (r.shortFrom ? month(r.shortFrom) : ""), width: phone ? 80 : 100, hidden: !phone };
  const name = nameColumn<Row>(phone, wide, (r) => {
    return (
      <>
        <Unit of={r.uom} more={!!r.first || !!r.off} />
        {r.first && <> <span className="nx-day" title={format.date(r.first)}>needed {r.first >= since ? format.dateShort(r.first) : format.date(r.first)}{!!r.off && ","}</span></>}
        {!!r.off && <> <Taken off={r.off} /></>}
      </>
    );
  });
  const plain = { kind: "number", filterable: false } as const;
  const whole = by === "month";
  return [
    codeColumn(phone, narrow, wide, marks, onOpen),
    ...(phone ? [short, name] : [name, short]),
    ...(phone ? [] : marksColumn(marks, (r: Row) => keyOf(r), (r) => r.code)),
    { id: "waiting", header: "Affected orders", kind: "number", value: (r) => r.waiting, width: 84, hidden: true },
    { id: "uom", header: "Unit", value: (r) => r.uom, width: 60, filterable: false, sortable: false, hidden: true },
    { ...plain, id: "onHand", header: "On Hand", value: (r) => r.onHand, cell: (r) => inList(r.onHand), width: 75 },
    { ...plain, id: "held", header: "QC Hold", value: (r) => r.held, cell: (r) => inList(r.held), width: 75 },
    { ...plain, id: "opening", header: "Usable", value: (r) => r.opening, cell: (r) => inList(r.opening), width: 75, hidden: whole || later },
    ...(later ? [carriedColumn(plain)] : []),
    ...(whole ? [] : periods.map((t, i) => periodColumn(t as Span, i, { by, periods, rows, format, onOpen }))),
    ...(whole ? periods : []).flatMap(({ first: m }, i): Column<Row>[] => {
      const of = headOf({ first: m }, by, format);
      const last = i === periods.length - 1;
      return [
        {
          ...plain,
          id: `d${i}`,
          header: `Demand ${of}`,
          value: (r) => r.demand[i],
          cell: (r) => (
            <Figure of={r.demand[i]} starts onOpen={() => onOpen(r, `demand:${m}`)}>
              {i === 0 && !!r.older && <span className="nx-old"><span className="hd-sr">, {inList(r.older)} {OLDER(format.month(m))}</span><span aria-hidden>{inList(r.older)}</span></span>}
            </Figure>
          ),
          width: i ? 75 : 77, // what is from before is bold
        },
        { ...plain, id: `i${i}`, header: `Incoming ${of}`, value: (r) => r.incoming[i], cell: (r) => (
            <Figure of={r.incoming[i]} onOpen={() => onOpen(r, `incoming:${m}`)}>
              {i === 0 && !later && <Late of={r.credit} />}
            </Figure>
          ), width: 75 },
        {
          ...plain,
          id: `b${i}`,
          header: `Balance ${of}`,
          value: (r) => r.balances[i],
          cell: (r) => (
            <Figure of={r.balances[i]} onOpen={() => onOpen(r, `balance:${m}`)} title={r.hangs[i] ? HANGS.means : undefined}>
              <Below r={r} i={i} format={format} />
            </Figure>
          ),
          width: last ? 105 : rows.some((r) => missedAt(r, i)) ? MISSED : 93,
        },
      ];
    }),
  ];
}
/** Room for “−2,639 on 13 Jan” in one line. */
const MISSED = 116;
const Below = ({ r, i, format }: { r: Row; i: number; format: Format }) => {
  const missed = missedAt(r, i);
  return missed ? <MissedOn of={missed} format={format} say={inList} /> : r.hangs[i] ? <small className="hd-note">{HANGS.short}</small> : null;
};
/** What of a figure is late and has no day, under it. */
const Late = ({ of }: { of: number | null }) => (of ? <span className="nx-old"><span className="hd-sr">, {inList(of)} {LATE}</span><span aria-hidden>{inList(of)}</span></span> : null);
const carriedColumn = (plain: { kind: "number"; filterable: false }): Column<Row> => ({
  ...plain,
  id: "carried",
  header: CARRIED,
  value: (r) => r.carried,
  cell: (r) => (
    <span className="nx-fig">
      <span data-tone={(r.carried ?? 0) < 0 ? "danger" : undefined}>{inList(r.carried)}</span>
      <Late of={r.credit} />
    </span>
  ),
  width: 92,
});
/** By half month and week there is one column for a period, its balance: so many of them stand side by side. What makes it is a press away. */
function periodColumn(t: Span, i: number, { by, periods, rows, format, onOpen }: Pick<Layout, "by" | "periods" | "rows" | "format" | "onOpen">): Column<Row> {
  return {
    id: `p${i}`,
    header: headOf(t, by, format),
    kind: "number",
    filterable: false,
    value: (r) => r.balances[i],
    cell: (r) => (
      <Figure of={r.balances[i]} starts={begins(t)} onOpen={() => onOpen(r, `balance:${keyIn(t)}`)} title={t.last === null ? NO_DATE_MEANS : r.hangs[i] ? HANGS.means : undefined}>
        {t.last === null ? <Late of={r.credit} /> : <Below r={r} i={i} format={format} />}
      </Figure>
    ),
    // The line before a month takes 1.
    width: rows.some((r) => missedAt(r, i)) ? MISSED : i === periods.length - 1 ? 105 : begins(t) ? 94 : 93,
  };
}
const idleColumns = (phone: boolean, narrow: boolean, wide: boolean, marks: Marks | null, onOpen: (r: IdleMaterial) => void): Column<IdleMaterial>[] => [
  codeColumn(phone, narrow, wide, marks, onOpen),
  { ...nameColumn<IdleMaterial>(phone, wide, (r) => <Unit of={r.uom} />), width: phone ? 160 : 420 },
  ...(phone ? [] : marksColumn(marks, (r: IdleMaterial) => keyOf(r), (r) => r.code)),
  { id: "onHand", header: "On Hand", kind: "number", value: (r) => r.onHand, cell: (r) => inList(r.onHand), width: 96, filterable: false },
  { id: "held", header: "QC Hold", kind: "number", value: (r) => r.held, cell: (r) => inList(r.held), width: 96, filterable: false },
];

/** A quantity that opens what makes it. The arrow keys go from one to the next, so the Tab key passes the list in a few steps. */
function Figure({ of, starts, title, onOpen, children }: { of: number | null | undefined; /** The first one of a month. */ starts?: boolean; title?: string; onOpen: () => void; children?: ReactNode }) {
  if (of == null) return <span data-starts={starts || undefined}>{inList(of)}</span>;
  return (
    <button type="button" tabIndex={-1} className="hd-open nx-fig" data-starts={starts || undefined} title={title} onClick={onOpen}>
      <span data-tone={of < 0 ? "danger" : undefined}>{inList(of)}</span>
      {children}
    </button>
  );
}
