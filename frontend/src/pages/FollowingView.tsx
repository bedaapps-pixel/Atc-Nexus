import { Button, Empty, SearchInput, Status, useHadi, useMedia, type Column, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useMemo } from "react";
import { useNavigate } from "react-router";
import { ofKey, to } from "../addresses";
import { following, materialState, type Followed, type FollowedMaterial, type MarkKind } from "../api/marks";
import { materialsExcel } from "../api/materials";
import { ordersExcel, type OrderRow } from "../api/orders";
import { useAnswer, useList, useView } from "../hooks";
import { marksColumn, useMarks, type Marks } from "../Marks";
import { Bar, Day, List, Top, Two, Views, useExcel, type PageProps } from "../parts";
import { inList } from "../quantity";
import { finder, wordsOf } from "../search";
import { monthsAfter } from "../range";
import { shown, ticksIn, unticked } from "../table";
import { MATERIALS, NO_FILTERS, NO_SEC, ORDERS } from "../words";
import { IDLE } from "../words/materials";
import { FOLLOWING, MARKS, NOTES, changeSaid, changesSaid, stateSaid, toneOf } from "../words/marks";
import { NO_DAY, STATE } from "../words/orders";

type View = keyof typeof FOLLOWING.views;
/** What the stars of a person stand on: each with its state now, what became of it since the plan before, and the last note (R072). */
export function FollowingView({ plan, active, user, onStop }: PageProps) {
  const { format } = useHadi();
  const { get, set, typed, type } = useView();
  const go = useNavigate();
  const excel = useExcel(onStop);
  const phone = useMedia("(max-width: 640px)");
  const view: View = get("view") === "materials" ? "materials" : "orders";
  const text = get("q");
  const list = useList(`following-${view}`, plan.revision, view);
  // Those of the lists, so a star that is taken off here is off there, and the notes are the same.
  const marks = { orders: useMarks("order"), materials: useMarks("material", plan.defaultMonths) };
  // Read again when the plan before is worked out.
  const between = marks.orders?.said?.why === "pending";
  const answer = useAnswer(`${plan.revision} ${between}`, () => following(plan.revision), onStop);
  const { data } = answer;

  const found = useMemo(() => {
    const [fits, says] = [finder(text), wordsOf(text)];
    return {
      orders: (data?.orders ?? []).filter(({ key, row }) => (row ? says(row.ref, row.product, row.soLine, row.sec) : says(key))),
      materials: (data?.materials ?? []).filter(({ key, row }) => (row ? fits({ category: "", ...row }) : says(key))),
    };
  }, [data, text]);
  // While a star is taken off its row stays, so that a wrong press can be put right at once. The next time the page is opened it is gone.
  const still = (of: View) => (data?.[of] ?? []).filter((x) => !marks[of] || marks[of].busy || marks[of].follows(x.key)).length;

  // An Excel file has what the pages of the lists have, and MO Readiness reaches twelve months.
  const end = monthsAfter(active.cutoff)[12] ?? "9999";
  const inFile = { orders: ({ row }: Followed<OrderRow>) => (row && (!row.start || row.start < end) ? [row.n] : []), materials: ({ row }: Followed<FollowedMaterial>) => (row && "n" in row ? [row.n] : []) };
  const lacks = found[view].length > (view === "orders" ? found.orders.flatMap(inFile.orders) : found.materials.flatMap(inFile.materials)).length;
  const columns = { orders: orderColumns(format, active.cutoff, marks.orders, !!data?.than), materials: materialColumns(format, marks.materials, !!data?.than) };
  const write = () => {
    if (view === "orders") {
      const now = shown(found.orders, columns.orders, list.state).rows.flatMap(inFile.orders);
      excel.write(now.length, ORDERS, () => ordersExcel(plan.revision, 12, "all", now, FOLLOWING.title));
    } else {
      const now = shown(found.materials, columns.materials, list.state).rows.flatMap(inFile.materials);
      excel.write(now.length, MATERIALS, () => materialsExcel(plan.revision, plan.defaultMonths, now, FOLLOWING.title, {}));
    }
  };
  const clear = { on: (text ? 1 : 0) + ticksIn(list.state), onClear: () => { set({ q: null }); list.onState(unticked(list.state)); } };
  const filters = <SearchInput label="Search what I follow" placeholder={view === "orders" ? "Order, product, SEC item" : "Code, name, category"} value={typed} onChange={type} />;
  const shared = {
    list, answer, failed: FOLLOWING.failed, mayPublish: user.mayPublish, label: `${FOLLOWING.title}: ${FOLLOWING.views[view]}`, toolbar: <Bar clear={clear}>{filters}</Bar>, phone: "cards" as const,
    empty: text && data?.[view].length ? (
      <Empty title="Nothing you follow fits" action={<Button onClick={() => set({ q: null })}>{NO_FILTERS}</Button>} />
    ) : (
      <Empty title={FOLLOWING.none[view]} action={<Button onClick={() => void go(view === "orders" ? to.orders() : to.materials())}>{FOLLOWING.open[view]}</Button>}>{FOLLOWING.noneMeans[view]}</Empty>
    ),
    note: [FOLLOWING.means, data?.than && `${FOLLOWING.change}: the files of ${format.date(data.than.cutoff)}.`, between && MARKS.between, lacks && FOLLOWING.excel, marks[view]?.fault && MARKS.failed(marks[view].fault)].filter(Boolean).join(" "),
  };
  return (
    <DataPage
      title={FOLLOWING.title}
      strip={
        <Top
          title={FOLLOWING.title}
          views={
            <Views
              label="What I follow"
              value={view}
              onChange={(v) => set({ view: v === "orders" ? null : v })}
              tabs={(["orders", "materials"] as const).map((v) => ({ value: v, label: FOLLOWING.views[v], count: data ? still(v) : null }))}
            />
          }
          filters={filters}
          shows={[FOLLOWING.views[view], text && `“${text}”`].filter(Boolean).join(", ")}
          on={text ? 1 : 0}
          clear={clear}
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
          excel={{ onWrite: write, busy: excel.busy }}
          fault={excel.fault}
        />
      }
      table={
        <div className="nx-cards">
          {view === "orders" ? (
            <List key={view} {...shared} columns={phone ? columns.orders.map((c) => ({ ...c, pinned: false })) : columns.orders} rows={found.orders} rowKey={keyOf} leads={(r) => to.order(r.key)} noun={ORDERS} onOpen={(r) => void go(to.order(r.key))} />
          ) : (
            <List key={view} {...shared} columns={phone ? columns.materials.map((c) => ({ ...c, pinned: false })) : columns.materials} rows={found.materials} rowKey={keyOf} leads={leadsTo} noun={MATERIALS} onOpen={(r) => void go(leadsTo(r))} />
          )}
        </div>
      }
    />
  );
}
const keyOf = (r: { key: string }) => r.key;
/** One that no open order asks for stands in a view of its own. */
const leadsTo = ({ key, row }: Followed<FollowedMaterial>) => (row && !row.conditions.length ? to.idle(ofKey(key)) : to.material(ofKey(key)));

