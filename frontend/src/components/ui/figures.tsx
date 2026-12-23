import { cn } from "@/lib/utils";

/** A row of totals. A tone colours a total only when there is something to count; `onToggle` makes it filter the list below. */
export function Figures({ items, className }: { items: { label: string; value: number | null | undefined; tone?: string; on?: boolean; onToggle?: () => void }[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-4", className)}>
      {items.map((i) => (
        <div key={i.label} className={cn("relative bg-surface px-4 py-3", i.on && "bg-chosen", i.onToggle && !i.on && "hover:bg-surface-2")}>
          <dt className="text-xs text-muted">
            {i.onToggle ? <button type="button" aria-pressed={i.on} onClick={i.onToggle} className="after:absolute after:inset-0">{i.label}</button> : i.label}
          </dt>
          <dd className={cn("num mt-0.5 hd-figure", i.value && i.tone)}>{i.value == null ? "—" : i.value.toLocaleString("en-US")}</dd>
        </div>
      ))}
    </dl>
  );
}
