import { Button, Empty, Facts, SearchInput, Select, SidePanel, Status, useHadi, useMedia, type Column, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useMemo, type ReactNode } from "react";
import { to } from "../addresses";
import { idleMaterials, keyOf, materials, materialsExcel, type ActionKind, type Condition, type IdleMaterial, type MaterialRow } from "../api/materials";
import { useAnswer, useList, useTable, useView } from "../hooks";
import { Bar, Code, CopyButton, Excluded, ExcludedStory, List, Period, To, Top, Views, monthsOf, useExcel, type PageProps } from "../parts";
import { inList, quantity } from "../quantity";
import { finder } from "../search";
import { shown, ticked } from "../table";
import { EXCLUDED, HANGS, MATERIALS, NO_FILTERS, TABS } from "../words";
import { DO, IDLE, LATE, OLDER, PRESS } from "../words/materials";
import { MaterialPanel, partOf } from "./MaterialPanel";

export function MaterialsView({ plan, active, user, onStop }: PageProps) {
  const { format } = useHadi();
  const { get, set, typed, type, open, part, show, close } = useView();
  const excel = useExcel(onStop);
  const phone = useMedia("(max-width: 640px)");
  const narrow = useMedia("(max-width: 389px)");
  const idle = get("view") === "idle";
  const tab = TABS.find((t) => t.id === get("view")) ?? TABS[0]!;
  const view = idle ? "idle" : tab.id;
  const months = monthsOf(get("months"), plan);
  const text = get("q");
  const category = idle ? "" : get("category");
  const todo = idle ? "" : get("do");
  const list = useList("materials", plan.revision, view);
  const [idleTable, setIdleTable] = useTable("idle", plan.revision);

  const answer = useAnswer(`${plan.revision} ${months}`, () => materials(plan.revision, months), onStop);
  const nobody = useAnswer(`${plan.revision} ${text}`, () => idleMaterials(text, plan.revision), onStop);
  const { data, error, busy } = answer;

  const found = useMemo(() => {
    const fits = finder(text);
    // “Verify Supply” is about two totals that differ. What cannot be read stands in its own view, To check.
    const asks = (r: MaterialRow) => r.actions.some((a) => a.kind === todo) && (todo !== "check" || r.disputed);
    return (data?.rows ?? []).filter((r) => (!category || r.category === category) && (!todo || asks(r)) && fits(r));
  }, [data, text, category, todo]);
  const has = (r: MaterialRow, of: Condition[]) => r.conditions.some((c) => of.includes(c));
  const rows = useMemo(() => found.filter((r) => has(r, tab.of)), [found, tab]);
  // The one of the address stands in the list also when this plan does not have it: a filter that is on is seen.
  const categories = useMemo(() => [...new Set([...(data?.rows.map((r) => r.category) ?? []), ...(category ? [category] : [])])].sort(), [data, category]);
  const columns = useMemo(
    () => columnsOf({ months: data?.months ?? [], format, phone, narrow, onOpen: (r, at) => show(keyOf(r), at) }),
    // `show` is another one each time and always does the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data?.months, format, phone, narrow],
  );

  const todos = Object.entries(DO).map(([value, a]) => ({ value, label: a.label }));
  const words = [tab.label, todo && DO[todo as ActionKind]?.label, category && `Category ${category}`, text && `“${text}”`].filter(Boolean).join(", ");
  const opened = open && data?.rows.find((r) => keyOf(r) === open);
  const unasked = open && nobody.data?.rows.find((r) => keyOf(r) === open);
  const write = () => {
    const seen = shown(rows, columns, list.state).rows;
    excel.write(seen.length, MATERIALS, () => materialsExcel(plan.revision, months, seen.map((r) => r.n), [words, ...ticked(columns, list.state, format.monthShort)].join(", ")));
  };

  const filters = (
    <>
      <SearchInput label="Search the materials" placeholder="Code, name, category" value={typed} onChange={type} />
      {!idle && (
        <>
          <Select className="nx-pick" aria-label="Action" placeholder="All actions" value={todo} onChange={(e) => set({ do: e.target.value })} options={todos} />
          <Select className="nx-pick" aria-label="Category" placeholder="All categories" value={category} onChange={(e) => set({ category: e.target.value })} options={categories.map((c) => ({ value: c, label: c }))} />
          <Period months={months} plan={plan} onChange={(m) => set({ months: m })} />
        </>
      )}
    </>
  );
  const first = data?.months[0];
  const shared = { mayPublish: user.mayPublish, toolbar: <Bar>{filters}</Bar>, noun: MATERIALS, openKey: open };
  return (
    <DataPage
      title="Material Explorer"
      strip={
        <Top
          title="Material Explorer"
          views={
            <Views
              label="Materials by what they need"
              value={view}
              onChange={(v) => set({ view: v === "short" ? null : v, open: null, part: null })}
              tabs={[
                ...TABS.map((t) => ({ value: t.id, label: t.label, count: data ? found.filter((r) => has(r, t.of)).length : null })),
                { value: "idle", label: IDLE.label, count: nobody.data && !nobody.old ? nobody.data.total : nobody.busy ? null : undefined },
              ]}
            />
          }
          on={(category ? 1 : 0) + (todo ? 1 : 0) + (text ? 1 : 0) + (idle || months === plan.defaultMonths ? 0 : 1)}
          filters={filters}
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
          excel={idle ? undefined : { onWrite: write, busy: excel.busy }}
          fault={excel.fault}
        />
      }
      table={
        <div className="nx-tight">
          {idle ? (
            <List
              key={view}
              {...shared}
              list={{ name: "idle", state: idleTable, onState: setIdleTable, spot: list.spot }}
              answer={nobody}
              failed="What is in stock could not be read"
              label={`Material Explorer: ${IDLE.label}`}
              columns={idleColumns(phone, narrow, (r) => show(keyOf(r)))}
              rows={nobody.data?.rows ?? []}
              rowKey={keyOf}
              empty={text ? <Empty title="No material fits" action={<Button onClick={() => set({ q: null })}>{NO_FILTERS}</Button>} /> : IDLE.none}
              note={nobody.data && nobody.data.total > nobody.data.rows.length ? `${IDLE.means} The first ${nobody.data.rows.length} of ${format.number(nobody.data.total)}, by code: search for the others.` : IDLE.means}
            />
          ) : (
            <List
              key={view}
              {...shared}
              list={list}
              answer={answer}
              failed="The materials could not be read"
              label={`Material Explorer: ${tab.label}`}
              columns={columns}
              rows={rows}
              rowKey={keyOf}
              empty={
                !text && !category && !todo ? (
                  <Empty title={tab.none(months)}>{view === "short" && "See also what waits for a delivery."}</Empty>
                ) : (
                  <Empty title="No material fits" action={<Button onClick={() => set({ q: null, category: null, do: null, view: "all" })}>{NO_FILTERS}</Button>} />
                )
              }
              note={
                <>
                  {tab.means} {PRESS}
                  {rows.some((r) => r.older) && <span className="nx-old nx-legend">under Demand: {OLDER(format.month(first))}</span>}
                  {rows.some((r) => r.credit) && <> <span className="nx-old nx-legend">under Incoming: {LATE}</span></>}
                </>
              }
            />
          )}
        </div>
      }
      panel={
        open &&
        (unasked && !opened ? (
          <Unasked of={unasked} mayPublish={user.mayPublish} onClose={close} />
        ) : data && !busy && !error ? (
          opened ? (
            <MaterialPanel key={`${data.revision} ${open}`} n={opened.n} months={months} revision={data.revision} at={partOf(part)} mayPublish={user.mayPublish} onStop={onStop} onClose={close} />
          ) : nobody.busy ? null : (
            <SidePanel title={open.split("|")[0]} onClose={close} panelKey={open}>
              <p>{open.split("|")[0]} is not in the plan in use. No open order asks for it.</p>
            </SidePanel>
          )
        ) : null)
      }
    />
  );
}

