import * as Popover from "@radix-ui/react-popover";
import { ChevronDown, ChevronUp, Columns3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReportColumn } from "./api";

/** Which columns the workbook has, and in what order. Chosen columns are listed first. */
export function ColumnPicker({ columns, chosen, onChange }: { columns: ReportColumn[]; chosen: string[]; onChange: (chosen: string[]) => void }) {
  const byId = new Map(columns.map((c) => [c.id, c]));
  const picked = chosen.flatMap((id) => byId.get(id) ?? []);
  const others = columns.filter((c) => !chosen.includes(c.id));
  const move = (id: string, by: number) => {
    const next = chosen.filter((c) => c !== id);
    next.splice(chosen.indexOf(id) + by, 0, id);
    onChange(next);
  };
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button variant="secondary"><Columns3 /> Columns ({picked.length})</Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={4} aria-label="Report columns" className="z-50 max-h-[70vh] w-80 overflow-y-auto rounded-md border border-border bg-surface p-2 shadow-lg">
          {[...picked, ...others].map((c) => {
            const at = chosen.indexOf(c.id);
            return (
              <div key={c.id} className="flex items-center gap-1 rounded px-2 py-1 text-sm hover:bg-surface-2">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                  <input type="checkbox" className="size-4 accent-primary" checked={at >= 0} disabled={c.required} onChange={(e) => onChange(e.target.checked ? [...chosen, c.id] : chosen.filter((id) => id !== c.id))} />
                  <span className="truncate">{c.label}{c.by_period && <> <span className="text-muted">(each period)</span></>}</span>
                </label>
                {at > 0 && (
                  <>
                    <button type="button" disabled={at === 1} onClick={() => move(c.id, -1)} aria-label={`Move ${c.label} earlier`} className="rounded p-1 text-muted hover:text-text disabled:opacity-30"><ChevronUp className="size-4" /></button>
                    <button type="button" disabled={at === chosen.length - 1} onClick={() => move(c.id, 1)} aria-label={`Move ${c.label} later`} className="rounded p-1 text-muted hover:text-text disabled:opacity-30"><ChevronDown className="size-4" /></button>
                  </>
                )}
              </div>
            );
          })}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
