import { Badge, Button, DataTable, Empty, Notice, PageBar, SearchInput, Select, SidePanel, Tabs, useHadi, useMedia, useToast, type Column } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useMemo, useRef } from "react";
import type { ApiError } from "../api/call";
import type { Data } from "../api/data";
import { keyOf, materials, materialsExcel, type Condition, type MaterialRow } from "../api/materials";
import { useAct, useLoad, useTable, useTyped, useView } from "../hooks";
import { Age, NoPlan, Period, monthsOf } from "../parts";
import { inList } from "../quantity";
import { finder } from "../search";
import { ticked } from "../table";
import { useWholeColumns } from "../whole";
import { ACTION, HANGS, MATERIALS, TABS } from "../words";
import { MaterialPanel } from "./MaterialPanel";

interface Props {
  plan: Data;
  mayPublish: boolean;
  onStop: (e: ApiError) => void;
}

export function MaterialsView({ plan, mayPublish, onStop }: Props) {
  const { format } = useHadi();
  const toast = useToast();
  const { get, set, open, show, close } = useView();
  const { busy: writing, fault, act } = useAct(onStop);
  const [table, setTable] = useTable("materials", plan.revision);
  const phone = useMedia("(max-width: 640px)");
  const narrow = useMedia("(max-width: 389px)");
  const list = useRef<HTMLDivElement>(null);
  useWholeColumns(list);
  const tab = TABS.find((t) => t.id === get("view")) ?? TABS[0]!;
  const view = tab.id;
  const months = monthsOf(get("months"), plan);
  const text = get("q");
  const category = get("category");
  const todo = get("do");

  const active = plan.published.find((b) => b.inUse);
  const { data, error, busy, again } = useLoad(active ? `${plan.revision} ${months}` : null, () => materials(plan.revision, months), onStop);

  const [typed, type] = useTyped(text, (q) => set({ q }));

  const found = useMemo(() => {
    const fits = finder(text);
    return (data?.rows ?? []).filter((r) => (!category || r.category === category) && (!todo || r.actions.some((a) => a.kind === todo)) && fits(r));
  }, [data, text, category, todo]);
  const has = (r: MaterialRow, of: Condition[]) => r.conditions.some((c) => of.includes(c));
  const rows = useMemo(() => found.filter((r) => has(r, tab.of)), [found, tab]);
  // The one of the address stands in the list also when this plan does not have it: a filter that is on is seen.
  const categories = useMemo(() => [...new Set([...(data?.rows.map((r) => r.category) ?? []), ...(category ? [category] : [])])].sort(), [data, category]);
  const columns = useMemo(() => columnsOf(data?.months ?? [], format.monthShort, todo, phone, narrow), [data?.months, format, todo, phone, narrow]);

  if (!active)
    return (
      <DataPage
        title="Materials"
        table={<NoPlan mayPublish={mayPublish} may="Nexus works out what runs short from four files of Odoo." reads="What runs short shows here when a plan is published." />}
      />
    );

  const todos = Object.entries(ACTION).map(([value, a]) => ({ value, label: a.label }));
  const shown = [
    tab.label,
    todo && todos.find((t) => t.value === todo)?.label.toLowerCase(),
    category && `category ${category}`,
    text && `“${text}”`,
  ].filter(Boolean).join(", ");
  const opened = open && data?.rows.find((r) => keyOf(r) === open);
  const excel = (list: MaterialRow[]) => {
    if (writing) return;
    if (!list.length) return toast("No material is on the page, so there is nothing to write.");
    void act(
      () => materialsExcel(data?.revision ?? 0, months, list.map((r) => r.n), [shown, ...ticked(columns, table, format.monthShort)].join(", ")),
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
                <Period months={months} plan={plan} onChange={(m) => set({ months: m })} />
              </>
            }
            actions={<Age plan={plan} active={active} mayPublish={mayPublish} />}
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
            onOpen={(r) => show(keyOf(r))}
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

/** Six months stand in sight on a screen of 1440, also with seven figures below zero in each: the last one stands at the edge and has less room. On a phone the month and what to do come right after the code. */
function columnsOf(months: string[], month: (iso: string) => string, todo: string, phone: boolean, narrow: boolean): Column<MaterialRow>[] {
  const code: Column<MaterialRow> = { id: "code", header: "Material", value: (r) => r.code, cell: (r) => <strong>{r.code}</strong>, width: narrow ? 96 : phone ? 126 : 156, pinned: true, filterable: false };
  const name: Column<MaterialRow> = { id: "name", header: "Description", value: (r) => r.name, cell: (r) => <span className="nx-one" title={r.name}>{r.name}</span>, width: 130, filterable: false };
  const short: Column<MaterialRow> = { id: "short", header: phone ? "Short" : "Short from", kind: "date", value: (r) => r.shortFrom, cell: (r) => (r.shortFrom ? month(r.shortFrom) : ""), width: phone ? 80 : 100 };
  const act: Column<MaterialRow> = {
    id: "do",
    header: "What to do",
    value: (r) => r.actions.map((a) => ACTION[a.kind].label).join(", "),
    cell: (r) => <Actions of={r.actions} first={todo} />,
    width: phone ? 184 : 190,
    filterable: false,
    sortable: false,
  };
  return [
    code,
    ...(phone ? [short, act, name] : [name, short, act]),
    { id: "waiting", header: "Waiting", kind: "number", value: (r) => r.waiting, width: 84 },
    { id: "uom", header: "Unit", value: (r) => r.uom, width: 66, filterable: false, sortable: false },
    { id: "opening", header: "Usable", kind: "number", value: (r) => r.opening, cell: (r) => inList(r.opening), width: 86, filterable: false },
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
      width: i === months.length - 1 ? 95 : 89,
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
