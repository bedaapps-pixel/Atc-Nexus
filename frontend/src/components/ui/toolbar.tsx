import { createContext, useContext, useState } from "react";
import { cn } from "@/lib/utils";

const Slot = createContext<{ slot: HTMLElement | null; setSlot: (el: HTMLElement | null) => void } | null>(null);

/** Lets a table put its own controls at the end of the toolbar above it. */
export function ToolbarScope({ children }: { children: React.ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return <Slot.Provider value={{ slot, setSlot }}>{children}</Slot.Provider>;
}

export const useToolbarSlot = () => useContext(Slot)?.slot ?? null;

/** Search and filters in one wrapping row above a table. */
export function Toolbar({ children, className }: { children: React.ReactNode; className?: string }) {
  const scope = useContext(Slot);
  return (
    <div className="flex shrink-0 items-start gap-2 border-b border-border px-4 py-2 md:px-6">
      <div className={cn("flex min-w-0 flex-1 flex-wrap items-center gap-2", className)}>{children}</div>
      {scope && <div ref={scope.setSlot} className="shrink-0" />}
    </div>
  );
}
