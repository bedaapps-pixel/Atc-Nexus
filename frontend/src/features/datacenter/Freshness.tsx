import { DatabaseZap, RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { useMe } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { formatDate, formatDateTime } from "@/lib/format";
import { exclusionsPending, useActiveSnapshot, useAdoptRevision, useViewedRevision } from "./api";

/** Active snapshot for this tab; the first answer becomes the revision the tab shows. */
export function useFreshness() {
  const { data: me } = useMe();
  const active = useActiveSnapshot(!!me?.capabilities.includes("view_plan"));
  const viewing = useViewedRevision((s) => s.viewing);
  const setViewing = useViewedRevision((s) => s.setViewing);
  const revision = active.data?.revision;

  useEffect(() => {
    if (viewing === null && revision !== undefined) setViewing(revision);
  }, [viewing, revision, setViewing]);

  const stale = viewing !== null && revision !== undefined && revision !== viewing;
  return { active: active.data, viewing, stale };
}

export function SnapshotChip() {
  const { active, viewing } = useFreshness();
  const batch = active?.batch;
  if (!active) return null;
  if (!batch) {
    return (
      <Tooltip content="No planning data has been published yet">
        <span className="hidden items-center gap-1.5 rounded-md px-1.5 py-1 text-[13px] sm:inline-flex" tabIndex={0}>
          <DatabaseZap className="size-3.5" aria-hidden /> No published data
        </span>
      </Tooltip>
    );
  }
  return (
    <Tooltip
      content={`Publication ${batch.publication}, revision ${viewing ?? active.revision}. Published ${formatDateTime(batch.published_at)}${batch.published_by ? ` by ${batch.published_by}` : ""}.`}
    >
      <span
        className="hidden items-center gap-1.5 rounded-md px-1.5 py-1 text-[13px] sm:inline-flex"
        tabIndex={0}
        data-testid="snapshot-chip"
      >
        <DatabaseZap className="size-3.5 text-brand" aria-hidden />
        <span className="max-xl:sr-only">Snapshot</span>
        <span className="num font-medium text-text">{formatDate(batch.snapshot_date)}</span>
      </span>
    </Tooltip>
  );
}

export function StaleBanner() {
  const { active, stale } = useFreshness();
  const adopt = useAdoptRevision();
  if (!stale && exclusionsPending(active)) {
    return (
      <p role="status" className="shrink-0 border-b border-border bg-surface-2 px-4 py-2 text-[13px] text-muted md:px-6">
        Global exclusions changed. Order readiness is being updated and will refresh here by itself.
      </p>
    );
  }
  if (!stale || !active) return null;
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-warning/40 bg-[color-mix(in_srgb,var(--warning)_12%,var(--surface))] px-4 py-2 text-[13px] md:px-6">
      <p>
        <span className="font-medium">Newer planning data was published</span>
        {active.batch ? (
          <span className="text-muted">, snapshot {formatDate(active.batch.snapshot_date)}{active.batch.published_by ? `, by ${active.batch.published_by}` : ""}.</span>
        ) : null}{" "}
        <span className="text-muted">This screen still shows the earlier data.</span>
      </p>
      <Button size="sm" onClick={() => adopt(active.revision)}>
        <RefreshCw /> Refresh data
      </Button>
    </div>
  );
}
