import { Badge, Button, DataAge, DataTable, Empty, Notice, PageBar, SearchInput, Select, SidePanel, Tabs, useHadi, useMedia, useToast, type Column } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { keyOf, materials, materialsExcel, type ApiError, type Condition, type Data, type MaterialRow } from "../api";
import { useAct, useLoad, useTable, useTyped } from "../hooks";
import { figureWidth } from "../letters";
import { inList } from "../quantity";
import { finder } from "../search";
import { useWholeColumns } from "../whole";
import { ACTION, HANGS, MATERIALS, TABS } from "../words";
import { MaterialPanel } from "./MaterialPanel";

const MONTHS = [3, 6, 9, 12];
/** What the table calls a cell with nothing in it. */
const NONE = "\0";

interface Props {
  plan: Data;
  mayPublish: boolean;
  onStop: (e: ApiError) => void;
}

export function MaterialsView({ plan, mayPublish, onStop }: Props) {
  const { format } = useHadi();
  const toast = useToast();
  const [at, setAt] = useSearchParams();
  const go = useNavigate();
  const { state } = useLocation();
  const { busy: writing, fault, act } = useAct(onStop);
  const [table, setTable] = useTable("materials", plan.revision);
  const phone = useMedia("(max-width: 640px)");
  const narrow = useMedia("(max-width: 389px)");
  const [figure] = useState(figureWidth);
  const list = useRef<HTMLDivElement>(null);
  useWholeColumns(list);
  const tab = TABS.find((t) => t.id === at.get("view")) ?? TABS[0]!;
  const view = tab.id;
  const months = MONTHS.find((m) => String(m) === at.get("months")) ?? plan.defaultMonths;
  const text = at.get("q") ?? "";
  const category = at.get("category") ?? "";
  const todo = at.get("do") ?? "";
  const open = at.get("open");

  const active = plan.published.find((b) => b.inUse);
  const { data, error, busy, again } = useLoad(active ? `${plan.revision} ${months}` : null, () => materials(plan.revision, months), onStop);

  /** The address holds everything that is chosen, so a page can be sent to someone. A material that is opened is a step, and Back closes it. */
  const set = (change: Record<string, string | null>, opens = false) =>
    setAt(
      (old) => {
        const next = new URLSearchParams(old);
        for (const [k, v] of Object.entries(change)) if (v) next.set(k, v); else next.delete(k);
        return next;
      },
      { replace: !opens, state: { opens: opens || (state?.opens && "open" in change && Object.keys(change).length === 1 && change.open !== null) } },
    );
  const close = () => (state?.opens ? void go(-1) : set({ open: null }));
  const [typed, type] = useTyped(text, (q) => set({ q }));

  const found = useMemo(() => {
    const fits = finder(text);
    return (data?.rows ?? []).filter((r) => (!category || r.category === category) && (!todo || r.actions.some((a) => a.kind === todo)) && fits(r));
  }, [data, text, category, todo]);
  const has = (r: MaterialRow, of: Condition[]) => r.conditions.some((c) => of.includes(c));
  const rows = useMemo(() => found.filter((r) => has(r, tab.of)), [found, tab]);
  // The one of the address stands in the list also when this plan does not have it: a filter that is on is seen.
  const categories = useMemo(() => [...new Set([...(data?.rows.map((r) => r.category) ?? []), ...(category ? [category] : [])])].sort(), [data, category]);
  const columns = useMemo(() => columnsOf(data?.months ?? [], format.monthShort, todo, phone, narrow, figure), [data?.months, format, todo, phone, narrow, figure]);

  if (!active)
    return (
      <DataPage
        title="Materials"
        table={
          <div className="nx-scroll">
            <Empty title="No plan yet" action={mayPublish && <Link className="hd-btn hd-btn-main" to="/data">Upload the Odoo files</Link>}>
              {mayPublish ? "Nexus works out what runs short from four files of Odoo." : "What runs short shows here when a plan is published."}
            </Empty>
          </div>
        }
      />
    );

  const todos = Object.entries(ACTION).map(([value, a]) => ({ value, label: a.label }));
  const shown = [
    tab.label,
    todo && todos.find((t) => t.value === todo)?.label.toLowerCase(),
    category && `category ${category}`,
    text && `“${text}”`,
  ].filter(Boolean).join(", ");
  /** The ticks in the heads of the table, in words: the Excel file says which rows it holds. */
  const ticks = Object.entries(table.filters)
    .filter(([, of]) => of.length)
    .map(([id, of]) => `${columns.find((c) => c.id === id)?.header ?? id}: ${of.map((v) => (/^\d{4}-\d\d-\d\d$/.test(v) ? format.monthShort(v) : v === NONE ? "—" : v)).join(" or ")}`);
  const opened = open && data?.rows.find((r) => keyOf(r) === open);
  const excel = (list: MaterialRow[]) => {
    if (writing) return;
    if (!list.length) return toast("No material is on the page, so there is nothing to write.");
    void act(
      () => materialsExcel(data?.revision ?? 0, months, list.map((r) => r.n), [shown, ...ticks].join(", ")),
      () => toast(`${format.count(list.length, MATERIALS)} written to Excel.`),
    );
  };

  return (
    <DataPage
      title="Materials"
      strip={
        <>
          <PageBar
            label="Materials: views and filters"
            views={
              <Tabs
                label="Materials by what they need"
                value={view}
                onChange={(v) => set({ view: v === "short" ? null : v, open: null })}
                tabs={TABS.map((t) => ({ value: t.id, label: t.label, count: data ? found.filter((r) => has(r, t.of)).length : undefined }))}
              />
            }
            on={(category ? 1 : 0) + (todo ? 1 : 0) + (text ? 1 : 0) + (months === plan.defaultMonths ? 0 : 1)}
            filters={
              <>
                <SearchInput label="Search the materials" placeholder="Code or name" value={typed} onChange={type} />
                <Select className="nx-pick" aria-label="What to do" placeholder="All actions" value={todo} onChange={(e) => set({ do: e.target.value })} options={todos} />
                <Select className="nx-pick" aria-label="Category" placeholder="All categories" value={category} onChange={(e) => set({ category: e.target.value })} options={categories.map((c) => ({ value: c, label: c }))} />
                <Select className="nx-pick" aria-label="Period" value={String(months)} onChange={(e) => set({ months: Number(e.target.value) === plan.defaultMonths ? null : e.target.value })} options={MONTHS.map((m) => ({ value: String(m), label: `${m} months` }))} />
              </>
            }
            actions={<DataAge date={active.cutoff} today={plan.today} staleAfter={plan.staleAfter} action={mayPublish && <Link to="/data" title="Upload new files">Upload</Link>} />}
          />
          {fault && <Notice tone="danger">{fault}</Notice>}
        </>
      }
      table={
        <div ref={list} className="nx-list">
          <DataTable
            key={view}
            fill
            label={`Materials: ${tab.label}`}
            name="materials"
            state={table}
            onState={setTable}
            columns={columns}
            rows={rows}
            rowKey={keyOf}
            noun={MATERIALS}
            loading={busy}
            error={error && !busy ? { title: "The materials could not be read", body: error.message, onRetry: again } : undefined}
            empty={
              !text && !category && !todo ? (
                <Empty title={tab.none(months)}>{view === "short" && "See also what waits for a delivery."}</Empty>
              ) : (
                <Empty title="No material fits" action={<Button onClick={() => set({ q: null, category: null, do: null, view: "all" })}>Show all materials</Button>} />
              )
            }
            onOpen={(r) => set({ open: keyOf(r) }, !open)}
            onExport={rows.length ? excel : undefined}
            busy={writing}
            openKey={open}
            note={tab.means}
          />
        </div>
      }
      panel={
        open && data && !busy && !error && (
          opened ? (
            <MaterialPanel key={`${data.revision} ${open}`} n={opened.n} months={months} revision={data.revision} onStop={onStop} onClose={close} />
          ) : (
            <SidePanel title={open.split("|")[0]} onClose={close} panelKey={open}>
              <p>{open.split("|")[0]} is not in the plan in use. No open order asks for it.</p>
            </SidePanel>
          )
        )
      }
    />
  );
}