const Gone = () => <span className="nx-two"><Status tone="neutral">{FOLLOWING.gone}</Status><span className="hd-note nx-one" title={FOLLOWING.goneMeans}>{FOLLOWING.goneMeans}</span></span>;

/** What both lists say of the plan before and of the notes. `held`: whether there is a plan to compare with. */
function told<Row>(kind: MarkKind, format: Format, marks: Marks | null, held: boolean): { change: Column<Followed<Row>>; note: Column<Followed<Row>> } {
  const noteOf = (r: Followed<Row>) => marks?.noteOf(r.key);
  const said = (r: Followed<Row>) => (r.change ? changeSaid(kind, r.change, format) : held && r.row ? FOLLOWING.same : "");
  return {
    change: {
      id: "change", header: FOLLOWING.change, value: said, width: 238, filterable: false, sortable: false,
      cell: (r) => {
        const { change } = r;
        if (!change) return <span className="hd-muted">{said(r) || "—"}</span>;
        const [first, ...then] = changesSaid(kind, change, format);
        return <Two first={first!} then={then.join(" ")} />;
      },
    },
    note: {
      id: "note", header: FOLLOWING.note, value: (r) => noteOf(r)?.words, width: 170, filterable: false, sortable: false,
      cell: (r) => { const note = noteOf(r); return note ? <Two first={note.words} then={[`${note.by}, ${format.date(note.at)}`, note.count > 1 && NOTES.open(note.count)].filter(Boolean).join(", ")} /> : <span className="hd-muted">—</span>; },
    },
  };
}
function orderColumns(format: Format, cutoff: string, marks: Marks | null, held: boolean): Column<Followed<OrderRow>>[] {
  const { change, note } = told<OrderRow>("order", format, marks, held);
  return [
    { id: "ref", header: "SEC item, order", value: (r) => [r.row?.sec, r.key].filter(Boolean).join(" "), pinned: true, width: 150, filterable: false, cell: ({ key, row }) => <><strong>{row?.sec || key}</strong> <small>{row?.sec ? key : row ? NO_SEC : ""}</small></> },
    ...marksColumn(marks, (r: Followed<OrderRow>) => r.key, (r) => r.key),
    { id: "product", header: "Product", value: (r) => r.row?.product, width: 140, filterable: false, cell: ({ row }) => (row ? <Two first={row.product} then={row.soLine} /> : "—") },
    { id: "state", header: FOLLOWING.now, value: ({ row }) => (row ? STATE[row.status].label : FOLLOWING.gone), width: 176, cell: ({ row }) => (row ? <Status tone={STATE[row.status].tone}>{STATE[row.status].label}</Status> : <Gone />) },
    change,
    { id: "start", header: "Start", kind: "date", value: (r) => r.row?.start, width: 116, filterable: false, cell: ({ row }) => (row ? <Day day={row.start} from={cutoff} /> : "—") },
    { id: "ready", header: "Can start", kind: "date", value: (r) => r.row?.ready, width: 134, filterable: false, cell: ({ row }) => (!row ? "—" : row.why ? <span className="nx-why hd-note">— {NO_DAY(row.why)}</span> : <span className="nx-day">{format.date(row.ready)}</span>) },
    note,
  ];
}
function materialColumns(format: Format, marks: Marks | null, held: boolean): Column<Followed<FollowedMaterial>>[] {
  const { change, note } = told<FollowedMaterial>("material", format, marks, held);
  return [
    { id: "code", header: "Code", value: (r) => ofKey(r.key).code, pinned: true, width: 150, filterable: false, cell: (r) => <><strong>{ofKey(r.key).code}</strong> <small>{ofKey(r.key).uom}</small></> },
    ...marksColumn(marks, (r: Followed<FollowedMaterial>) => r.key, (r) => ofKey(r.key).code),
    { id: "name", header: "Description", value: (r) => r.row?.name, width: 170, filterable: false, cell: ({ row }) => (row ? <Two first={row.name} then={"category" in row ? row.category : IDLE.label} /> : "—") },
    { id: "state", header: FOLLOWING.now, value: ({ row }) => (row ? stateSaid("material", materialState(row)) : FOLLOWING.gone), width: 186, cell: ({ row }) => (row ? <Status tone={toneOf("material", materialState(row))}>{stateSaid("material", materialState(row))}</Status> : <Gone />) },
    change,
    { id: "onHand", header: "On Hand", kind: "number", value: (r) => r.row?.onHand, width: 90, filterable: false, cell: ({ row }) => (row?.onHand != null ? inList(row.onHand) : "—") },
    { id: "short", header: "Short from", kind: "date", value: (r) => (r.row && "shortFrom" in r.row ? r.row.shortFrom : null), width: 104, filterable: false, cell: ({ row }) => (row && "shortFrom" in row && row.shortFrom ? format.monthShort(row.shortFrom) : "—") },
    note,
  ];
}
