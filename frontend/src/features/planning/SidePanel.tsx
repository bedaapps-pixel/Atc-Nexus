import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowLeft, ExternalLink, ListPlus, Maximize2, Minimize2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { FavoriteButton } from "@/features/favorites/FavoriteButton";
import type { TaskDefaults } from "@/features/tasks/api";
import { NewTaskDialog } from "@/features/tasks/NewTaskDialog";
import { TaskView } from "@/features/tasks/TaskView";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MaterialView } from "./MaterialView";
import { OrderView } from "./OrderView";
import { type PanelEntry, usePanel } from "./panel";
import { CopyButton } from "./parts";
import { PeriodView } from "./PeriodView";
import { ReceiptsView } from "./ReceiptsView";

function titleOf(e: PanelEntry): { kind: string; title: string; copy: string } {
  if (e.kind === "task") return { kind: "Task", title: e.title, copy: e.title };
  if (e.kind === "order") return { kind: "Manufacturing order", title: e.ref, copy: e.ref };
  if (e.kind === "receipts") return { kind: e.by === "po" ? "Purchase order" : "Supplier", title: e.value, copy: e.value };
  if (e.kind === "material") return { kind: `Material, ${e.uom}`, title: e.code, copy: e.code };
  return { kind: `Balance explained, period from ${formatDate(e.start)}`, title: e.code, copy: e.code };
}

export function materialUrl(e: { code: string; uom: string }): string {
  return `/explorer/material?${new URLSearchParams({ code: e.code, uom: e.uom })}`;
}

export function SidePanel() {
  const { stack, wide, push, back, close, toggleWide } = usePanel();
  const scroller = useRef<HTMLDivElement>(null);
  const [task, setTask] = useState<TaskDefaults | null>(null);
  const { pathname } = useLocation();
  const entry = stack.at(-1);
  const key = entry ? JSON.stringify({ ...entry, scroll: 0 }) + stack.length : "";

  // Following a link out of the panel leaves the page it was opened from.
  useEffect(() => close, [pathname, close]);
  useLayoutEffect(() => {
    if (scroller.current && entry) scroller.current.scrollTop = entry.scroll;
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- only when another entry is shown

  if (!entry) return null;
  const t = titleOf(entry);
  const go = (next: PanelEntry) => push(next, scroller.current?.scrollTop ?? 0);
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && close()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const { opener } = usePanel.getState();
            if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
          }}
          className={cn("fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-border bg-surface shadow-2xl outline-none", wide ? "sm:max-w-[min(96vw,90rem)]" : "sm:max-w-3xl xl:max-w-4xl")}
        >
          <header className="flex items-center gap-1 border-b border-border px-3 py-2">
            {stack.length > 1 && <Button variant="ghost" size="icon" onClick={back} aria-label="Back"><ArrowLeft /></Button>}
            <div className="min-w-0 flex-1 px-1">
              <p className="truncate text-xs text-muted">{t.kind}</p>
              <DialogPrimitive.Title className="truncate text-base font-semibold">{t.title}</DialogPrimitive.Title>
            </div>
            <CopyButton value={t.copy} />
            {entry.kind === "order" && <FavoriteButton item={{ kind: "order", key: entry.ref }} label={entry.ref} />}
            {(entry.kind === "material" || entry.kind === "period") && <FavoriteButton item={{ kind: "material", key: entry.code, uom: entry.uom }} label={entry.code} />}
            {entry.kind !== "task" && (
              <Button variant="ghost" size="icon" aria-label="Create task" onClick={() => setTask(entry.kind === "order" ? { title: `Follow up ${entry.ref}`, order_ref: entry.ref } : entry.kind === "receipts" ? { title: `Follow up ${entry.value}`, po: entry.by === "po" ? entry.value : "" } : { title: `Follow up ${entry.code}`, material_code: entry.code, material_uom: entry.uom })}><ListPlus /></Button>
            )}
            {(entry.kind === "material" || entry.kind === "period") && (
              <Button asChild variant="ghost" size="icon"><Link to={materialUrl(entry)} aria-label="Open in Material Explorer"><ExternalLink /></Link></Button>
            )}
            <Button variant="ghost" size="icon" className="hidden sm:inline-flex" onClick={toggleWide} aria-label={wide ? "Make narrower" : "Make wider"}>{wide ? <Minimize2 /> : <Maximize2 />}</Button>
            <DialogPrimitive.Close asChild><Button variant="ghost" size="icon" aria-label="Close"><X /></Button></DialogPrimitive.Close>
          </header>
          <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto p-4" key={key}>
            {entry.kind === "material" && <MaterialView code={entry.code} uom={entry.uom} range={entry.range} go={go} />}
            {entry.kind === "order" && <OrderView orderRef={entry.ref} range={entry.range} go={go} />}
            {entry.kind === "receipts" && <ReceiptsView by={entry.by} value={entry.value} range={entry.range} go={go} />}
            {entry.kind === "task" && <TaskView id={entry.id} go={go} />}
            {entry.kind === "period" && <PeriodView {...entry} go={go} />}
          </div>
          {task && <NewTaskDialog defaults={task} onClose={() => setTask(null)} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
