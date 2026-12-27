import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, Empty, Facts, Failed, Field, IconButton, Loading, Notice, SearchInput, Section, Status, useHadi, useMedia, type Column, type DataTableProps } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useImperativeHandle, useMemo, useRef, type ReactNode, type Ref } from "react";
import { useNavigate } from "react-router";
import { to } from "../addresses";
import { keyOf, material, materials, planExcel, type MaterialDetail, type MaterialRow, type MonthLine, type NeedLine, type ReceiptLine } from "../api/materials";
import { Chooser } from "../Chooser";
import { useAnswer, useList, useLoad, useView } from "../hooks";
import { useKept } from "../KeptViews";
import { Changed, Follow, MarkFilter, MarksFoot, MarksSmall, Remarks, awaiting, markIn, markSaid, marksColumn, useMarked, useMarks, type Marks } from "../Marks";
import { Bar, Clear, Code, Excel, led, List, Named, Period, SmallTable, spanOf, Taken, To, ToOrder, Top, useExcel, Views, type ExcelProps, type PageProps } from "../parts";
import { inList, quantity } from "../quantity";
import { monthOf, inAddress, monthsIn, rangeOf, reaching } from "../range";
import { useOffer } from "../ring/offers";
import { finder } from "../search";
import { either } from "../several";
import { isOn } from "../switches";
import { shown, ticked, ticksIn, unticked } from "../table";
import { useCalm } from "../calm";
import { useEdge } from "../edge";
import { ofNeed, ofReceipt } from "../tells/deliveries";
import { ofMonth, rowOf } from "../tells/figures";
import { byRow, useTells, type Answer } from "../tells/told";
import { DAYS, EXCLUDED, FAULT, HANGS, LINE, NOT_COUNTED, NO_FILTERS, ORDERS, UNREAD } from "../words";
import { TO_DO } from "../words/actions";
import { DELIVERIES } from "../words/buying";
import { NOTHING_OPEN, REASON } from "../words/materials";
import { UNCONFIRMED } from "../words/orders";
import { BEGINS, DELIVERY, DIFFER, DOUBT, LINES_UNREAD, LIST, MONTH, MONTHS, ONLY_LATE, ROWS, SUM, TURN, VIEWS } from "../words/plan";
import { BalanceChart } from "./BalanceChart";
import { Older, TakenOnce, overdue } from "./MaterialPanel";

/**
 * Material Plan (p18): what the balance of a material is made of, side by side. Every figure is one that the server kept;
 * here is no calculation. `open=code|unit` holds the material, and without one the page is the list of all of them.
 */
