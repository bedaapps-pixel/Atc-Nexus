import { cn } from "@/lib/utils";

export interface StatOption {
  key: string;
  label: string;
  /** Undefined while it is not known yet. */
  count: number | undefined;
  icon?: React.ReactNode;
}

/** Counts that filter the list below them. */
export function StatFilter({ label, options, isOn, onToggle }: { label: string; options: StatOption[]; isOn: (key: string) => boolean; onToggle: (key: string) => void }) {
  return (
    <div role="group" aria-label={label} className="flex shrink-0 overflow-x-auto border-b border-border bg-surface px-2 md:px-3">
      {options.map((o) => {
        const on = isOn(o.key);
        return (
          <button
            key={o.key}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(o.key)}
            className={cn("flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-2 text-[13px] -outline-offset-2 transition-colors", on ? "border-action bg-surface-2 text-text" : "border-transparent text-muted hover:bg-surface-2 hover:text-text")}
          >
            {o.icon}
            <span className="num font-semibold text-text">{o.count?.toLocaleString("en-US") ?? "—"}</span>{" "}
            <span className="whitespace-nowrap">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
