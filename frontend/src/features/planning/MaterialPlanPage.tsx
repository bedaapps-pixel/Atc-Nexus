import { useMemo } from "react";
import { DataGrid, type GridColumn, Pager } from "@/components/ui/data-grid";
import { MultiSelect } from "@/components/ui/multi-select";
import { Card, EmptyState, Spinner } from "@/components/ui/states";
import { PageHeader } from "@/layout/AppShell";
import { type MaterialRow, PAGE_SIZE, type Paged, type PeriodHeader, rangeOf, useFacets, useFilters, usePlan } from "./api";
import { usePanel } from "./panel";
import { FilterBar, MaterialCell, periodColumns, PlanError, QtyText, RangePicker, SearchBox } from "./parts";

const FLAGS = [
  { value: "negative", label: "Negative balance" },
  { value: "uncovered", label: "Uncovered quantity" },
  { value: "overdue", label: "Overdue supply" },
  { value: "held", label: "QC hold" },
  { value: "unknown", label: "Unknown stock" },
  { value: "verify", label: "Verify supply" },
  { value: "excluded", label: "Globally excluded" },
];
const KEYS = ["search", "category", "uom", "flag"];
const NONE: PeriodHeader[] = [];

function qty(id: string, header: string, get: (r: MaterialRow) => string | null, sort?: string, extra?: Partial<GridColumn<MaterialRow>>): GridColumn<MaterialRow> {
  return { id, header, sort, width: 96, align: "right", copy: get, cell: (r) => <QtyText value={get(r)} />, ...extra };
}

export function MaterialPlanPage() {
  const filters = useFilters();
  const facets = useFacets();
  const open = usePanel((s) => s.open);
  const range = rangeOf(filters);
  const { first, last, granularity } = range;
  const sort = filters.get("sort");
  const plan = usePlan<Paged<MaterialRow, { periods: PeriodHeader[] }>>("materials", {
    first, last, granularity, sort, search: filters.get("search"), category: filters.all("category"), uom: filters.all("uom"), flag: filters.all("flag"), page: filters.page, page_size: PAGE_SIZE,
  });
  const headers = plan.data?.periods ?? NONE;

  const columns = useMemo<GridColumn<MaterialRow>[]>(() => {
    const at = { first, last, granularity };
    return [
      { id: "code", header: "Material code", sort: "code", width: 190, pinned: true, copy: (r) => r.code, cell: (r) => <MaterialCell row={r} onOpen={() => open({ kind: "material", code: r.code, uom: r.uom, range: at })} /> },
      { id: "name", header: "Description", sort: "name", width: 210, copy: (r) => r.name, cell: (r) => <span title={r.name}>{r.name || "—"}</span> },
      { id: "category", header: "Category", sort: "category", width: 150, copy: (r) => r.category, cell: (r) => <span title={r.category}>{r.category || "—"}</span> },
      { id: "uom", header: "UoM", sort: "uom", width: 72, copy: (r) => r.uom, cell: (r) => r.uom },
      qty("on_hand", "On hand", (r) => r.on_hand, "on_hand"),
      qty("hold", "QC hold", (r) => r.hold, "hold"),
      qty("opening", "Available", (r) => r.opening, "opening"),
      qty("allocated_stock", "Allocated stock", (r) => r.allocated_stock, undefined, { width: 120, hiddenByDefault: true }),
      qty("demand_total", "Total demand", (r) => r.demand_total, "demand_total", { width: 120, hiddenByDefault: true }),
      qty("incoming_total", "Total incoming", (r) => r.incoming, "transfer_total", { width: 120, hiddenByDefault: true }),
      qty("conditional_total", "Total conditional", (r) => r.incoming_conditional, "overdue_total", { width: 136, hiddenByDefault: true }),
      { ...qty("uncovered", "Uncovered", (r) => (r.status === "ok" ? r.uncovered : null), "uncovered_total", { width: 110, hiddenByDefault: true }), cell: (r) => <QtyText value={r.status === "ok" ? r.uncovered : null} tone="shortage" /> },
      ...periodColumns<MaterialRow>(headers, (r, start) => open({ kind: "period", code: r.code, uom: r.uom, start, range: at })),
    ];
  }, [headers, open, first, last, granularity]);

  return (
    <>
      <PageHeader title="Material Plan" description="Demand, incoming and balance for every planned material. Select a quantity to see how it was calculated." />
      <Card>
        <FilterBar active={KEYS.some((k) => filters.get(k))} onClear={() => filters.clear(KEYS)}>
          <SearchBox label="Search materials" placeholder="Material, order or PO" value={filters.get("search")} onChange={(search) => filters.set({ search })} />
          <RangePicker range={range} filters={filters} />
          <MultiSelect label="Category" options={facets.data?.categories ?? []} value={filters.all("category")} onChange={(category) => filters.set({ category })} />
          <MultiSelect label="Unit" options={facets.data?.uoms ?? []} value={filters.all("uom")} onChange={(uom) => filters.set({ uom })} />
          <MultiSelect label="Condition" options={FLAGS} value={filters.all("flag")} onChange={(flag) => filters.set({ flag })} />
        </FilterBar>
        {plan.isPending ? <Spinner /> : plan.isError ? <PlanError error={plan.error} onRetry={() => plan.refetch()} /> : (
          <>
            <DataGrid
              caption="Material plan"
              storageKey="material-plan"
              columns={columns}
              rows={plan.data.results}
              rowKey={(r) => `${r.code} ${r.uom}`}
              sort={sort}
              onSort={(s) => filters.set({ sort: s })}
              busy={plan.isPlaceholderData}
              toolbar={<span><span aria-hidden className="mr-1 inline-block size-1.5 rounded-full bg-warning align-middle" />Incoming includes overdue supply without a confirmed date</span>}
              empty={<EmptyState title="No matching materials" />}
            />
            <Pager page={filters.page} count={plan.data.count} pageSize={PAGE_SIZE} noun="materials" onPage={(p) => filters.set({ page: String(p) })} />
          </>
        )}
      </Card>
    </>
  );
}