export function PlanView({ plan, active, user, onStop }: PageProps) {
  const { get, set, typed, type, open, show } = useView();
  const { format } = useHadi();
  const wanted = monthsIn(get, plan.defaultMonths);
  // A range that begins later cannot be shown here, so the months go on to its end, and the page says so.
  const months = reaching(wanted, active.cutoff);
  /** What a kept view has of the address: the months that are shown, never where they were asked from. */
  const kept = {
    get: (name: string) => (name === "months" && typeof wanted !== "number" ? String(months) : get(name)),
    set: (change: Record<string, string | null>) => set("months" in change ? { from: null, ...change } : change),
  };
  const text = get("q");
  const answer = useAnswer(`${plan.revision} ${months}`, () => materials(plan.revision, months), onStop);
  const { data, error, busy, again } = answer;
  const marks = useMarks("material", months);
  const mark = markIn(marks, get("mark"));
  const marked = useMarked(marks, mark);
  const fitting = useMemo(() => (data?.rows ?? []).filter(finder(text)), [data, text]);
  const rows = useMemo(() => fitting.filter((r) => marked(keyOf(r))), [fitting, marked]);
  const many = (by: typeof marked) => fitting.filter((r) => by(keyOf(r))).length;
  const reach = (m: string | null) => set(inAddress(m));
  useOffer("months", { at: months, show: reach });
  const period = <Period months={months} plan={plan} onChange={reach} />;
  const filters = open ? undefined : (
    <>
      <SearchInput label="Search the materials" placeholder="Code, name, category" value={typed} onChange={type} />
      <MarkFilter marks={marks} value={mark} onChange={(v) => set({ mark: v })} many={many} />
      {period}
    </>
  );
  const first = data?.rows[0];
  const excel = useExcel(onStop);
  const every = useRef<OnScreen>(null);
  const write = () => {
    const one = data?.rows.find((r) => keyOf(r) === open);
    const now = open ? { rows: one ? data!.months.map((_, i): [number, number] => [one.n, i]) : [], said: [one ? `${one.code}, ${one.uom}` : ""] } : (every.current?.now() ?? { rows: [], said: [] });
    excel.write(answer.old ? 0 : now.rows.length, ROWS, () => planExcel(plan.revision, months, now.rows, now.said.join(", ") || "All materials"));
  };
  const file = isOn("excel") ? { onWrite: write, busy: excel.busy } : undefined;
  return (
    <DataPage
      title="Material Plan"
      strip={
        <Top
          title="Material Plan"
          views={
            <Views
              label="One material or all of them"
              value={open ? "one" : "list"}
              onChange={(v) => (v === "list" ? set({ open: null }) : first && show(keyOf(first)))}
              tabs={VIEWS.map((v) => ({ value: v.id, label: v.label }))}
            />
          }
          filters={filters}
          shows={open ? (data?.rows.find((r) => keyOf(r) === open)?.code ?? "") : [either(markSaid(mark)), text && `“${text}”`].filter(Boolean).join(", ")}
          months={months}
          on={(text ? 1 : 0) + (mark ? 1 : 0) + (months === plan.defaultMonths ? 0 : 1)}
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
          fault={excel.fault}
          notice={typeof wanted !== "number" && <Notice tone="neutral">{BEGINS(spanOf(wanted, format), spanOf(rangeOf(active.cutoff, months), format))}</Notice>}
        />
      }
      table={
        !open ? (
          <Every ref={every} view={kept} onStop={onStop} plan={plan.revision} answer={awaiting(answer, marks, mark)} rows={rows} many={many} marks={marks} mark={mark} onMark={(m) => set({ mark: m })} text={text} mayPublish={user.mayPublish} toolbar={<Bar>{filters}</Bar>} excel={file} onOpen={(r) => show(keyOf(r))} onAll={() => set({ q: null, mark: null })} />
        ) : (
          <div className="nx-page nx-scroll">
            {error && !busy ? (
              <Failed title="The materials could not be read" onRetry={again}>{error.message}</Failed>
            ) : !data || busy ? (
              <Loading rows={8} />
            ) : (
              <One marks={marks} rows={data.rows} open={open} months={months} revision={data.revision} period={period} excel={file} onStop={onStop} onOpen={(r) => show(keyOf(r))} onList={() => set({ open: null })} />
            )}
          </div>
        )
      }
    />
  );
}

// ------------------------------------------------------------------ one material

interface OneProps extends Pick<PageProps, "onStop"> {
  rows: MaterialRow[];
  open: string;
  months: number;
  revision: number;
  period: ReactNode;
  marks: Marks | null;
  excel?: ExcelProps;
  onOpen: (r: MaterialRow) => void;
  onList: () => void;
}
function One({ marks, rows, open, months, revision, period, excel, onStop, onOpen, onList }: OneProps) {
  const { format } = useHadi();
  const at = rows.findIndex((r) => keyOf(r) === open);
  const row = rows[at];
  const { data, error, busy, old, again } = useLoad(row ? `${revision} ${months} ${row.n}` : null, () => material(row!.n, revision, months), onStop);
  // One code in two units is two materials.
  const options = useMemo(() => rows.map((r) => ({ value: keyOf(r), label: `${r.code}  ${r.name}, in ${r.uom}` })), [rows]);
  const before = rows[at - 1];
  const after = rows[at + 1];
  const choose = (key: string) => {
    const r = rows.find((x) => keyOf(x) === key);
    if (r) onOpen(r);
  };
  return (
    <>
      <div className="hd-row nx-which">
        <Field label="Material" hideLabel>
          <Chooser form label="Material" value={row ? open : ""} says="Choose a material" onChange={choose} options={options} />
        </Field>
        {period}
        <span className="hd-row">
          <IconButton label="The material before" icon={<ChevronLeft />} disabled={!before} onClick={() => before && onOpen(before)} />
          <IconButton label="The next material" icon={<ChevronRight />} disabled={!after} onClick={() => after && onOpen(after)} />
          {row && <span className="hd-note">{format.number(at + 1)} of {format.number(rows.length)} that open orders ask for</span>}
        </span>
        {row && excel && <Excel {...excel} />}
      </div>
      {!row ? (
        <Empty title={`${open.split("|")[0]} is not in the plan in use`} action={<Button onClick={onList}>Show the list</Button>}>{EXCLUDED.absent}</Empty>
      ) : error && !busy ? (
        <Failed title="The material could not be read" onRetry={again}>{error.message}</Failed>
      ) : !data || old ? (
        <Loading rows={8} />
      ) : (
        <Material key={open} marks={marks} m={data} category={row.category} months={months} revision={revision} onStop={onStop} />
      )}
    </>
  );
}

