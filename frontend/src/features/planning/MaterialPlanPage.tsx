import { useMemo } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { DataGrid, type GridColumn, Pager } from "@/components/ui/data-grid";
import { MultiSelect } from "@/components/ui/multi-select";
import { StatFilter } from "@/components/ui/stat-filter";
import { EmptyState, Loading } from "@/components/ui/states";
import { ACTION_LABEL } from "@/features/datacenter/api";
import { ExportButton, ExportMenu } from "@/features/reports/ExportButton";
import { PageHeader, Workspace } from "@/layout/Page";
import { formatDate, formatMonth, UNKNOWN } from "@/lib/format";
import { useMediaQuery } from "@/lib/media";
import { COUNTED, type Counted, MATERIAL_FLAGS, materialKey, PAGE_SIZE, type Paged, type PeriodHeader, type PlanRow, rangeOf, useFacets, useFilters, usePlan } from "./api";
import { CONDITION_MEANING } from "./meanings";
import { type MaterialFigure, type PeriodMeasure, useIsOpen, usePanel } from "./panel";
import { ActionBadge, balanceColumns, FilterBar, LinkButton, MaterialCell, PlanError, QtyButton, RangePicker, SearchBox, Segments } from "./parts";
import { StockOnlyTable } from "./StockOnlyTable";

const MORE = ["category", "uom", "flag"];
const KEYS = ["search", ...MORE];
const NONE: PeriodHeader[] = [];
const SCOPES = [{ value: "", label: "Planned" }, { value: "stock_only", label: "Stock only" }];
const WORKBOOKS = [
  { report: "requirements-forecast", title: "Material Plan", hint: "First short month, action and balances" },
  { report: "material-requirements", title: "Material Requirements", hint: "What open orders need of each material" },
];
const isCounted = (flag: string) => COUNTED.some((c) => c.key === flag);
const CONDITIONS = MATERIAL_FLAGS.filter((f) => !isCounted(f.value));

/** Nothing to say about a known material. A dash would mean that it is unknown. */
const Nothing = ({ row }: { row: PlanRow }) => (row.status === "ok" ? <span className="sr-only">None</span> : <>{UNKNOWN}</>);

