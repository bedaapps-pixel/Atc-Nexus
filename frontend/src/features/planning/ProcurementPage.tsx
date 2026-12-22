import { ListPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataGrid, type GridColumn, Pager } from "@/components/ui/data-grid";
import { MultiSelect } from "@/components/ui/multi-select";
import { Card, EmptyState, Spinner } from "@/components/ui/states";
import type { TaskDefaults } from "@/features/tasks/api";
import { NewTaskDialog } from "@/features/tasks/NewTaskDialog";
import { ExportButton } from "@/features/reports/ExportButton";
import { PageHeader } from "@/layout/AppShell";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type Action, type FollowUp, type FollowUpGroup, ORIGINS, PAGE_SIZE, type Paged, rangeOf, useFacets, useFilters, usePlan } from "./api";
import { OrderLinks } from "./MaterialView";
import { usePanel } from "./panel";
import { ActionBadge, CopyButton, FilterBar, LinkButton, PlanError, QtyText, RangePicker, SearchBox, Segments } from "./parts";

const TABS: { value: Action | ""; label: string }[] = [
  { value: "", label: "All actions" },
  { value: "late", label: "Late delivery" },
  { value: "expedite", label: "Expedite delivery" },
  { value: "purchase", label: "Purchase required" },
  { value: "qc_review", label: "QC hold review" },
  { value: "verify", label: "Verify supply" },
  { value: "data_issue", label: "Data issue" },
];
const KEYS = ["search", "category", "origin", "group"];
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
        id: "code", header: "Material", sort: "code", width: 180, pinned: true, copy: (x) => x.code,
        cell: (x) => <span className="flex items-center justify-between"><LinkButton title={x.name} onClick={() => open({ kind: "material", code: x.code, uom: x.uom, range: at })}>{x.code}</LinkButton><CopyButton small value={x.code} /></span>,
      },
      { id: "action", header: "Action", sort: "action", width: 136, copy: (x) => x.action, cell: (x) => <ActionBadge action={x.action} /> },
      { id: "quantity", header: "Quantity", sort: "quantity", width: 120, align: "right", copy: (x) => x.quantity, cell: (x) => x.action === "verify" ? <span className="text-muted">See reason</span> : <><QtyText value={x.quantity} /> <span className="text-xs text-muted">{x.uom}</span></> },
      { id: "supplier", header: "Supplier", sort: "supplier", width: 190, copy: (x) => x.supplier, cell: (x) => <span title={x.supplier}>{x.supplier === "Unassigned" ? <span className="text-muted">Unassigned</span> : x.supplier}</span> },
      { id: "po", header: "Purchase order", sort: "po", width: 150, copy: (x) => x.po, cell: (x) => (x.po ? <span className="flex items-center justify-between"><LinkButton onClick={() => open({ kind: "receipts", by: "po", value: x.po!, range: at })}>{x.po}</LinkButton><CopyButton small value={x.po} /></span> : "—") },
      when("earliest_need", "First needed", (x) => x.earliest_need),
      when("target_date", "Receive by", (x) => x.target_date, (x) => x.target_passed && <Badge tone="danger" className="ml-1">Passed</Badge>),
      { id: "affected", header: "Orders", sort: "affected_count", width: 84, align: "right", copy: (x) => String(x.affected_count), cell: (x) => x.affected_count },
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
      <PageHeader title="Procurement Follow-up" description="What to chase, buy or check for the selected period, with the reason and the next step." actions={<ExportButton report="procurement" period={range} sort={sort} filters={{ ...filters.pick(["search", "category", "origin", "action"]), ...(group && (mode === "supplier" ? { supplier: [group] } : { group: [group] })) }} />} />
      <div role="group" aria-label="Filter by action" className="mb-3 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.value} type="button" aria-pressed={action === t.value} onClick={() => filters.set({ action: t.value, group: null })} className={cn("flex items-center gap-2 rounded-lg border bg-surface px-3 py-2 text-sm hover:bg-surface-2", action === t.value ? "border-primary ring-1 ring-primary" : "border-border")}>
            <span className="num font-semibold">{(t.value ? counts[t.value] ?? 0 : all).toLocaleString("en-US")}</span>{" "}
            <span className="text-muted">{t.label}</span>
          </button>
        ))}
      </div>
      <Card>
        <FilterBar active={KEYS.some((k) => filters.get(k))} onClear={() => filters.clear(KEYS)}>
          <SearchBox label="Search follow-up" placeholder="Material, supplier, PO or order" value={filters.get("search")} onChange={(search) => filters.set({ search })} />
          <RangePicker range={range} filters={filters} granularity={false} />
          <MultiSelect label="Category" options={facets.data?.categories ?? []} value={filters.all("category")} onChange={(category) => filters.set({ category })} />
          <MultiSelect label="Origin" options={ORIGINS} value={filters.all("origin")} onChange={(origin) => filters.set({ origin })} />
        </FilterBar>
        {list.isPending ? <Spinner label="Calculating actions for this period" /> : list.isError ? <PlanError error={list.error} onRetry={() => list.refetch()} /> : (
          <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
            <div className="border-b border-border p-3 lg:border-b-0 lg:border-r">
              <Segments label="Group by" value={mode} onChange={(m) => filters.set({ mode: m, group: null })} options={[{ value: "supplier", label: "By supplier" }, { value: "material", label: "By material" }]} />
              <ul aria-label={mode === "supplier" ? "Suppliers" : "Materials"} className="mt-2 max-h-44 overflow-y-auto lg:max-h-[calc(100dvh-17rem)]">
                {[{ key: "", label: mode === "supplier" ? "All suppliers" : "All materials", note: "", lines: list.data.groups.reduce((n, g) => n + g.lines, 0) }, ...list.data.groups].map((g) => (
                  <li key={g.key} style={{ contentVisibility: "auto", containIntrinsicSize: "auto 34px" }}>
                    <button type="button" aria-pressed={group === g.key} title={g.note || g.label} onClick={() => filters.set({ group: g.key })} className={cn("flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-surface-2", group === g.key && "bg-surface-2 font-medium text-primary")}>
                      <span className="truncate">{g.label}</span>{" "}
                      <span className="num shrink-0 text-xs text-muted">{g.lines.toLocaleString("en-US")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div className="min-w-0">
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
                toolbar="Counts are follow-up lines. One material can need several."
                empty={<EmptyState title="Nothing to follow up for this selection" />}
                expanded={(x) => (
                  <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                    <div><dt className="text-xs text-muted">What happened</dt><dd className="mt-0.5">{x.what}</dd></div>
                    <div><dt className="text-xs text-muted">Next step</dt><dd className="mt-0.5 font-medium">{x.next_step}</dd></div>
                    <div className="sm:col-span-2"><dt className="text-xs text-muted">Affected orders ({x.affected_count}{x.affected_count > x.affected_orders.length ? `, first ${x.affected_orders.length} listed` : ""})</dt><dd className="mt-0.5"><OrderLinks refs={x.affected_orders} onOpen={(ref) => open({ kind: "order", ref, range })} /></dd></div>
                  </dl>
                )}
              />
              <Pager page={filters.page} count={list.data.count} pageSize={PAGE_SIZE} noun="lines" onPage={(p) => filters.set({ page: String(p) })} />
            </div>
          </div>
        )}
      </Card>
      {task && <NewTaskDialog defaults={task} onClose={() => setTask(null)} />}
    </>
  );
}
