import { useMemo } from "react";
import { Link } from "react-router";
import { DataGrid, type GridColumn, Pager } from "@/components/ui/data-grid";
import { MultiSelect } from "@/components/ui/multi-select";
import { StatFilter } from "@/components/ui/stat-filter";
import { EmptyState, Spinner } from "@/components/ui/states";
import { ACTION_LABEL } from "@/features/datacenter/api";
import { ExportButton } from "@/features/reports/ExportButton";
import { PageHeader, Workspace } from "@/layout/Page";
import { formatDate, formatQty } from "@/lib/format";
import { type Action, ORIGINS, PAGE_SIZE, type Paged, type PeriodHeader, rangeOf, type ShortageRow, useFacets, useFilters, usePlan, withNone } from "./api";
import { OrderLinks } from "./MaterialView";
import { useOpenRow, usePanel } from "./panel";
import { ActionBadge, FilterBar, LinkButton, MaterialCell, periodColumns, PlanError, QtyText, RangePicker, SearchBox, Toggle } from "./parts";

const MORE = ["category", "group", "sec", "supplier", "origin", "excluded"];
const KEYS = ["search", "action", ...MORE];
const NONE: PeriodHeader[] = [];
const affectedUrl = (r: ShortageRow) => `/mo-readiness?${new URLSearchParams({ material: r.code, last: "11" })}`;