export function MaterialPlanPage() {
  const filters = useFilters();
  const facets = useFacets();
  const open = usePanel((s) => s.open);
  const range = rangeOf(filters);
  const { first, last, granularity } = range;
  const stockOnly = filters.get("scope") === "stock_only";
  const flags = filters.all("flag");
  const conditions = flags.filter((f) => !isCounted(f));
  const uncovered = flags.includes("uncovered");
  // Its column is there only with the filter, so an order by it ends with the filter too.
  const sort = filters.get("sort").split(",").filter((key) => uncovered || !key.endsWith("range_uncovered")).join(",");
  const bar = filters.bar(stockOnly ? ["search"] : KEYS, MORE);
  // The counts above are in view already and are switched off there, so the toolbar does not mention them.
  if (flags.length > 0 && conditions.length === 0) bar.used -= 1;
  const plan = usePlan<Paged<PlanRow, { periods: PeriodHeader[]; counts: Record<Counted, number> }>>("materials", {
    first, last, granularity, sort: sort || "attention", search: filters.get("search"), category: filters.all("category"), uom: filters.all("uom"), flag: flags, page: filters.page, page_size: PAGE_SIZE,
  }, !stockOnly);
  const headers = plan.data?.periods ?? NONE;
  /** On a phone what is short comes right after the material, before its unit and stock. */
  const roomy = useMediaQuery("(min-width: 640px)");

  const columns = useMemo<GridColumn<PlanRow>[]>(() => {
    const at = { first, last, granularity };
    const material = (r: PlanRow, figure?: MaterialFigure) => open({ kind: "material", code: r.code, uom: r.uom, range: at, figure });
    const balance = (r: PlanRow, start: string, measure?: PeriodMeasure) => open({ kind: "period", code: r.code, uom: r.uom, start, range: at, measure });
    /** First short month and most short are month-end figures, also when the table shows weeks. */
    const monthEnd = (r: PlanRow, start: string) => open({ kind: "period", code: r.code, uom: r.uom, start, range: { ...at, granularity: "month" } });
    /** A total of the whole plan, which opens its sum. */
    const qty = (id: string, header: string, get: (r: PlanRow) => string | null, figure?: MaterialFigure, extra?: Partial<GridColumn<PlanRow>> & { tone?: "shortage" }): GridColumn<PlanRow> => ({
      id, header, width: 108, align: "right", hiddenByDefault: true, copy: get,
      cell: (r) => <QtyButton value={get(r)} tone={extra?.tone} label={`${r.code} ${header.toLowerCase()}`} onClick={() => material(r, figure)} />,
      ...extra,
    });
    const firstShort = (r: PlanRow) => (r.first_short ? formatMonth(r.first_short) : r.most_short_month ? "Earlier" : null);
    const stock: GridColumn<PlanRow>[] = [
      { id: "uom", header: "Unit", sort: "uom", width: 72, copy: (r) => r.uom, cell: (r) => <span title={r.uom}>{r.uom}</span> },
      qty("opening", "Available", (r) => r.opening, "opening", { sort: "opening", hiddenByDefault: false }),
    ];
    const facts: GridColumn<PlanRow>[] = [
      {
        id: "first_short", header: "First short", sort: "short_since", width: 104, copy: firstShort,
        cell: (r) => {
          const month = firstShort(r);
          if (!month) return <Nothing row={r} />;
          return <LinkButton className="num text-text no-underline hover:underline" title={r.first_short ? undefined : "Short since before the selected period"} aria-label={`${r.code} first short month: ${month}`} onClick={() => monthEnd(r, r.first_short ?? r.most_short_month!)}>{month}</LinkButton>;
        },
      },
      qty("most_short", "Most short", (r) => r.most_short, undefined, {
        sort: "lowest_closing", hiddenByDefault: false,
        cell: (r) => (r.most_short_month ? <QtyButton value={r.most_short} label={`${r.code} most short, ${formatMonth(r.most_short_month)}`} onClick={() => monthEnd(r, r.most_short_month!)} /> : <Nothing row={r} />),
      }),
      {
        id: "action", header: "Action", width: 148, copy: (r) => r.actions.map((a) => ACTION_LABEL[a]).join(", "),
        cell: (r) => {
          const names = r.actions.map((a) => ACTION_LABEL[a]).join(", ");
          if (!r.actions[0]) return <span className="sr-only">None</span>;
          return (
            <Link to={`/procurement?${new URLSearchParams({ first: String(first), last: String(last), mode: "material", group: `${r.code}|${r.uom}` })}`} title={names} aria-label={`Follow-up of ${r.code}: ${names}`} className="inline-flex items-center gap-1.5 hover:underline focus-visible:underline">
              <ActionBadge action={r.actions[0]} />{r.actions.length > 1 && <span className="text-xs text-muted">+{r.actions.length - 1}</span>}
            </Link>
          );
        },
      },
    ];
    if (uncovered) facts.splice(2, 0, qty("uncovered_in_range", "Uncovered in period", (r) => (r.status === "ok" ? r.uncovered_in_range : null), "uncovered_in_range", { sort: "range_uncovered", tone: "shortage", hiddenByDefault: false, width: 168 }));
    return [
      {
        id: "code", header: "Material", sort: "code", width: roomy ? 248 : 168, pinned: true, copy: (r) => r.code,
        cell: (r) => <><MaterialCell row={r} onOpen={() => material(r)} /><span className="block truncate text-xs leading-4 text-muted" title={r.name}>{r.name || "No description"}</span></>,
      },
      ...(roomy ? [...stock, ...facts] : [...facts, ...stock]),
      { id: "name", header: "Description", sort: "name", width: 260, hiddenByDefault: true, copy: (r) => r.name, cell: (r) => <span title={r.name}>{r.name || "—"}</span> },
      { id: "category", header: "Category", sort: "category", width: 190, hiddenByDefault: true, copy: (r) => r.category, cell: (r) => <span title={r.category}>{r.category || "—"}</span> },
      qty("on_hand", "On hand", (r) => r.on_hand, undefined, { sort: "on_hand" }),
      qty("hold", "QC hold", (r) => r.hold, undefined, { sort: "hold" }),
      qty("allocated_stock", "Allocated stock", (r) => r.allocated_stock, "allocated", { width: 120 }),
      qty("demand_total", "Total demand", (r) => r.demand_total, "demand", { sort: "demand_total", width: 120 }),
      qty("incoming_total", "Total incoming", (r) => r.incoming, "incoming", { sort: "transfer_total", width: 120 }),
      qty("conditional_total", "Total conditional", (r) => r.incoming_conditional, "conditional", { sort: "overdue_total", width: 136 }),
      qty("uncovered", "Uncovered", (r) => (r.status === "ok" ? r.uncovered : null), "uncovered", { sort: "uncovered_total", tone: "shortage" }),
      { id: "orders", header: "Demand lines", sort: "order_count", width: 116, align: "right", hiddenByDefault: true, copy: (r) => String(r.order_count), cell: (r) => <span className="num">{r.order_count}</span> },
      { id: "earliest", header: "First need", sort: "earliest_start", width: 116, hiddenByDefault: true, copy: (r) => r.earliest_start, cell: (r) => <span className="num">{formatDate(r.earliest_start)}</span> },
      ...balanceColumns<PlanRow>(headers, balance),
    ];
  }, [headers, open, first, last, granularity, roomy, uncovered]);

  return (
    <>
      <PageHeader
        description={stockOnly ? "Materials in stock that no open order needs." : "What is short, when, and what to do about it. Short materials come first, by the first short month, then those with the most demand lines. Select a quantity to see its sum. The Columns menu has every other quantity."}
        actions={stockOnly
          ? <ExportButton report="stock-only" title="Stock without demand" sort={sort} filters={filters.pick(["search"])} />
          : <ExportMenu options={WORKBOOKS} period={range} sort={sort} filters={filters.pick(KEYS)} />}
      />
      {!stockOnly && (
        <StatFilter
          label="Filter by condition"
          options={COUNTED.map((c) => ({ ...c, count: plan.data?.counts[c.key], hint: CONDITION_MEANING[c.key].counts }))}
          isOn={(key) => flags.includes(key)}
          onToggle={(key) => filters.set({ flag: flags.includes(key) ? conditions : [...conditions, key] })}
        />
      )}
      <Workspace>
        <FilterBar
          {...bar}
          more={!stockOnly && (
            <>
              <MultiSelect label="Category" options={facets.data?.categories ?? []} value={filters.all("category")} onChange={(category) => filters.set({ category })} />
              <MultiSelect label="Unit" options={facets.data?.uoms ?? []} value={filters.all("uom")} onChange={(uom) => filters.set({ uom })} />
              <MultiSelect label="Condition" options={CONDITIONS} value={conditions} onChange={(chosen) => filters.set({ flag: [...flags.filter(isCounted), ...chosen] })} />
            </>
          )}
        >
          <Segments label="Which materials" value={stockOnly ? "stock_only" : ""} options={SCOPES} onChange={(scope) => filters.set({ scope, sort: null, category: null, uom: null, flag: null })} />
          <SearchBox wide label="Search materials" placeholder="Code, description, category, order, PO" value={filters.get("search")} onChange={(search) => filters.set({ search })} />
          {!stockOnly && <RangePicker range={range} filters={filters} />}
        </FilterBar>
        {stockOnly ? <StockOnlyTable filters={filters} range={range} /> : plan.isPending ? <Loading label="Calculating this period" /> : plan.isError ? <PlanError error={plan.error} onRetry={() => plan.refetch()} /> : (
          <DataGrid
            caption="Material plan"
            // Not "material-plan": layouts saved under that name would bring the earlier columns back.
            storageKey="material-plan-balances"
            tall
            useCurrent={useIsOpen}
            columns={columns}
            rows={plan.data.results}
            rowKey={materialKey}
            sort={sort}
            onSort={(s) => filters.set({ sort: s })}
            busy={plan.isPlaceholderData}
            selectable="codes"
            note={<>Not confirmed: enough only if overdue supply without a delivery date arrives. A material can be in several counts, so they overlap.{granularity !== "month" && " The counts, First short and Most short are month-end figures."}</>}
            empty={bar.active
              ? <EmptyState title="No material matches these filters">Remove a filter to see more materials.<div className="mt-3"><Button variant="secondary" onClick={bar.onClear}>Clear filters</Button></div></EmptyState>
              : <EmptyState title="No material is planned">None of the open orders needs a raw material or consumable.</EmptyState>}
            footer={<Pager page={filters.page} count={plan.data.count} pageSize={PAGE_SIZE} noun="materials" onPage={(p) => filters.set({ page: String(p) })} />}
          />
        )}
      </Workspace>
    </>
  );
}
