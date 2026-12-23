import * as Popover from "@radix-ui/react-popover";
import { CircleHelp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useShownSnapshot } from "@/features/datacenter/Freshness";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Meaning } from "./meanings";

function Source() {
  const date = useShownSnapshot()?.batch?.snapshot_date;
  return date ? <p className="text-xs text-muted">Source: Odoo exports of {formatDate(date)}</p> : null;
}

/**
 * The sign beside a number that says what it counts. Resting the mouse on it shows the card, a press keeps it open.
 * It stands beside the link of the number, never inside it. The sign shows while the mouse is on its `hd-fig`.
 */
export function Explain({ label, counts, rule, note, className }: Meaning & { label: string; /** About the number on screen. */ note?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const kept = useRef(false);
  const returnFocus = useRef(false);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const later = (to: boolean, ms: number) => (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (kept.current) return;
      returnFocus.current = false;
      setOpen(to);
    }, ms);
  };
  const leave = later(false, 200);
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        window.clearTimeout(timer.current);
        returnFocus.current = kept.current;
        kept.current = next;
        setOpen(next);
      }}
    >
      <Popover.Trigger
        className={cn("hd-how shrink-0 [&_svg]:size-3.5", className)}
        aria-label={`What this counts: ${label}`}
        onPointerEnter={later(true, 250)}
        onPointerLeave={leave}
        onClick={(e) => {
          if (!open || kept.current) return;
          // Already open under the mouse: the press keeps it instead of closing it.
          e.preventDefault();
          kept.current = true;
        }}
      >
        <CircleHelp aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          collisionPadding={8}
          aria-label={`What this counts: ${label}`}
          className="hd-float z-50 p-3"
          onPointerEnter={() => window.clearTimeout(timer.current)}
          onPointerLeave={leave}
          onOpenAutoFocus={(e) => !kept.current && e.preventDefault()}
          onCloseAutoFocus={(e) => !returnFocus.current && e.preventDefault()}
        >
          <div className="hd-explain text-[13px]">
            <strong>{label}</strong>
            <p>{counts}</p>
            {rule && <p className="text-muted">{rule}</p>}
            {note && <p>{note}</p>}
            <Source />
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