/** Six months stand in sight on a screen of 1440 beside a scroll bar of Windows, also with seven figures below zero in each: the last one stands at the edge and has less room. On a phone the month and what to do come right after the code. */
function columnsOf(months: string[], month: (iso: string) => string, todo: string, phone: boolean, narrow: boolean, figure: number): Column<MaterialRow>[] {
  const code: Column<MaterialRow> = { id: "code", header: "Material", value: (r) => r.code, cell: (r) => <strong>{r.code}</strong>, width: narrow ? 96 : phone ? 126 : 156, pinned: true, filterable: false };
  const name: Column<MaterialRow> = { id: "name", header: "Description", value: (r) => r.name, cell: (r) => <span className="nx-one" title={r.name}>{r.name}</span>, width: phone ? 130 : 113, filterable: false };
  const short: Column<MaterialRow> = { id: "short", header: phone ? "Short" : "Short from", kind: "date", value: (r) => r.shortFrom, cell: (r) => (r.shortFrom ? month(r.shortFrom) : ""), width: phone ? 80 : 108 };
  const act: Column<MaterialRow> = {
    id: "do",
    header: "What to do",
    value: (r) => r.actions.map((a) => ACTION[a.kind].label).join(", "),
    cell: (r) => <Actions of={r.actions} first={todo} />,
    width: phone ? 184 : Math.max(190, Math.round(figure * 2.8)),
    filterable: false,
    sortable: false,
  };
  return [
    code,
    ...(phone ? [short, act, name] : [name, short, act]),
    { id: "waiting", header: "Waiting", kind: "number", value: (r) => r.waiting, width: 90 },
    { id: "uom", header: "Unit", value: (r) => r.uom, width: 69, filterable: false, sortable: false },
    { id: "opening", header: "Usable", kind: "number", value: (r) => r.opening, cell: (r) => inList(r.opening), width: figure + 17, filterable: false },
    ...months.map((m, i): Column<MaterialRow> => ({
      id: `m${i}`,
      header: month(m),
      group: "Balance at the end of the month",
      kind: "number",
      value: (r) => r.balances[i],
      cell: (r) =>
        r.hangs[i] ? (
          <span className="nx-two" title={HANGS.means}><span>{inList(r.balances[i])}</span><small className="hd-note">{HANGS.short}</small></span>
        ) : (
          <span data-tone={(r.balances[i] ?? 0) < 0 ? "danger" : undefined}>{inList(r.balances[i])}</span>
        ),
      width: figure + (i === months.length - 1 ? 26 : 20),
      filterable: false,
    })),
  ];
}

/** One in full and the count of the others: a second one that is cut off looks as if it were not there. */
function Actions({ of, first }: { of: MaterialRow["actions"]; first: string }) {
  const [a, ...rest] = [...of].sort((x, y) => Number(y.kind === first) - Number(x.kind === first));
  if (!a) return null;
  return (
    <span className="nx-actions">
      <Badge tone={ACTION[a.kind].tone}>
        {ACTION[a.kind].label}
        {a.qty !== null ? ` ${inList(a.qty)}` : ""}
      </Badge>
      {rest.length > 0 && <span className="nx-more" title={rest.map((r) => ACTION[r.kind].label).join(", ")}>+{rest.length}</span>}
    </span>
  );
}