function Material({ m, marks, category, months, revision, onStop }: { m: MaterialDetail; marks: Marks | null; category: string; months: number; revision: number } & Pick<PageProps, "onStop">) {
  const { format } = useHadi();
  const go = useNavigate();
  const about = { kind: "material", key: keyOf(m), label: m.code } as const;
  return (
    <>
      <header className="nx-material">
        <div>
          <h2 className="hd-title-2"><Code>{m.code}</Code></h2>
          <p className="hd-muted">{m.name && <Code>{m.name}</Code>} {category && `${category}. `}In {m.uom}.</p>
          <p className="hd-row"><Follow marks={marks} about={about} /><To href={to.material(m, months)}>Material Explorer</To></p>
        </div>
        <Facts
          items={[
            { label: "On hand", value: quantity(m.onHand) },
            { label: "QC Hold", value: quantity(m.held) },
            { label: "Usable", value: quantity(m.opening) },
            { label: "Affected orders", value: format.number(m.waiting) },
            { label: "First affected start", value: format.date(m.first) },
          ]}
        />
      </header>
      <Changed marks={marks} of={about.key} />
      {m.fault ? <Notice tone="unknown">{FAULT[m.fault]}</Notice> : m.waiting === null ? <Notice tone="unknown">{UNREAD}</Notice> : m.unread > 0 && <Notice tone="unknown">{LINES_UNREAD(m.unread)}</Notice>}
      {m.disputed && <Notice tone="unknown">{TO_DO.verify.label}. {DIFFER(`${quantity(m.received)} ${m.uom}`, `${quantity(m.control)} ${m.uom}`)}</Notice>}
      <Months m={m} />
      <BalanceChart m={m} revision={revision} onStop={onStop} onOpen={(part) => void go(to.material(m, months, part))} />
      <TakenOnce m={m} months={months} />
      <Deliveries m={m} months={months} />
      <Turn m={m} months={months} />
      <Remarks about={about} />
    </>
  );
}

/** A table inside the page: it fades at its edge where there is more, and on a phone each row is a card. */
function Table<T>({ tells, ...props }: Omit<DataTableProps<T>, "columns"> & { columns: Column<T>[]; tells: (row: T, column: string) => Answer }) {
  const box = useRef<HTMLDivElement>(null);
  useEdge(box);
  useCalm(box);
  useTells(box, byRow(props.rows, props.rowKey, tells));
  return (
    <div ref={box} className="nx-list nx-plain">
      <SmallTable {...props} columns={led(props.columns, undefined, props.rowKey).map((c, i) => ({ ...c, pinned: i === 0, filterable: false, sortable: false }))} phone="cards" />
    </div>
  );
}
/** A quantity in its column: “9,999,999.99” stands whole in 98, in 104 where it is red, and “−9,999,999.99” in 116, also in the letters of the system. */
const figure = <T,>(id: string, header: string, value: (row: T) => number | null, more: Partial<Column<T>> = {}): Column<T> => ({ id, header, kind: "number", value, cell: (r) => <Quantity of={value(r)} />, width: 98, ...more });
const Quantity = ({ of, tone, say = quantity }: { of: number | null; tone?: "danger"; say?: typeof quantity }) => <span data-tone={tone ?? (of !== null && of < 0 ? "danger" : undefined)}>{say(of)}</span>;
/** What the orders of a month miss is red, and nothing missing is not. */
const Gap = ({ of, say }: { of: number | null; say?: typeof quantity }) => <Quantity of={of} say={say} tone={of ? "danger" : undefined} />;
/** What is from before the first month, or came too late to have a day. */
const Amber = ({ of, say = quantity, children }: { of: number | null; say?: typeof quantity; children?: ReactNode }) => (of ? <span className="nx-two"><span className="nx-old">{say(of)}</span>{children}</span> : say(of));

