import * as Popover from "@radix-ui/react-popover";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { inputClass } from "./input";

interface Props {
  label: string;
  options: (string | { value: string; label: string })[];
  value: string[];
  onChange: (value: string[]) => void;
}

/** Searchable checkbox list for filters. The button always names the filter and how many are chosen. */
export function MultiSelect({ label, options, value, onChange }: Props) {
  const [search, setSearch] = useState("");
  const items = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  const term = search.trim().toLowerCase();
  const shown = items.filter((o) => o.label.toLowerCase().includes(term)).slice(0, 200);
  const only = value.length === 1 ? items.find((o) => o.value === value[0])?.label ?? value[0] : null;
  return (
    <Popover.Root onOpenChange={(open) => !open && setSearch("")}>
      <Popover.Trigger asChild>
        <button type="button" className={cn(inputClass, "flex w-auto max-w-60 items-center justify-between gap-1.5 pr-2 text-left hover:bg-surface-2", value.length > 0 && "border-action bg-surface-2 font-medium")}>
          <span className="truncate">{value.length === 0 ? label : only ? `${label}: ${only}` : `${label} (${value.length})`}</span>
          <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={4} aria-label={label} className="z-50 w-72 rounded-lg border border-border bg-surface p-2 shadow-pop">
          {items.length > 8 && (
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={`Search ${label.toLowerCase()}`}
              placeholder="Search"
              className={cn(inputClass, "mb-2")}
            />
          )}
          <div className="max-h-64 overflow-y-auto">
            {shown.length === 0 && <p className="px-2 py-3 text-sm text-muted">No matches</p>}
            {shown.map((o) => (
              <label key={o.value} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 text-sm hover:bg-surface-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-action"
                  checked={value.includes(o.value)}
                  onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((v) => v !== o.value))}
                />
                <span className="min-w-0 break-words">{o.label}</span>
              </label>
            ))}
          </div>
          {value.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="mt-1 w-full rounded px-2 py-1.5 text-left text-sm text-primary hover:bg-surface-2">
              Clear
            </button>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
