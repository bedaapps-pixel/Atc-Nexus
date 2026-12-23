import { Badge, Button, DataAge, DataTable, Empty, Notice, PageBar, SearchInput, Select, SidePanel, Tabs, useHadi, useToast, type Column } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router";
import { keyOf, materials, materialsExcel, type ApiError, type Condition, type Data, type MaterialRow } from "../api";
import { useAct, useLoad } from "../hooks";
import { inList } from "../quantity";
import { finder } from "../search";
import { ACTION, MATERIALS, TABS } from "../words";
import { MaterialPanel } from "./MaterialPanel";

const MONTHS = [3, 6, 9, 12];

interface Props {
  plan: Data;
  onStop: (e: ApiError) => void;
}

export function MaterialsView({ plan, onStop }: Props) {
  const { format } = useHadi();
  const toast = useToast();
  const [at, setAt] = useSearchParams();
  const { fault, act } = useAct(onStop);
  const tab = TABS.find((t) => t.id === at.get("view")) ?? TABS[0]!;
  const view = tab.id;
  const months = MONTHS.find((m) => String(m) === at.get("months")) ?? plan.defaultMonths;
  const text = at.get("q") ?? "";
  const category = at.get("category") ?? "";
  const todo = at.get("do") ?? "";
  const open = at.get("open");

  const active = plan.published.find((b) => b.inUse);
  const { data, error, busy, again } = useLoad(active ? `${plan.revision} ${months}` : null, () => materials(plan.revision, months), onStop);

  /** The address holds everything that is chosen, so a page can be sent to someone, and Back goes one step back. */
  const set = (change: Record<string, string | null>, step = false) =>
    setAt(
      (old) => {
        const next = new URLSearchParams(old);
        for (const [k, v] of Object.entries(change)) if (v) next.set(k, v); else next.delete(k);
        return next;
      },
      { replace: !step },
    );

  const found = useMemo(() => {
    const fits = finder(text);
    return (data?.rows ?? []).filter((r) => (!category || r.category === category) && (!todo || r.actions.some((a) => a.kind === todo)) && fits(r));
  }, [data, text, category, todo]);
  const has = (r: MaterialRow, of: Condition[]) => r.conditions.some((c) => of.includes(c));
  const rows = useMemo(() => found.filter((r) => has(r, tab.of)), [found, tab]);
  const categories = useMemo(() => [...new Set(data?.rows.map((r) => r.category))].sort(), [data]);
  const columns = useMemo(() => columnsOf(data?.months ?? [], format.monthShort), [data?.months, format]);

  if (!active)
    return (
      <DataPage
        title="Materials"
        table={
          <Empty title="No plan yet" action={<Link className="hd-btn hd-btn-main" to="/data">Upload the Odoo files</Link>}>
            Nexus works out what runs short from four files of Odoo.
          </Empty>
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
  const opened = open && data?.rows.find((r) => keyOf(r) === open);
  const excel = (list: MaterialRow[]) =>
    void act(
      () => materialsExcel(data?.revision ?? 0, months, list.map((r) => r.n), shown + (list.length < rows.length ? ", filtered by column" : "")),
      () => toast(`${format.count(list.length, MATERIALS)} written to Excel.`),
    );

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
                <SearchInput label="Search the materials" placeholder="Code or name" value={text} onChange={(q) => set({ q })} />
                <Select className="nx-pick" aria-label="What to do" placeholder="All actions" value={todo} onChange={(e) => set({ do: e.target.value })} options={todos} />
                <Select className="nx-pick" aria-label="Category" placeholder="All categories" value={category} onChange={(e) => set({ category: e.target.value })} options={categories.map((c) => ({ value: c, label: c }))} />
                <Select className="nx-pick" aria-label="Period" value={String(months)} onChange={(e) => set({ months: Number(e.target.value) === plan.defaultMonths ? null : e.target.value })} options={MONTHS.map((m) => ({ value: String(m), label: `${m} months` }))} />
              </>
            }
            actions={
              <>
                <DataAge date={active.cutoff} today={plan.today} staleAfter={plan.staleAfter} />
              </>
            }
          />
          {fault && <Notice tone="danger">{fault}</Notice>}
        </>
      }
      table={
        <DataTable
          key={view}
          fill
          label={`Materials: ${tab.label}`}
          name="materials"
          columns={columns}
          rows={rows}
          rowKey={keyOf}
          noun={MATERIALS}
          loading={busy}
          error={error && !busy ? { title: "The materials could not be read", body: error.message, onRetry: again } : undefined}
          empty={
            data && data.rows.length > 0 && view === "short" && !text && !category && !todo ? (
              <Empty title={`Nothing runs short in ${months} months`}>See also what waits for a delivery.</Empty>
            ) : (
              <Empty title="No material fits" action={<Button onClick={() => set({ q: null, category: null, do: null, view: "all" })}>Show all materials</Button>} />
            )
          }
          onOpen={(r) => set({ open: keyOf(r) }, !open)}
          onExport={rows.length ? excel : undefined}
          openKey={open}
          note={tab.means ?? "As it opens: what runs short first, then what the most orders wait for."}
        />
      }
      panel={
        open && data && !busy && !error && (
          opened ? (
            <MaterialPanel key={`${data.revision} ${open}`} n={opened.n} months={months} revision={data.revision} onStop={onStop} onClose={() => set({ open: null })} />
          ) : (
            <SidePanel title={open.split("|")[0]} onClose={() => set({ open: null })} panelKey={open}>
              <p>{open.split("|")[0]} is not in the plan in use. No open order asks for it.</p>
            </SidePanel>
          )
        )
      }
    />
  );
}

function columnsOf(months: string[], month: (iso: string) => string): Column<MaterialRow>[] {
  return [
    { id: "code", header: "Material", value: (r) => r.code, cell: (r) => <strong>{r.code}</strong>, width: 180, pinned: true, filterable: false },
    { id: "name", header: "Description", value: (r) => r.name, width: 200, filterable: false },
    { id: "short", header: "Short from", kind: "date", value: (r) => r.shortFrom, cell: (r) => (r.shortFrom ? month(r.shortFrom) : ""), width: 110 },
    {
      id: "do",
      header: "What to do",
      value: (r) => r.actions.map((a) => ACTION[a.kind].label).join(", "),
      cell: (r) => (
        <span className="nx-actions">
          {r.actions.map((a) => (
            <Badge key={a.kind} tone={ACTION[a.kind].tone}>
              {ACTION[a.kind].label}
              {a.qty !== null ? ` ${inList(a.qty)}` : ""}
            </Badge>
          ))}
        </span>
      ),
      width: 250,
      filterable: false,
      sortable: false,
    },
    { id: "waiting", header: "Orders", kind: "number", value: (r) => r.waiting, width: 90 },
    { id: "uom", header: "Unit", value: (r) => r.uom, width: 60, filterable: false, sortable: false },
    { id: "opening", header: "Usable now", kind: "number", value: (r) => r.opening, cell: (r) => inList(r.opening), width: 125, filterable: false },
    ...months.map((m, i): Column<MaterialRow> => ({
      id: `m${i}`,
      header: month(m),
      group: "Balance at the end of the month",
      kind: "number",
      value: (r) => r.balances[i],
      cell: (r) => <span data-tone={(r.balances[i] ?? 0) < 0 ? "danger" : undefined}>{inList(r.balances[i])}</span>,
      width: 95,
      filterable: false,
    })),
  ];
}
