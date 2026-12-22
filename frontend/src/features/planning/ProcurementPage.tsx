import { ListPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataGrid, type GridColumn, Pager } from "@/components/ui/data-grid";
import { MultiSelect } from "@/components/ui/multi-select";
import { SideListItem } from "@/components/ui/side-list";
import { StatFilter } from "@/components/ui/stat-filter";
import { EmptyState, Spinner } from "@/components/ui/states";
import type { TaskDefaults } from "@/features/tasks/api";
import { NewTaskDialog } from "@/features/tasks/NewTaskDialog";
import { ExportButton } from "@/features/reports/ExportButton";
import { PageHeader, Workspace } from "@/layout/Page";
import { formatDate, plural } from "@/lib/format";
import { type Action, byMostOrders, type FollowUp, type FollowUpGroup, MOST_ORDERS, ORIGINS, PAGE_SIZE, type Paged, rangeOf, useFacets, useFilters, usePlan } from "./api";
import { usePanel } from "./panel";
import { ActionBadge, CopyButton, FilterBar, LinkButton, OrderLinks, PlanError, QtyText, RangePicker, ReceiptsLink, SearchBox, Segments, Toggle } from "./parts";

const TABS: { value: Action | ""; label: string }[] = [
  { value: "", label: "All actions" },
  { value: "late", label: "Late delivery" },
  { value: "expedite", label: "Expedite delivery" },
  { value: "purchase", label: "Purchase required" },
  { value: "qc_review", label: "QC hold review" },
  { value: "verify", label: "Verify supply" },
  { value: "data_issue", label: "Data issue" },
];
const MORE = ["category", "origin"];
const KEYS = ["search", "group", ...MORE];
const TASK_TITLE: Record<Action, string> = { late: "Confirm delivery date", expedite: "Expedite", purchase: "Purchase", qc_review: "Review QC hold", verify: "Verify supply", data_issue: "Correct data" };

export function taskFor(x: FollowUp): TaskDefaults {
  return {
    title: [TASK_TITLE[x.action], x.code, x.po && `(${x.po})`].filter(Boolean).join(" "),
    description: `${x.what}\n${x.next_step}`,
    material_code: x.code, material_uom: x.uom, po: x.po ?? "", action: x.action, source_key: x.source_key,
  };
}

