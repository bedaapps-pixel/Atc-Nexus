import { cn } from "@/lib/utils";

/** A row of plain totals. A tone colours a total only when there is something to count. */
export function Figures({ items, className }: { items: { label: string; value: number | null | undefined; tone?: string }[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-4", className)}>
      {items.map((i) => (
        <div key={i.label} className="bg-surface px-4 py-3">
          <dt className="text-xs text-muted">{i.label}</dt>
          <dd className={cn("num mt-0.5 text-xl font-semibold", i.value && i.tone)}>{i.value == null ? "—" : i.value.toLocaleString("en-US")}</dd>
        </div>
      ))}
    </dl>
  );
}
