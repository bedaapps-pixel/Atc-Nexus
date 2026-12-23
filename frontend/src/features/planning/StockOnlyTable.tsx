import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { DataGrid, type GridColumn, Pager } from "@/components/ui/data-grid";
import { EmptyState, Loading } from "@/components/ui/states";
import { type Filters, type MaterialRow, materialKey, PAGE_SIZE, type Paged, type RangeValue, usePlan } from "./api";
import { useIsOpen, usePanel } from "./panel";
import { MaterialCell, PlanError, QtyText } from "./parts";

/** Materials in stock that no open order needs. They are kept apart, so they never change a planning total. */
export function StockOnlyTable({ filters, range }: { filters: Filters; range: RangeValue }) {
  const open = usePanel((s) => s.open);
  const { first, last, granularity } = range;
  const search = filters.get("search");
  const sort = filters.get("sort");
  const list = usePlan<Paged<MaterialRow>>("materials", { scope: "stock_only", search, sort, page: filters.page, page_size: PAGE_SIZE });

  const columns = useMemo<GridColumn<MaterialRow>[]>(() => {
    const qty = (id: string, header: string, get: (r: MaterialRow) => string | null, key?: string): GridColumn<MaterialRow> => ({ id, header, sort: key, width: 110, align: "right", copy: get, cell: (r) => <QtyText value={get(r)} /> });
    return [
      { id: "code", header: "Material", sort: "code", width: 200, pinned: true, copy: (r) => r.code, cell: (r) => <MaterialCell row={r} onOpen={() => open({ kind: "material", code: r.code, uom: r.uom, range: { first, last, granularity } })} /> },
      { id: "name", header: "Description", sort: "name", width: 300, copy: (r) => r.name, cell: (r) => <span title={r.name}>{r.name || "—"}</span> },
      { id: "category", header: "Category", sort: "category", width: 200, copy: (r) => r.category, cell: (r) => <span title={r.category}>{r.category || "—"}</span> },
      { id: "uom", header: "Unit", sort: "uom", width: 72, copy: (r) => r.uom, cell: (r) => <span title={r.uom}>{r.uom}</span> },
      qty("on_hand", "On hand", (r) => r.on_hand, "on_hand"),
      qty("hold", "QC hold", (r) => r.hold),
      qty("opening", "Available", (r) => r.opening),
    ];
  }, [open, first, last, granularity]);

  if (list.isPending) return <Loading />;
  if (list.isError) return <PlanError error={list.error} onRetry={() => list.refetch()} />;
  return (
    <DataGrid
      caption="Stock without demand"
      storageKey="material-plan-stock"
      columns={columns}
      useCurrent={useIsOpen}
      rows={list.data.results}
      rowKey={materialKey}
      sort={sort}
      onSort={(s) => filters.set({ sort: s })}
      busy={list.isPlaceholderData}
      selectable="codes"
      note="In stock with no planned demand. Not part of any planning total."
      empty={search
        ? <EmptyState title="No material without demand matches this search">Try part of the code, or look under Planned.<div className="mt-3"><Button variant="secondary" onClick={() => filters.set({ search: null })}>Clear search</Button></div></EmptyState>
        : <EmptyState title="Every material in stock is needed">When a material has stock and no open order needs it, it appears here.</EmptyState>}
      footer={<Pager page={filters.page} count={list.data.count} pageSize={PAGE_SIZE} noun="materials" onPage={(p) => filters.set({ page: String(p) })} />}
    />
  );
}