/** Nothing was worked out for it, so there is nothing more to say than what the files do. */
function Unasked({ of: m, mayPublish, onClose }: { of: IdleMaterial; mayPublish: boolean; onClose: () => void }) {
  return (
    <SidePanel title={m.code} sub={<Code>{m.name}</Code>} onClose={onClose} panelKey={keyOf(m)}>
      <Status tone="neutral">{IDLE.label}</Status>
      <p>{IDLE.means}</p>
      <Facts items={[{ label: `On hand, in ${m.uom}`, value: quantity(m.onHand) }, { label: "On quality hold", value: quantity(m.held) }]} />
      {m.excluded ? <ExcludedStory code={m.code} /> : mayPublish && <p><To href={to.exclude(m)}>{EXCLUDED.exclude}</To></p>}
    </SidePanel>
  );
}

interface Layout {
  months: string[];
  format: Format;
  phone: boolean;
  narrow: boolean;
  onOpen: (r: MaterialRow, at?: string) => void;
}
/** The code opens the material, and beside it, or under a long one, it can be copied. */
const codeColumn = <T extends { code: string }>(phone: boolean, narrow: boolean, onOpen: (r: T) => void): Column<T> => ({
  id: "code",
  header: "Code",
  value: (r) => r.code,
  cell: (r) => (
    <span className="nx-both">
      <button type="button" className="hd-open" onClick={() => onOpen(r)}><strong>{r.code}</strong></button>
      <CopyButton>{r.code}</CopyButton>
    </span>
  ),
  width: narrow ? 96 : phone ? 126 : 128,
  pinned: true,
  filterable: false,
});
const nameColumn = <T extends { name: string }>(phone: boolean, under: (r: T) => ReactNode): Column<T> => ({
  id: "name",
  header: "Description",
  value: (r) => r.name,
  cell: (r) => (
    <span className="nx-two">
      <span className="nx-one nx-name" title={r.name}><Code>{r.name}</Code></span>
      <span className="hd-note">{under(r)}</span>
    </span>
  ),
  width: 141,
  pinned: !phone, // two of them would leave no room there
  filterable: false,
});