function Months({ m }: { m: MaterialDetail }) {
  const { format } = useHadi();
  const columns: Column<MonthLine>[] = [
    { id: "month", header: "Month", value: (t) => t.first, cell: (t) => format.month(t.first), width: 136 },
    figure("demand", MONTH.demand, (t) => t.demand),
    figure("older", MONTH.older, (t) => (t.demand === null ? null : t.backlog), {
      cell: (t) => <Amber of={t.demand === null ? null : t.backlog}><small className="nx-words">{m.olderDemand.map((o) => format.month(o.month)).join(", ")}</small></Amber>,
    }),
    figure("fromStock", MONTH.fromStock, (t) => t.fromStock),
    figure("dated", MONTH.dated, (t) => t.dated),
    figure("credit", MONTH.credit, (t) => t.credit, { cell: (t) => <Amber of={t.credit} /> }),
    figure("gap", MONTH.gap, (t) => t.gap, { cell: (t) => <Gap of={t.gap} />, width: 104 }),
    figure("closing", MONTH.closing, (t) => t.closing, {
      cell: (t) => <span className="nx-two" title={t.hangs ? HANGS.means : undefined}><Quantity of={t.closing} />{t.hangs && <small>{HANGS.short}</small>}</span>,
      width: 128,
    }),
  ];
  return (
    <Section title={`Month by month, in ${m.uom}`} note={SUM}>
      <Table label={`${m.code} month by month`} columns={columns} rows={m.months} rowKey={(t) => t.first} noun={MONTHS} tells={(t, column) => ofMonth(rowOf(m), column, m.months.indexOf(t), m.months.map((x) => x.first), format)} />
      <Older m={m} />
    </Section>
  );
}

function Deliveries({ m, months }: { m: MaterialDetail; months: number }) {
  const { format } = useHadi();
  // Of a material that cannot be worked out nothing was given to anybody: that is not known, and not zero.
  const given = (r: ReceiptLine, q: number | null) => (m.fault || m.waiting === null || !r.counted ? null : q);
  const columns: Column<ReceiptLine>[] = [
    {
      id: "po",
      header: "Purchase order, supplier",
      value: (r) => r.po,
      cell: (r) => (
        <span className="nx-two">
          {r.po ? <Code>{r.po}</Code> : <span>No purchase order</span>}
          {r.supplier && <small className="nx-press">{r.counted ? <To href={to.supplier(`supplier:${r.supplier}`, months)} or={r.supplier}>{r.supplier}</To> : r.supplier}</small>}
        </span>
      ),
      width: 176,
    },
    { id: "from", header: "Transfer, row", value: (r) => r.ref, cell: (r) => <span className="nx-two"><span className="nx-words">{r.ref || "—"}</span><small>row {r.n}</small></span>, width: 120 },
    { id: "scheduled", header: "Scheduled", kind: "date", value: (r) => r.scheduled, cell: (r) => format.date(r.scheduled), width: 100 },
    {
      id: "usable",
      header: "Usable from",
      value: (r) => r.usable,
      cell: (r) =>
        !r.counted ? (
          <span className="nx-two"><span>Not counted</span><small>{NOT_COUNTED[r.whyNot]}</small></span>
        ) : r.overdue ? (
          <span className="nx-two"><span className="nx-old">{UNCONFIRMED}</span><small>{format.count(r.daysOverdue ?? 0, DAYS)} late</small></span>
        ) : r.usable === null ? (
          NOTHING_OPEN
        ) : (
          format.date(r.usable)
        ),
      width: 170,
    },
    figure("open", "Open", (r) => r.qty, { cell: (r) => <span>{quantity(r.qty)}{r.uom !== m.uom && ` ${r.uom}`}</span> }),
    figure("used", "Credited", (r) => given(r, r.used)),
    figure("later", "To later orders", (r) => given(r, r.later)),
    figure("spare", "Left over", (r) => given(r, r.spare), { width: 110 }),
  ];
  const late = m.receipts.some((r) => r.counted && r.overdue);
  return (
    <Section title="Deliveries" note={DELIVERY}>
      <div className="nx-gap">
        {late && m.months.every((t) => t.dated === 0) && <Notice tone="warning">{ONLY_LATE}</Notice>}
        {m.receipts.length ? <Table label={`Deliveries of ${m.code}`} columns={columns} rows={m.receipts} rowKey={(r) => String(r.n)} noun={DELIVERIES} tells={(r) => ofReceipt(r, format)} /> : <p>No delivery is open.</p>}
      </div>
    </Section>
  );
}

