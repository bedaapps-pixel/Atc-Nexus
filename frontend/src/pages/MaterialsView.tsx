import { FileSpreadsheet } from "lucide-react";
import { Badge, Button, DataAge, DataTable, Empty, Notice, PageBar, SearchInput, Select, Tabs, useHadi, useToast, type Column } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { materialsExcel, type ApiError, type Condition, type Data, type MaterialRow, type Materials } from "../api";
import { useLoad } from "../hooks";
import { inList, quantity } from "../quantity";
import { ACTION, CONDITION, MATERIALS } from "../words";
import { MaterialPanel } from "./MaterialPanel";

const VIEWS = ["short", "risk", "check", "all"] as const;
type View = (typeof VIEWS)[number];
const MONTHS = [3, 6, 9, 12];
/** Files are loaded twice a week, so more than four days is late (the owner, 23 December 2026). */
export const STALE_AFTER = 4;

interface Props {
  plan: Data;
  onStop: (e: ApiError) => void;
  onStale: () => void;
}

export function MaterialsView({ plan, onStop, onStale }: Props) {
  const { format } = useHadi();
  const toast = useToast();
  const [at, setAt] = useSearchParams();
  const [exporting, setExporting] = useState(false);
  const [fault, setFault] = useState("");
  const view = VIEWS.find((v) => v === at.get("view")) ?? "short";
  const months = MONTHS.find((m) => String(m) === at.get("months")) ?? 6;
  const text = at.get("q") ?? "";
  const category = at.get("category") ?? "";
  const todo = at.get("do") ?? "";
  const open = Number(at.get("open")) || null;

  const stop = (e: ApiError) => (e.code === "stale" ? onStale() : onStop(e));
  const active = plan.published.find((b) => b.inUse);
  const url = active ? `/api/materials?months=${months}&revision=${plan.revision}` : null;
  const { data, error, busy, again } = useLoad<Materials>(url, stop);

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
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    return (data?.rows ?? []).filter((r) => {
      const all = `${r.code} ${r.name}`.toLowerCase();
      return (!category || r.category === category) && (!todo || r.actions.some((a) => a.kind === todo)) && words.every((w) => all.includes(w));
    });
  }, [data, text, category, todo]);
  const has = (r: MaterialRow, v: View) => v === "all" || r.conditions.includes(v as Condition);
  const rows = useMemo(() => found.filter((r) => has(r, view)), [found, view]);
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

  const label = (v: View) => (v === "all" ? "All" : CONDITION[v].label);
  const todos = Object.entries(ACTION).map(([value, a]) => ({ value, label: a.label }));
  const shown = [
    label(view),
    todo && todos.find((t) => t.value === todo)?.label.toLowerCase(),
    category && `category ${category}`,
    text && `“${text}”`,
  ].filter(Boolean).join(", ");
  const excel = (list: MaterialRow[]) => {
    setExporting(true);
    setFault("");
    materialsExcel(plan.revision, months, list.map((r) => r.n), shown)
      .then(() => toast(`${format.count(list.length, MATERIALS)} written to Excel.`), (e: ApiError) => { setFault(e.message); stop(e); })
      .finally(() => setExporting(false));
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
                tabs={VIEWS.map((v) => ({ value: v, label: label(v), count: data ? found.filter((r) => has(r, v)).length : undefined }))}
              />
            }
            on={(category ? 1 : 0) + (todo ? 1 : 0) + (text ? 1 : 0) + (months === 6 ? 0 : 1)}
            filters={
              <>
                <SearchInput label="Search the materials" placeholder="Code or name" value={text} onChange={(q) => set({ q })} />
                <Select className="nx-pick" aria-label="What to do" placeholder="Anything to do" value={todo} onChange={(e) => set({ do: e.target.value })} options={todos} />
                <Select className="nx-pick" aria-label="Category" placeholder="All categories" value={category} onChange={(e) => set({ category: e.target.value })} options={categories.map((c) => ({ value: c, label: c }))} />
                <Select className="nx-pick" aria-label="Period" value={String(months)} onChange={(e) => set({ months: e.target.value === "6" ? null : e.target.value })} options={MONTHS.map((m) => ({ value: String(m), label: `${m} months` }))} />
              </>
            }
            actions={
              <>
                <DataAge date={active.cutoff} today={plan.today} staleAfter={STALE_AFTER} />
                <Button icon={<FileSpreadsheet />} busy={exporting} disabled={!rows.length} onClick={() => excel(rows)}>Excel</Button>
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
          label={`Materials: ${label(view)}`}
          name="materials"
          columns={columns}
          rows={rows}
          rowKey={(r) => String(r.n)}
          noun={MATERIALS}
          loading={!data && !error}
          busy={busy}
          error={error && !data ? { title: "The materials could not be read", body: error.message, onRetry: again } : undefined}
          empty={
            data && data.rows.length > 0 && view === "short" && !text && !category && !todo ? (
              <Empty title={`Nothing runs short in ${months} months`}>Every open order is covered.</Empty>
            ) : (
              <Empty title="No material fits" action={<Button onClick={() => set({ q: null, category: null, do: null, view: "all" })}>Show all materials</Button>} />
            )
          }
          onOpen={(r) => set({ open: String(r.n) }, !open)}
          openKey={open ? String(open) : null}
          note={view === "short" ? "What runs short first comes first, then what the most orders wait for." : view === "all" ? undefined : CONDITION[view].means}
        />
      }
      panel={open && <MaterialPanel key={open} n={open} months={months} revision={plan.revision} onStop={stop} onClose={() => set({ open: null })} />}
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
              {a.qty !== null && a.qty > 0 && a.kind !== "hold" ? ` ${inList(a.qty)}` : ""}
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
      cell: (r) => <span className={(r.balances[i] ?? 0) < 0 ? "nx-below" : undefined}>{inList(r.balances[i])}</span>,
      width: 95,
      filterable: false,
    })),
  ];
}
