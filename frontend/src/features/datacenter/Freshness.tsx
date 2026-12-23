import * as Popover from "@radix-ui/react-popover";
import { RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { Link } from "react-router";
import { create } from "zustand";
import { useMe } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { daysOld, formatDate, formatDateTime, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type ActiveSnapshot, exclusionsPending, overlapsPending, useActiveSnapshot, useAdoptRevision, useViewedRevision } from "./api";

/** Data older than this many days stands out, with a link to import for those who may. */
const OLD_AFTER_DAYS = 3;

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

/** The last snapshot this tab showed. Kept outside the menu, which pages such as Change password remove. */
const useShown = create<{ snapshot: ActiveSnapshot | null }>(() => ({ snapshot: null }));

/** The snapshot of the numbers on screen. While newer data waits behind the refresh banner, that is still the earlier one. */
export function useShownSnapshot() {
  const { active, viewing } = useFreshness();
  const last = useShown((s) => s.snapshot);
  const current = active && (viewing === null || active.revision === viewing) ? active : null;
  useEffect(() => {
    if (current) useShown.setState({ snapshot: current });
  }, [current]);
  return current ?? (last?.revision === viewing ? last : null);
}

type ActiveBatch = NonNullable<ActiveSnapshot["batch"]>;
const publishedText = (batch: ActiveBatch) => `published ${formatDateTime(batch.published_at)}`;
const byText = (batch: ActiveBatch) => (batch.published_by ? ` by ${batch.published_by}` : "");

/** The data on screen: when it was taken, which revision it is, and who published it when. */
export function Freshness({ narrow, className }: { narrow?: boolean; className?: string }) {
  const mayImport = useMe().data?.capabilities.includes("publish_data");
  const shown = useShownSnapshot();
  if (!shown) return null;
  const batch = shown.batch;
  if (!batch) return <p className={cn("text-xs text-muted", narrow && "text-center", className)}>No published data</p>;
  const age = daysOld(batch.snapshot_date);
  const old = age > OLD_AFTER_DAYS;
  const by = byText(batch);
  return (
    <div className={cn("flex gap-x-2 text-xs leading-4", narrow && "flex-col items-center gap-y-0.5 text-[11px]", className)}>
      <Popover.Root>
        <Popover.Trigger
          data-testid="freshness"
          aria-description="Open the details of the data on screen"
          className={cn("block whitespace-nowrap rounded text-left text-muted hover:text-text max-lg:min-h-6", narrow && "text-center")}
        >
          <span className="sr-only">Snapshot </span><span className={cn("num font-semibold text-text", narrow && "block")}>{formatDate(batch.snapshot_date)}</span>{!narrow && ", "}<span className={cn(old && "font-medium text-warning")}>{age === 0 ? "taken today" : `${plural(age, "day")} old`}</span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content sideOffset={6} collisionPadding={8} aria-label="Data on screen" className="hd-float z-50 max-w-80 space-y-1 px-3 py-2.5 text-[13px]">
            <p>Stock, orders and receipts as they were on <span className="num font-semibold">{formatDate(batch.snapshot_date)}</span>.</p>
            <p className="num text-muted">Revision {shown.revision}, {publishedText(batch)}{by}.</p>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {old && mayImport && <Link to="/data-center" aria-label="Import newer data" className="link relative self-center after:absolute after:-inset-x-1 after:-inset-y-1.5">Import</Link>}
    </div>
  );
}

/** What every user sees at this moment, so an import is never mistaken for a publication. */
export function ActiveData({ className }: { className?: string }) {
  const active = useActiveSnapshot().data;
  if (!active) return null;
  const b = active.batch;
  return (
    <p className={cn("num text-[13px]", className)}>
      {b ? <>Everyone now sees snapshot <strong className="font-semibold">{formatDate(b.snapshot_date)}</strong>, revision {active.revision}, {publishedText(b)}{byText(b)}.</> : "Nothing is published yet, so the planning screens are empty."}
    </p>
  );
}

export function StaleBanner() {
  const { active, stale } = useFreshness();
  const adopt = useAdoptRevision();
  const overlap = overlapsPending(active);
  if (!stale && (overlap || exclusionsPending(active))) {
    return (
      <p role="status" className="shrink-0 border-b border-border bg-surface-2 px-4 py-2 text-[13px] text-muted md:px-5">
        {overlap ? "An MO and PCON overlap approval changed. The planning numbers are being updated." : "Global exclusions changed. Order readiness is being updated and will refresh here by itself."}
      </p>
    );
  }
  if (!stale || !active) return null;
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-warning/40 bg-[color-mix(in_srgb,var(--warning)_12%,var(--surface))] px-4 py-2 text-[13px] md:px-5">
      <p>
        <span className="font-medium">Newer planning data is available</span>
        {active.batch ? (
          <span className="text-muted">, snapshot {formatDate(active.batch.snapshot_date)}{byText(active.batch)}.</span>
        ) : null}{" "}
        <span className="text-muted">This screen still shows the earlier data.</span>
      </p>
      <Button size="sm" onClick={() => adopt(active.revision)}>
        <RefreshCw /> Refresh data
      </Button>
    </div>
  );
}