export function ProcurementPage() {
  const filters = useFilters();
  const facets = useFacets();
  const open = usePanel((s) => s.open);
  const [task, setTask] = useState<TaskDefaults | null>(null);
  const range = rangeOf(filters);
  const { first, last } = range;
  const sort = filters.get("sort");
  const byOrders = byMostOrders(sort);
  const mode = filters.get("mode") === "material" ? "material" : "supplier";
  const action = filters.get("action");
  const group = filters.get("group");
  const list = usePlan<Paged<FollowUp, { action_counts: Partial<Record<Action, number>>; groups: FollowUpGroup[] }>>("procurement/actions", {
    first, last, mode, action, group, sort, search: filters.get("search"), category: filters.all("category"), origin: filters.all("origin"), page: filters.page, page_size: PAGE_SIZE,
  });
  const counts = list.data?.action_counts ?? {};
  const all = Object.values(counts).reduce((a, b) => a + b, 0);

  const columns = useMemo<GridColumn<FollowUp>[]>(() => {
    const at = { first, last, granularity: "month" as const };
    const when = (id: string, header: string, get: (x: FollowUp) => string | null, extra?: (x: FollowUp) => React.ReactNode): GridColumn<FollowUp> => ({
      id, header, sort: id, width: extra ? 176 : 124, copy: get, cell: (x) => <span className="num">{formatDate(get(x))}{extra?.(x)}</span>,
    });
    return [
      {
        id: "code", header: "Material", sort: "code", width: 230, pinned: true, copy: (x) => x.code,
        cell: (x) => <span className="flex items-center justify-between *:min-h-6"><LinkButton title={x.name} onClick={() => open({ kind: "material", code: x.code, uom: x.uom, range: at })}>{x.code}</LinkButton><CopyButton small value={x.code} /></span>,
      },
      { id: "action", header: "Action", sort: "action", width: 136, copy: (x) => x.action, cell: (x) => <ActionBadge action={x.action} /> },
      { id: "quantity", header: "Quantity", sort: "quantity", width: 120, align: "right", copy: (x) => x.quantity, cell: (x) => x.action === "verify" ? <span className="text-muted">See reason</span> : <><QtyText value={x.quantity} /> <span className="text-xs text-muted">{x.uom}</span></> },
      { id: "affected", header: "Orders", sort: "affected_count", width: 84, align: "right", copy: (x) => String(x.affected_count), cell: (x) => x.affected_count },
      { id: "supplier", header: "Supplier", sort: "supplier", width: 220, copy: (x) => x.supplier, cell: (x) => <span title={x.supplier}>{x.supplier === "Unassigned" ? <span className="text-muted">Unassigned</span> : x.supplier}</span> },
      { id: "po", header: "Purchase order", sort: "po", width: 150, copy: (x) => x.po, cell: (x) => (x.po ? <span className="flex items-center justify-between *:min-h-6"><ReceiptsLink by="po" value={x.po} range={at} go={open} /><CopyButton small value={x.po} /></span> : "—") },
      when("earliest_need", "First needed", (x) => x.earliest_need),
      when("target_date", "Receive by", (x) => x.target_date, (x) => x.target_passed && <Badge tone="danger" className="ml-1">Passed</Badge>),
      {
        id: "task", header: "Task", width: 170,
        cell: (x) => x.task
          ? <LinkButton title={`Pending with ${x.task.assignee}`} onClick={() => open({ kind: "task", id: x.task!.id, title: x.code })}>With {x.task.assignee}</LinkButton>
          : <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => setTask(taskFor(x))} aria-label={`Create task for ${x.code} ${x.po ?? ""}`.trim()}><ListPlus /> Create task</Button>,
      },
      when("scheduled", "Scheduled", (x) => x.scheduled),
      when("usable", "Usable", (x) => x.usable),
      { id: "days", header: "Days late", sort: "days", width: 96, align: "right", copy: (x) => (x.days === null ? null : String(x.days)), cell: (x) => x.days ?? "—" },
      { id: "open_qty", header: "Open quantity", sort: "open_qty", width: 124, align: "right", copy: (x) => x.open_qty, cell: (x) => <QtyText value={x.open_qty} /> },
      { id: "transfer", header: "Transfer", width: 150, copy: (x) => x.transfer, cell: (x) => x.transfer ?? "—" },
      { id: "origin", header: "Origin", width: 100, copy: (x) => x.origin, cell: (x) => (x.origin === "Unassigned" ? "—" : x.origin) },
      { id: "name", header: "Description", sort: "name", width: 240, copy: (x) => x.name, cell: (x) => <span title={x.name}>{x.name || "—"}</span> },
    ];
  }, [open, first, last]);

  return (
    <>
      <PageHeader description="What to chase, buy or check for the selected period, with the reason and the next step." actions={<ExportButton report="procurement" period={range} sort={sort} filters={{ ...filters.pick(["search", "category", "origin", "action"]), ...(group && (mode === "supplier" ? { supplier: [group] } : { group: [group] })) }} />} />
      <StatFilter
        label="Filter by action"
        options={TABS.map((t) => ({ key: t.value, label: t.label, count: t.value ? counts[t.value] ?? 0 : all }))}
        isOn={(key) => action === key}
        onToggle={(key) => filters.set({ action: key, group: null })}
      />
      <Workspace>
        <FilterBar
          {...filters.bar(KEYS, MORE)}
          more={
            <>
              <MultiSelect label="Category" options={facets.data?.categories ?? []} value={filters.all("category")} onChange={(category) => filters.set({ category })} />
              <MultiSelect label="Origin" options={ORIGINS} value={filters.all("origin")} onChange={(origin) => filters.set({ origin })} />
            </>
          }
        >
          <SearchBox label="Search follow-up" placeholder="Material, supplier, PO or order" value={filters.get("search")} onChange={(search) => filters.set({ search })} />
          <RangePicker range={range} filters={filters} granularity={false} />
        </FilterBar>
        {list.isPending ? <Spinner label="Calculating actions for this period" /> : list.isError ? <PlanError error={list.error} onRetry={() => list.refetch()} /> : (
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <div className="flex shrink-0 flex-col border-b border-border px-4 py-2 md:px-5 lg:w-64 lg:border-b-0 lg:border-r lg:pr-4">
              <Segments label="Group by" value={mode} onChange={(m) => filters.set({ mode: m, group: null })} options={[{ value: "supplier", label: "By supplier" }, { value: "material", label: "By material" }]} />
              <div className="-ml-1 mt-1"><Toggle label="Most waiting orders first" on={byOrders} onChange={(on) => filters.set({ sort: on ? MOST_ORDERS : null })} /></div>
              <ul aria-label={mode === "supplier" ? "Suppliers" : "Materials"} className="-mx-2 mt-2 max-h-44 overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
                {[{ key: "", label: mode === "supplier" ? "All suppliers" : "All materials", note: "", lines: list.data.groups.reduce((n, g) => n + g.lines, 0), orders: undefined }, ...list.data.groups].map((g) => (
                  <li key={g.key} style={{ contentVisibility: "auto", containIntrinsicSize: "auto 28px" }}>
                    <SideListItem on={group === g.key} count={byOrders ? g.orders : g.lines} title={[g.note || g.label, g.orders !== undefined && `${plural(g.lines, "line")}, ${plural(g.orders, "order")}`].filter(Boolean).join("\n")} onClick={() => filters.set({ group: g.key })}>{g.label}</SideListItem>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <DataGrid
                caption="Follow-up actions"
                storageKey="procurement"
                columns={columns}
                rows={list.data.results}
                rowKey={(x) => x.id}
                rowLabel={(x) => [x.code, x.po].filter(Boolean).join(" ")}
                sort={sort}
                onSort={(s) => filters.set({ sort: s })}
                busy={list.isPlaceholderData}
                selectable="codes"
                note={byOrders ? "Counts beside the table are the different orders that count on these lines." : "Counts are follow-up lines. One material can need several."}
                empty={<EmptyState title="Nothing to follow up for this selection" />}
                expanded={(x) => (
                  <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                    <div><dt className="text-xs text-muted">What happened</dt><dd className="mt-0.5">{x.what}</dd></div>
                    <div><dt className="text-xs text-muted">Next step</dt><dd className="mt-0.5 font-medium">{x.next_step}</dd></div>
                    <div className="sm:col-span-2"><dt className="text-xs text-muted">Affected orders ({x.affected_count}{x.affected_count > x.affected_orders.length ? `, first ${x.affected_orders.length} listed` : ""})</dt><dd className="mt-0.5"><OrderLinks orders={x.affected_orders.map((ref) => ({ ref }))} onOpen={(ref) => open({ kind: "order", ref, range })} /></dd></div>
                  </dl>
                )}
                footer={<Pager page={filters.page} count={list.data.count} pageSize={PAGE_SIZE} noun="lines" onPage={(p) => filters.set({ page: String(p) })} />}
              />
            </div>
          </div>
        )}
      </Workspace>
      {task && <NewTaskDialog defaults={task} onClose={() => setTask(null)} />}
    </>
  );
}