export function ShortagesPage() {
  const filters = useFilters();
  const facets = useFacets();
  const open = usePanel((s) => s.open);
  const range = rangeOf(filters);
  const { first, last, granularity } = range;
  const sort = filters.get("sort");
  const actions = filters.all("action");
  const list = usePlan<Paged<ShortageRow, { periods: PeriodHeader[]; action_counts: Partial<Record<Action, number>> }>>("shortages", {
    first, last, granularity, sort, search: filters.get("search"), category: filters.all("category"), group: filters.all("group"), sec: filters.all("sec"),
    action: actions, supplier: filters.all("supplier"), origin: filters.all("origin"), excluded: filters.get("excluded"), page: filters.page, page_size: PAGE_SIZE,
  });
  const headers = list.data?.periods ?? NONE;

  const columns = useMemo<GridColumn<ShortageRow>[]>(() => {
    const at = { first, last, granularity };
    const n = (id: string, header: string, get: (r: ShortageRow) => string | null, key?: string, tone?: "shortage"): GridColumn<ShortageRow> => ({
      id, header, sort: key, width: 112, align: "right", copy: get, cell: (r) => <QtyText value={get(r)} tone={tone} />,
    });
    /** An action quantity opens its follow-up lines, which give the reason, dates and orders. */
    const act = (id: string, header: string, action: Action, get: (r: ShortageRow) => string | null, key?: string, tone?: "shortage"): GridColumn<ShortageRow> => ({
      ...n(id, header, get, key, tone),
      cell: (r) => {
        const value = get(r);
        if (!r.actions.includes(action)) return <QtyText value={value} tone={tone} />;
        const to = `/procurement?${new URLSearchParams({ first: String(first), last: String(last), mode: "material", group: `${r.code}|${r.uom}`, action })}`;
        return <Link to={to} className="hover:underline" aria-label={`Explain ${header.toLowerCase()} of ${r.code}: ${formatQty(value)}`}><QtyText value={value} tone={tone} /></Link>;
      },
    });
    return [
      { id: "code", header: "Material code", sort: "code", width: 190, pinned: true, copy: (r) => r.code, cell: (r) => <MaterialCell row={r} onOpen={() => open({ kind: "material", code: r.code, uom: r.uom, range: at })} /> },
      { id: "action", header: "Recommended action", sort: "action", width: 230, copy: (r) => r.actions.map((a) => ACTION_LABEL[a]).join(", "), cell: (r) => <span className="flex gap-1" title={r.actions.map((a) => ACTION_LABEL[a]).join(", ")}>{r.actions.map((a) => <ActionBadge key={a} action={a} />)}</span> },
      { id: "name", header: "Description", sort: "name", width: 240, copy: (r) => r.name, cell: (r) => <span title={r.name}>{r.name || "—"}</span> },
      { id: "uom", header: "UoM", width: 72, copy: (r) => r.uom, cell: (r) => r.uom },
      act("purchase", "Purchase", "purchase", (r) => (r.status === "ok" ? r.purchase : null), "purchase", "shortage"),
      act("expedite", "Expedite", "expedite", (r) => r.expedite, "expedite"),
      act("overdue", "Overdue", "late", (r) => r.overdue, "overdue"),
      n("shortage", "Shortage", (r) => r.shortage, undefined, "shortage"),
      { id: "affected", header: "Affected orders", sort: "affected", width: 130, align: "right", copy: (r) => String(r.affected_count), cell: (r) => <Link className="hover:underline" to={affectedUrl(r)} aria-label={`Orders affected by ${r.code}: ${r.affected_count}`}>{r.affected_count}</Link> },
      { id: "need", header: "Earliest need", sort: "earliest_need", width: 124, copy: (r) => r.earliest_need, cell: (r) => <span className="num">{formatDate(r.earliest_need)}</span> },
      n("on_hand", "On hand", (r) => r.on_hand, "on_hand"),
      n("hold", "QC hold", (r) => r.hold, "hold"),
      act("qc_relief", "QC relief", "qc_review", (r) => r.qc_relief),
      { id: "category", header: "Category", sort: "category", width: 170, copy: (r) => r.category, cell: (r) => r.category || "—" },
      ...periodColumns<ShortageRow>(headers, (r, start) => open({ kind: "period", code: r.code, uom: r.uom, start, range: at })),
    ];
  }, [headers, open, first, last, granularity]);

  const current = useOpenRow();
  const counts = list.data?.action_counts ?? {};
  return (
    <>
      <PageHeader title="Shortage Analysis" description="Materials that need action in the selected period. Quantities are plant-wide even when you filter by order." actions={<ExportButton report="shortages" period={range} sort={sort} filters={filters.pick(KEYS)} />} />
      <StatFilter
        label="Filter by action"
        options={(Object.keys(ACTION_LABEL) as Action[]).map((a) => ({ key: a, label: ACTION_LABEL[a]!, count: counts[a] ?? 0 }))}
        isOn={(a) => actions.includes(a)}
        onToggle={(a) => filters.set({ action: actions.includes(a) ? actions.filter((x) => x !== a) : [...actions, a] })}
      />
      <Workspace>
        <FilterBar
          used={filters.count(MORE)}
          active={filters.count(KEYS) > 0}
          onClear={() => filters.clear(KEYS)}
          more={
            <>
              <MultiSelect label="Category" options={facets.data?.categories ?? []} value={filters.all("category")} onChange={(category) => filters.set({ category })} />
              <MultiSelect label="Product group" options={withNone(facets.data?.groups)} value={filters.all("group")} onChange={(group) => filters.set({ group })} />
              <MultiSelect label="SEC Item" options={withNone(facets.data?.sec_items)} value={filters.all("sec")} onChange={(sec) => filters.set({ sec })} />
              <MultiSelect label="Supplier" options={facets.data?.suppliers ?? []} value={filters.all("supplier")} onChange={(supplier) => filters.set({ supplier })} />
              <MultiSelect label="Origin" options={ORIGINS} value={filters.all("origin")} onChange={(origin) => filters.set({ origin })} />
              <Toggle label="Show excluded" on={filters.get("excluded") === "1"} onChange={(on) => filters.set({ excluded: on ? "1" : null })} />
            </>
          }
        >
          <SearchBox label="Search materials" placeholder="Material, order or PO" value={filters.get("search")} onChange={(search) => filters.set({ search })} />
          <RangePicker range={range} filters={filters} />
        </FilterBar>
        {list.isPending ? <Spinner label="Calculating actions for this period" /> : list.isError ? <PlanError error={list.error} onRetry={() => list.refetch()} /> : (
          <DataGrid
              caption="Shortages"
              storageKey="shortages"
              columns={columns}
              current={current}
              rows={list.data.results}
              rowKey={(r) => `${r.code} ${r.uom}`}
              sort={sort}
              onSort={(s) => filters.set({ sort: s })}
              busy={list.isPlaceholderData}
              selectable="codes"
              note="A material can need more than one action, so the counts overlap."
              empty={<EmptyState title="No action needed for this selection" />}
              expanded={(r) => (
                <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                  <Item term={`Affected orders (${r.affected_count})`}>
                    <OrderLinks refs={r.affected_orders} onOpen={(ref) => open({ kind: "order", ref, range })} />
                    {r.affected_count > r.affected_orders.length && <Link className="link" to={affectedUrl(r)}>See all in MO Readiness</Link>}
                  </Item>
                  <Item term="Purchase orders">
                    {r.pos.length ? <span className="flex flex-wrap gap-x-2">{r.pos.map((po) => <LinkButton key={po} onClick={() => open({ kind: "receipts", by: "po", value: po, range })}>{po}</LinkButton>)}</span> : "—"}
                  </Item>
                  <Item term="Suppliers">{r.suppliers.join(", ") || "—"}{r.origins.length > 0 && ` (${r.origins.join(", ")})`}</Item>
                  <Item term="Overdue supply already counted on"><QtyText value={r.overdue_credit} /> {r.uom}</Item>
                  {[...r.reasons, ...r.supply_flags].length > 0 && <Item term="Data notes">{[...r.reasons, ...r.supply_flags].join("; ")}</Item>}
                </dl>
              )}
              footer={<Pager page={filters.page} count={list.data.count} pageSize={PAGE_SIZE} noun="materials" onPage={(p) => filters.set({ page: String(p) })} />}
            />
        )}
      </Workspace>
    </>
  );
}

function Item({ term, children }: { term: string; children: React.ReactNode }) {
  return <div className="min-w-0"><dt className="text-xs text-muted">{term}</dt><dd className="mt-0.5 break-words">{children}</dd></div>;
}
