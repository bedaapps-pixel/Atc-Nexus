import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataGrid, type GridColumn, Pager } from "@/components/ui/data-grid";
import { MultiSelect } from "@/components/ui/multi-select";
import { StatFilter } from "@/components/ui/stat-filter";
import { EmptyState, Spinner } from "@/components/ui/states";
import { READINESS } from "@/features/datacenter/api";
import { ExportButton } from "@/features/reports/ExportButton";
import { PageHeader, Workspace } from "@/layout/Page";
import { formatDate, formatQty } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type LastMissing, type OrderRow, PAGE_SIZE, type Paged, rangeOf, type Status, useFacets, useFilters, usePlan, withNone } from "./api";
import { useOpenRow, usePanel } from "./panel";
import { FilterBar, LinkButton, PlanError, QtyText, RangePicker, SearchBox, StatusBadge, StatusIcon, Toggle } from "./parts";

const MISSING_KIND = { shortage: { label: "Shortage", tone: "danger" }, timing: { label: "Late supply", tone: "warning" }, uncertain: { label: "Uncertain data", tone: "issue" } } as const;
const MORE = ["group", "sec", "state", "material", "awaiting", "one_blocker", "overlap"];
const KEYS = ["search", "status", ...MORE];

export function ReadinessPage() {
  const filters = useFilters();
  const facets = useFacets();
  const open = usePanel((s) => s.open);
  const range = rangeOf(filters);
  const { first, last } = range;
  const sort = filters.get("sort");
  const statuses = filters.all("status");
  const oneBlocker = filters.get("one_blocker") === "1";
  const orders = usePlan<Paged<OrderRow, { status_counts: Partial<Record<Status, number>> }>>("orders", {
    first, last, sort, search: filters.get("search"), material: filters.get("material"), group: filters.all("group"), sec: filters.all("sec"), state: filters.all("state"),
    status: statuses, awaiting: filters.get("awaiting"), one_blocker: filters.get("one_blocker"), overlap: filters.get("overlap"), page: filters.page, page_size: PAGE_SIZE,
  });

  const columns = useMemo<GridColumn<OrderRow>[]>(() => {
    const at = { first, last, granularity: "month" as const };
    const openOrder = (r: OrderRow) => open({ kind: "order", ref: r.ref, range: at });
    const missing = (id: string, header: string, width: number, cell: (m: LastMissing) => React.ReactNode, copy: (m: LastMissing) => string | null, right = false): GridColumn<OrderRow> => ({
      id, header, width, align: right ? "right" : undefined, copy: (r) => (r.last_missing ? copy(r.last_missing) : null), cell: (r) => (r.last_missing ? cell(r.last_missing) : null),
    });
    const remaining: GridColumn<OrderRow>[] = [
      missing("last_code", "Remaining material", 200, (m) => <LinkButton title={m.name} onClick={() => open({ kind: "material", code: m.code, uom: m.uom, range: at })}>{m.code}</LinkButton>, (m) => m.code),
      missing("last_kind", "Blocked by", 130, (m) => <Badge tone={MISSING_KIND[m.kind].tone}>{MISSING_KIND[m.kind].label}</Badge>, (m) => MISSING_KIND[m.kind].label),
      missing("last_required", "Required", 120, (m) => <><QtyText value={m.required} /> <span className="text-xs text-muted">{m.uom}</span></>, (m) => m.required, true),
      missing("last_qty", "Missing", 120, (m) => <><QtyText value={m.missing} tone="shortage" /> <span className="text-xs text-muted">{m.uom}</span></>, (m) => m.missing, true),
      missing("last_expected", "Expected availability", 160, (m) => <span className="num">{formatDate(m.expected)}</span>, (m) => m.expected),
      missing("last_reason", "Blocking reason", 320, (m) => <span title={m.reasons.join("\n")}>{m.reasons.join(". ") || "—"}</span>, (m) => m.reasons.join(". ")),
    ];
    return [
      { id: "ref", header: "Order", sort: "order_ref", width: 160, pinned: true, copy: (r) => r.ref, cell: (r) => <LinkButton onClick={() => openOrder(r)}>{r.ref}</LinkButton> },
      ...(oneBlocker ? remaining : []),
      { id: "status", header: "Readiness", sort: "status", width: 170, copy: (r) => r.status, cell: (r) => <StatusBadge status={r.status} /> },
      ...(oneBlocker ? [] : [{
        id: "blockers", header: "Blocking materials", sort: "blocker_count", width: 260, copy: (r) => r.blockers.map((b) => b.code).join(", "),
        cell: (r) => r.blocker_count === 0 ? <span className="text-muted">{r.issue_count ? `${r.issue_count} data issue${r.issue_count > 1 ? "s" : ""}` : "—"}</span> : (
          <span className="flex items-center gap-1.5">
            <LinkButton title={r.blockers.map((b) => `${b.code} ${b.name}`).join("\n")} onClick={() => open({ kind: "material", code: r.blockers[0]!.code, uom: r.blockers[0]!.uom, range: at })}>{r.blockers[0]!.code}</LinkButton>
            {r.blocker_count > 1 && <button type="button" onClick={() => openOrder(r)} className="shrink-0 text-xs text-muted hover:underline">and {r.blocker_count - 1} more</button>}
          </span>
        ),
      } satisfies GridColumn<OrderRow>]),
      { id: "product", header: "Product", sort: "product", width: 280, copy: (r) => r.product, cell: (r) => <span title={r.product}>{r.product}</span> },
      { id: "start", header: "Start", sort: "start", width: 112, copy: (r) => r.start, cell: (r) => <span className="num">{formatDate(r.start)}</span> },
      { id: "ready", header: "Expected ready", sort: "ready_date", width: 130, copy: (r) => r.ready_date, cell: (r) => <span className="num">{formatDate(r.ready_date)}</span> },
      { id: "late", header: "Days late", sort: "days_late", width: 96, align: "right", copy: (r) => (r.days_late === null ? null : String(r.days_late)), cell: (r) => <span className={cn(r.days_late ? "font-medium text-warning" : "text-muted")}>{r.days_late ?? "—"}</span> },
      { id: "group", header: "Product group", sort: "product_group", width: 150, copy: (r) => r.product_group, cell: (r) => r.product_group ?? <span className="text-muted">Unassigned</span> },
      { id: "sec", header: "SEC Item", sort: "sec_item", width: 150, copy: (r) => r.sec_item, cell: (r) => <span title={r.sec_source}>{r.sec_item ?? "—"} {r.sec_source !== "Direct" && <span className="text-xs text-muted">{r.sec_source}</span>}</span> },
      { id: "so", header: "Sales order line", sort: "so_line", width: 140, copy: (r) => r.so_line, cell: (r) => r.so_line ?? "—" },
      { id: "qty", header: "Quantity", sort: "order_qty", width: 110, align: "right", copy: (r) => r.order_qty, cell: (r) => <>{formatQty(r.order_qty)} <span className="text-xs text-muted">{r.product_uom}</span></> },
      { id: "state", header: "State", sort: "state", width: 120, copy: (r) => r.state, cell: (r) => r.state },
      {
        id: "notes", header: "Notes", width: 230,
        cell: (r) => (
          <span className="flex gap-1">
            {r.awaiting_confirmation && <Badge tone="warning">Awaiting delivery</Badge>}
            {r.overlap_review && <Badge tone="warning">Overlap</Badge>}
            {r.excluded_codes.length > 0 && <Badge title={r.excluded_codes.join(", ")}>{r.excluded_codes.length} excluded</Badge>}
          </span>
        ),
      },
      { id: "actions", header: "Details", width: 90, cell: (r) => <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => openOrder(r)} aria-label={`Details for ${r.ref}`}>View</Button> },
    ];
  }, [open, first, last, oneBlocker]);

  const current = useOpenRow();
  const counts = orders.data?.status_counts ?? {};
  return (
    <>
      <PageHeader title="MO Readiness" description="Which open orders have their materials. Machine, labour and capacity are not evaluated." actions={<ExportButton report={oneBlocker ? "last-missing" : "mo-readiness"} period={range} sort={sort} filters={filters.pick(oneBlocker ? KEYS.filter((k) => k !== "one_blocker") : KEYS)} />} />
      <StatFilter
        label="Filter by readiness"
        options={READINESS.map((r) => ({ key: r.key, label: r.label, count: counts[r.key] ?? 0, icon: <StatusIcon status={r.key} /> }))}
        isOn={(key) => statuses.includes(key)}
        onToggle={(key) => filters.set({ status: statuses.includes(key) ? statuses.filter((x) => x !== key) : [...statuses, key] })}
      />
      <Workspace>
        <FilterBar
          used={filters.count(MORE)}
          active={filters.count(KEYS) > 0}
          onClear={() => filters.clear(KEYS)}
          more={
            <>
              <SearchBox label="Material code" placeholder="Exact material code" value={filters.get("material")} onChange={(material) => filters.set({ material })} />
              <MultiSelect label="Product group" options={withNone(facets.data?.groups)} value={filters.all("group")} onChange={(group) => filters.set({ group })} />
              <MultiSelect label="SEC Item" options={withNone(facets.data?.sec_items)} value={filters.all("sec")} onChange={(sec) => filters.set({ sec })} />
              <MultiSelect label="State" options={facets.data?.states ?? []} value={filters.all("state")} onChange={(state) => filters.set({ state })} />
              <Toggle label="Awaiting delivery" on={filters.get("awaiting") === "1"} onChange={(on) => filters.set({ awaiting: on ? "1" : null })} />
              <Toggle label="One blocker only" on={filters.get("one_blocker") === "1"} onChange={(on) => filters.set({ one_blocker: on ? "1" : null })} />
              <Toggle label="Overlap to review" on={filters.get("overlap") === "1"} onChange={(on) => filters.set({ overlap: on ? "1" : null })} />
            </>
          }
        >
          <SearchBox label="Search orders" placeholder="Order or product" value={filters.get("search")} onChange={(search) => filters.set({ search })} />
          <RangePicker range={range} filters={filters} granularity={false} />
        </FilterBar>
        {orders.isPending ? <Spinner /> : orders.isError ? <PlanError error={orders.error} onRetry={() => orders.refetch()} /> : (
          <DataGrid
            caption="Manufacturing orders"
            key={oneBlocker ? "one" : "all"}
            storageKey={oneBlocker ? "readiness-one" : "readiness"}
            columns={columns}
            current={current}
            rows={orders.data.results}
            rowKey={(r) => r.ref}
            sort={sort}
            onSort={(s) => filters.set({ sort: s })}
            busy={orders.isPlaceholderData}
            selectable="order numbers"
            note={oneBlocker ? "Missing is what no supply covers by the Start date, or what is not in stock when that date has passed." : "Orders whose Start date has passed are listed in the snapshot month."}
            footer={<Pager page={filters.page} count={orders.data.count} pageSize={PAGE_SIZE} noun="orders" onPage={(p) => filters.set({ page: String(p) })} />}
            empty={<EmptyState title="No matching orders" />}
          />
        )}
      </Workspace>
    </>
  );
}
