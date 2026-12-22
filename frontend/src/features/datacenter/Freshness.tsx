import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useMe } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { daysOld, formatDate, formatDateTime } from "@/lib/format";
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

/** The data on screen: when it was taken, which revision it is, and who published it when. */
export function Freshness() {
  const { active, viewing } = useFreshness();
  const [shown, setShown] = useState(active);
  // While newer data waits behind the refresh banner, this keeps describing the data still on screen.
  if (active && active !== shown && (!shown || active.revision === viewing)) setShown(active);
  if (!shown) return null;
  const batch = shown.batch;
  if (!batch) return <p className="hidden pr-2 text-xs text-muted sm:block">No published data</p>;
  const age = daysOld(batch.snapshot_date);
  return (
    <div data-testid="freshness" className="hidden whitespace-nowrap pr-2 text-right text-xs leading-4 text-muted sm:block md:border-r md:border-border md:pr-4">
      <p>Snapshot <span className="num font-semibold text-text">{formatDate(batch.snapshot_date)}</span>, {age === 0 ? "taken today" : `${age} day${age === 1 ? "" : "s"} old`}</p>
      <p className="num hidden lg:block">Revision {shown.revision}, published {formatDateTime(batch.published_at)}{batch.published_by && <span className="hidden xl:inline"> by {batch.published_by}</span>}</p>
    </div>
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
