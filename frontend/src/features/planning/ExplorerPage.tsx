import { ArrowLeft } from "lucide-react";
import { useMemo } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { DataGrid, type GridColumn, Pager } from "@/components/ui/data-grid";
import { Card, EmptyState, Spinner } from "@/components/ui/states";
import { PageHeader } from "@/layout/AppShell";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type MaterialRow, PAGE_SIZE, type Paged, rangeOf, useFilters, usePlan } from "./api";
import { MaterialView } from "./MaterialView";
import { usePanel } from "./panel";
import { CopyButton, MaterialCell, PlanError, QtyText, RangePicker, SearchBox } from "./parts";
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
      <PageHeader title="Material Explorer" description="Find a material and follow its supply to the orders that use it." />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-3">
          <div role="group" aria-label="Which materials" className="flex rounded-md border border-border p-0.5">
            {[{ id: "", label: "Planned" }, { id: "stock_only", label: "Stock only" }].map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={stockOnly === !!t.id}
                onClick={() => filters.set({ scope: t.id, sort: null })}
                className={cn("h-8 rounded px-3 text-sm", stockOnly === !!t.id ? "bg-primary text-primary-fg" : "text-muted hover:text-text")}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="w-full sm:w-96">
            <SearchBox label="Search materials" placeholder="Code, description, category, order or PO" value={filters.get("search")} onChange={(search) => filters.set({ search })} />
          </div>
          {stockOnly && <p className="text-xs text-muted">In stock with no planned demand or receipts. Not part of any planning total.</p>}
        </div>
        {list.isPending ? <Spinner /> : list.isError ? <PlanError error={list.error} onRetry={() => list.refetch()} /> : (
          <>
            <DataGrid caption="Materials" storageKey={stockOnly ? "explorer-stock" : "explorer"} columns={columns} rows={list.data.results} rowKey={(r) => `${r.code} ${r.uom}`} sort={sort} onSort={(s) => filters.set({ sort: s })} busy={list.isPlaceholderData} empty={<EmptyState title="No matching materials">Try part of the code, or look under the other tab.</EmptyState>} />
            <Pager page={filters.page} count={list.data.count} pageSize={PAGE_SIZE} noun="materials" onPage={(p) => filters.set({ page: String(p) })} />
          </>
        )}
      </Card>
    </>
  );
}

export function MaterialPage() {
  const filters = useFilters();
  const open = usePanel((s) => s.open);
  const range = rangeOf(filters);
  const code = filters.get("code");
  const uom = filters.get("uom");
  if (!code || !uom) return <Card><EmptyState title="Choose a material"><Link to="/explorer" className="text-primary underline">Open Material Explorer</Link></EmptyState></Card>;
  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-2"><Link to="/explorer"><ArrowLeft /> All materials</Link></Button>
      <PageHeader title={code} description={`Unit: ${uom}`} actions={<CopyButton value={code} />} />
      <Card className="p-4">
        <div className="mb-4 grid gap-2 sm:flex sm:[&>select]:w-44"><RangePicker range={range} filters={filters} /></div>
        <MaterialView key={`${code} ${uom}`} code={code} uom={uom} range={range} go={open} />
      </Card>
    </>
  );
}