function Turn({ m, months }: { m: MaterialDetail; months: number }) {
  const { format } = useHadi();
  const start = m.months[0]?.first ?? "";
  const columns: Column<NeedLine>[] = [
    {
      id: "order",
      header: "SEC item, order, row",
      value: (n) => n.sec || n.order,
      cell: (n) => <span title={n.product}><ToOrder of={{ ref: n.order, sec: n.sec }} months={months} row={n.n} /></span>,
      width: 156,
    },
    {
      id: "start",
      header: "Start",
      kind: "date",
      value: (n) => n.start,
      cell: (n) => <span className="nx-two"><span>{format.date(n.start)}</span>{n.start < start && <span className="nx-old">{overdue(monthOf(n.start), format)}</span>}</span>,
      width: 156,
    },
    figure("qty", "Need", (n) => n.qty, { cell: (n) => <span className="nx-two"><Quantity of={n.qty} />{!!n.off && <small><Taken off={n.off} /></small>}</span> }),
    figure("stock", "Stock", (n) => n.fromStock),
    figure("late", "Late", (n) => n.fromOverdue),
    figure("dated", "Dated", (n) => n.fromDated),
    figure("missing", "Missing", (n) => n.uncovered, { cell: (n) => <Gap of={n.uncovered} />, width: 104 }),
    { id: "state", header: "State", value: (n) => n.status, cell: (n) => <Status tone={LINE[n.status].tone}>{REASON[n.reason] ?? LINE[n.status].label}</Status>, width: 164 },
  ];
  return (
    <Section title="Who gets it, in their turn" note={TURN}>
      {m.needs.length ? (
        <Table label={`Orders that need ${m.code}`} columns={columns} rows={m.needs} rowKey={(n) => String(n.n)} noun={ORDERS} tells={(n, column) => (column.startsWith("SEC") ? { kind: "order", key: n.order } : ofNeed(n, m.code, m.uom, format))} pageSize={m.needs.length > 25 ? 25 : undefined} />
      ) : (
        <p>No order of these months asks for it.</p>
      )}
      {m.laterNeeds > 0 && <p className="hd-note">{format.number(m.laterNeeds)} more {m.laterNeeds === 1 ? "line starts" : "lines start"} after these months.</p>}
    </Section>
  );
}

// ------------------------------------------------------------------ all of them

