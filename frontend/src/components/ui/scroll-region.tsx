import { cn } from "@/lib/utils";

/** Holds a table that can be wider than its place. It takes focus, so the arrow keys scroll it. */
export function ScrollRegion({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return <div className={cn("@container relative overflow-x-auto", className)} tabIndex={0} role="region" aria-label={label}>{children}</div>;
}