/**
 * Page 17: two columns that stand still, what there is, and three for each month. With the menu open on a screen of 1440
 * they and three whole months are in sight, also with seven figures below zero, and 40 stay free. In the letters of the
 * system, which are wider, “9,999,999” is 67 wide and “−9,999,999”, which is bold, 84: beside them stand 8 of the cell. Each head names its month itself, so
 * that it is known also when the list has moved, in the choice of columns and to who hears it.
 */
function columnsOf({ months, format, phone, narrow, onOpen }: Layout): Column<MaterialRow>[] {
  const month = format.monthShort;
  const short: Column<MaterialRow> = { id: "short", header: phone ? "Short" : "Short from", kind: "date", value: (r) => r.shortFrom, cell: (r) => (r.shortFrom ? month(r.shortFrom) : ""), width: phone ? 80 : 100, hidden: !phone };
  const name = nameColumn<MaterialRow>(phone, (r) => (r.conditions.includes("excluded") ? <>{r.uom}, <Excluded /></> : r.first ? `${r.uom}, needed ${format.date(r.first)}` : r.uom));
  const plain = { kind: "number", filterable: false } as const;
  return [
    codeColumn(phone, narrow, onOpen),
    ...(phone ? [short, name] : [name, short]),
    { id: "waiting", header: "Affected orders", kind: "number", value: (r) => r.waiting, width: 84, hidden: true },
    { id: "uom", header: "Unit", value: (r) => r.uom, width: 60, filterable: false, sortable: false, hidden: true },
    { ...plain, id: "onHand", header: "On Hand", value: (r) => r.onHand, cell: (r) => inList(r.onHand), width: 75 },
    { ...plain, id: "held", header: "QC Hold", value: (r) => r.held, cell: (r) => inList(r.held), width: 75 },
    { ...plain, id: "opening", header: "Usable", value: (r) => r.opening, cell: (r) => inList(r.opening), width: 75, hidden: true },
    ...months.flatMap((m, i): Column<MaterialRow>[] => {
      // The month stays one word: its head breaks before it.
      const of = `${month(m)}\u00a0${m.slice(0, 4)}`;
      const last = i === months.length - 1;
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
          width: i ? 75 : 77,
        },
        { ...plain, id: `i${i}`, header: `Incoming ${of}`, value: (r) => r.incoming[i], cell: (r) => (
            <Figure of={r.incoming[i]} onOpen={() => onOpen(r, `incoming:${m}`)}>
              {i === 0 && !!r.credit && <span className="nx-old"><span className="hd-sr">, {inList(r.credit)} {LATE}</span><span aria-hidden>{inList(r.credit)}</span></span>}
            </Figure>
          ), width: 75 },
        {
          ...plain,
          id: `b${i}`,
          header: `Balance ${of}`,
          value: (r) => r.balances[i],
          cell: (r) => (
            <Figure of={r.balances[i]} onOpen={() => onOpen(r, `balance:${m}`)} title={r.hangs[i] ? HANGS.means : undefined}>
              {r.hangs[i] && <small className="hd-note">{HANGS.short}</small>}
            </Figure>
          ),
          width: last ? 104 : 92,
        },
      ];
    }),
  ];
}
const idleColumns = (phone: boolean, narrow: boolean, onOpen: (r: IdleMaterial) => void): Column<IdleMaterial>[] => [
  codeColumn(phone, narrow, onOpen),
  { ...nameColumn<IdleMaterial>(phone, (r) => <>{r.uom}{r.excluded && <>, <Excluded /></>}</>), width: phone ? 160 : 420 },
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
