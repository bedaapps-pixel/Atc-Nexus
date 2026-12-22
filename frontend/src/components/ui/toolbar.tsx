import { createContext, useContext, useState } from "react";
import { cn } from "@/lib/utils";

const Slot = createContext<{ slot: HTMLElement | null; setSlot: (el: HTMLElement | null) => void } | null>(null);

/** Lets the page header and the table put their own controls at the end of the toolbar between them. */
export function ToolbarScope({ children }: { children: React.ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return <Slot.Provider value={{ slot, setSlot }}>{children}</Slot.Provider>;
}

export const useToolbarSlot = () => useContext(Slot)?.slot ?? null;

/** Search and filters in one wrapping row above a table. */
export function Toolbar({ children, className }: { children: React.ReactNode; className?: string }) {
  const scope = useContext(Slot);
  return (
    <div className="@container shrink-0 border-b border-border bg-surface px-4 py-2 md:px-5">
      <div className="flex flex-wrap items-start gap-2 @xl:flex-nowrap">
        <div className={cn("contents min-w-0 flex-1 flex-wrap items-center gap-2 @xl:flex", className)}>{children}</div>
        {scope && <div ref={scope.setSlot} className="flex shrink-0 items-center gap-2 empty:hidden" />}
      </div>
    </div>
  );
}