/** One material in one month. */
interface Line {
  r: MaterialRow;
  i: number;
  month: string;
}
const leads = (l: Line) => to.plan(l.r);
/** What a figure alone would hide: the two totals differ, or some line in the files cannot be read. */
const inDoubt = (r: MaterialRow) => (r.actions.some((a) => a.kind === "check") ? DOUBT : "");
/** What the list shows, for Export: the state of its table is its own. */
interface OnScreen {
  now: () => { rows: [number, number][]; said: string[] };
}
interface EveryProps extends Pick<PageProps, "onStop"> {
  ref: Ref<OnScreen>;
  view: Pick<ReturnType<typeof useView>, "get" | "set">;
  /** The number of the plan. */
  plan: number;
  answer: ReturnType<typeof useAnswer<Awaited<ReturnType<typeof materials>>>>;
  /** What the search and the marks leave. */
  rows: MaterialRow[];
  /** How many a mark would leave. */
  many: (marked: (key: string) => boolean) => number;
  marks: Marks | null;
  mark: string;
  onMark: (mark: string) => void;
  text: string;
  mayPublish: boolean;
  toolbar: ReactNode;
  excel?: ExcelProps;
  onOpen: (r: MaterialRow) => void;
  onAll: () => void;
}
function Every({ ref, view, onStop, plan, answer, rows, many, marks, mark, onMark, text, mayPublish, toolbar, excel, onOpen, onAll }: EveryProps) {
  const { format } = useHadi();
  const phone = useMedia("(max-width: 640px)");
  const { data } = answer;
  // Here and not above: Back from one material finds the list where it stood.
  const list = useList("plan", plan);
  const lines = useMemo(() => rows.flatMap((r) => (data?.months ?? []).map((month, i): Line => ({ r, i, month }))), [data, rows]);
  /** What only the first month has: in every other one there is none of it, unless it is not known at all. */
  const once = (q: number | null, i: number) => (i && q !== null ? 0 : q);
  /** As in Material Explorer: from four figures on without decimals, so that every column is in sight beside the open menu. “9,999,999” stands whole in 75, and in 82 where it is bold, also in the letters of the system. */
  const of = (id: string, header: string, value: (l: Line) => number | null, width: number, how: "plain" | "amber" | "gap" = "plain"): Column<Line> => {
    const Say = how === "amber" ? Amber : how === "gap" ? Gap : Quantity;
    return { id, header, kind: "number", value, cell: (l) => <Say of={value(l)} say={inList} />, width, filterable: false };
  };
  const gap = of("gap", MONTH.gap, (l) => l.r.gaps[l.i] ?? null, 82, "gap");
  const closing = of("closing", MONTH.closing, (l) => l.r.balances[l.i] ?? null, phone ? 92 : 104);
  const columns: Column<Line>[] = [
    { id: "code", header: "Code", value: (l) => l.r.code, cell: (l) => <Named code={l.r.code} under={phone ? <>{[l.r.uom, inDoubt(l.r)].filter(Boolean).join(", ")} <MarksSmall marks={marks} of={keyOf(l.r)} /></> : inDoubt(l.r)} off={l.r.off} />, width: phone ? 126 : 132, pinned: true, filterable: false },
    { id: "month", header: "Month", kind: "date", value: (l) => l.month, cell: (l) => `${format.monthShort(l.month)}\u00a0${l.month.slice(0, 4)}`, width: 82 },
    ...(phone ? [] : marksColumn(marks, (l: Line) => keyOf(l.r), (l) => l.r.code)),
    ...(phone ? [gap, closing] : []), // beside the month without moving the list
    { id: "name", header: "Description", value: (l) => l.r.name, cell: (l) => <span className="nx-lines-2" title={l.r.name}>{l.r.name}</span>, width: 150, filterable: false },
    { id: "uom", header: "Unit", value: (l) => l.r.uom, width: 62, filterable: false, sortable: false },
    of("demand", MONTH.demand, (l) => l.r.demand[l.i] ?? null, 75),
    of("older", MONTH.older, (l) => once(l.r.older, l.i), 82, "amber"),
    of("fromStock", MONTH.fromStock, (l) => l.r.fromStock[l.i] ?? null, 75),
    of("dated", MONTH.dated, (l) => l.r.dated[l.i] ?? null, 75),
    of("credit", MONTH.credit, (l) => once(l.r.credit, l.i), phone ? 94 : 82, "amber"),
    ...(phone ? [] : [gap, closing]),
  ];
  const kept = useKept({ page: "plan", view, table: list, columns, onStop });
  useImperativeHandle(ref, () => ({
    now: () => ({
      rows: shown(lines, columns, list.state).rows.map((l) => [l.r.n, l.i]),
      said: [...markSaid(mark), ...(text.trim() ? [`“${text.trim()}”`] : []), ...ticked(columns, list.state, format.month)],
    }),
  }));
  return (
    <>
      {kept.notice}
      <div className="nx-tight">
        <List
          excel={excel}
          list={list}
          answer={answer}
          failed="The materials could not be read"
          mayPublish={mayPublish}
          label="Material Plan"
          toolbar={<>{toolbar}<Clear on={(text ? 1 : 0) + (mark ? 1 : 0) + ticksIn(list.state)} onClear={() => { onAll(); list.onState(unticked(list.state)); }} />{kept.button}</>}
          columns={columns}
          rows={lines}
          rowKey={(l) => `${keyOf(l.r)} ${l.month}`}
          leads={leads}
          tells={(l, column) => ofMonth(l.r, column, l.i, data?.months ?? [], format)}
          noun={ROWS}
          onOpen={(l) => onOpen(l.r)}
          empty={text || mark ? <Empty title="No material fits" action={<Button onClick={onAll}>{NO_FILTERS}</Button>} /> : "No open order asks for a material"}
          note={<>{LIST} <MarksFoot marks={marks} many={many} onMark={(m) => { onMark(m); list.onState(unticked(list.state)); }} /></>}
        />
      </div>
    </>
  );
}
