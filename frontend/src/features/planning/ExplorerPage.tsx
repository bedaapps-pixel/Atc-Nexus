import { ArrowLeft } from "lucide-react";
import { useMemo } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { DataGrid, type GridColumn, Pager } from "@/components/ui/data-grid";
import { EmptyState, Spinner } from "@/components/ui/states";
import { FavoriteButton } from "@/features/favorites/FavoriteButton";
import { ExportButton } from "@/features/reports/ExportButton";
import { Toolbar } from "@/components/ui/toolbar";
import { PageBody, PageHeader, Workspace } from "@/layout/Page";
import { formatDate } from "@/lib/format";
import { materialKey, type MaterialRow, PAGE_SIZE, type Paged, rangeOf, useFilters, usePlan } from "./api";
import { MaterialView } from "./MaterialView";
import { usePanel } from "./panel";
import { CopyButton, MaterialCell, PlanError, QtyText, RangePicker, SearchBox, Segments } from "./parts";
import { materialUrl } from "./SidePanel";

export function ExplorerPage() {
  const filters = useFilters();
  const navigate = useNavigate();
  const stockOnly = filters.get("scope") === "stock_only";
  const sort = filters.get("sort");
  const list = usePlan<Paged<MaterialRow>>("materials", { search: filters.get("search"), sort, scope: stockOnly ? "stock_only" : undefined, page: filters.page, page_size: PAGE_SIZE });

  const columns = useMemo<GridColumn<MaterialRow>[]>(() => {
    const n = (id: string, header: string, get: (r: MaterialRow) => string | null, key: string, tone?: "shortage"): GridColumn<MaterialRow> => ({
      id, header, sort: stockOnly && key !== "on_hand" ? undefined : key, width: 116, align: "right", copy: get, cell: (r) => <QtyText value={get(r)} tone={tone} />,
    });
    return [
      { id: "code", header: "Material code", sort: "code", width: 200, pinned: true, copy: (r) => r.code, cell: (r) => <MaterialCell row={r} onOpen={() => navigate(materialUrl(r))} /> },
      { id: "name", header: "Description", sort: "name", width: 320, copy: (r) => r.name, cell: (r) => <span title={r.name}>{r.name || "—"}</span> },
      { id: "category", header: "Category", sort: "category", width: 200, cell: (r) => r.category || "—" },
      { id: "uom", header: "UoM", width: 72, cell: (r) => r.uom },
      n("on_hand", "On hand", (r) => r.on_hand, "on_hand"),
      n("hold", "QC hold", (r) => r.hold, "hold"),
      n("opening", "Available", (r) => r.opening, "opening"),
      ...(stockOnly ? [] : [
        n("demand", "Demand", (r) => r.demand_total, "demand_total"),
        n("incoming", "Incoming", (r) => r.incoming, "transfer_total"),
        n("uncovered", "Uncovered", (r) => (r.status === "ok" ? r.uncovered : null), "uncovered_total", "shortage"),
        { id: "orders", header: "Lines", sort: "order_count", width: 84, align: "right", cell: (r) => r.order_count } satisfies GridColumn<MaterialRow>,
        { id: "earliest", header: "First need", sort: "earliest_start", width: 116, cell: (r) => <span className="num">{formatDate(r.earliest_start)}</span> } satisfies GridColumn<MaterialRow>,
      ]),
    ];
  }, [stockOnly, navigate]);

  return (
    <>
      <PageHeader title="Material Explorer" description="Find a material and follow its supply to the orders that use it." actions={<ExportButton report={stockOnly ? "stock-only" : "material-requirements"} sort={sort} filters={filters.pick(["search"])} />} />
      <Workspace>
        <Toolbar>
          <Segments label="Which materials" value={stockOnly ? "stock_only" : ""} onChange={(scope) => filters.set({ scope, sort: null })} options={[{ value: "", label: "Planned" }, { value: "stock_only", label: "Stock only" }]} />
          <SearchBox wide label="Search materials" placeholder="Code, description, category, order or PO" value={filters.get("search")} onChange={(search) => filters.set({ search })} />
        </Toolbar>
        {list.isPending ? <Spinner /> : list.isError ? <PlanError error={list.error} onRetry={() => list.refetch()} /> : (
          <DataGrid
            caption="Materials"
            storageKey={stockOnly ? "explorer-stock" : "explorer"}
            columns={columns}
            rows={list.data.results}
            rowKey={materialKey}
            sort={sort}
            onSort={(s) => filters.set({ sort: s })}
            busy={list.isPlaceholderData}
            selectable="codes"
            note={stockOnly && "In stock with no planned demand or receipts. Not part of any planning total."}
            footer={<Pager page={filters.page} count={list.data.count} pageSize={PAGE_SIZE} noun="materials" onPage={(p) => filters.set({ page: String(p) })} />}
            empty={<EmptyState title="No matching materials">Try part of the code, or look under the other tab.</EmptyState>}
          />
        )}
      </Workspace>
    </>
  );
}

export function MaterialPage() {
  const filters = useFilters();
  const open = usePanel((s) => s.open);
  const range = rangeOf(filters);
  const code = filters.get("code");
  const uom = filters.get("uom");
  if (!code || !uom) return <EmptyState title="Choose a material"><Link to="/explorer" className="link">Open Material Explorer</Link></EmptyState>;
  return (
    <>
      <PageHeader title={code} description={`Unit: ${uom}`} actions={<><RangePicker range={range} filters={filters} /><Button asChild variant="ghost"><Link to="/explorer"><ArrowLeft /> All materials</Link></Button><FavoriteButton item={{ kind: "material", key: code, uom }} label={code} /><CopyButton value={code} /></>} />
      <PageBody className="flex-1 bg-surface px-5 [--sticky-top:3.5rem] lg:[--sticky-top:0rem] pb-8 pt-4 md:p-5 md:pt-4">
        <h2 className="sr-only">Supply and demand</h2>
        <MaterialView key={materialKey({ code, uom })} code={code} uom={uom} range={range} go={open} />
      </PageBody>
    </>
  );
}
