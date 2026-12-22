import * as Popover from "@radix-ui/react-popover";
import { Info } from "lucide-react";
import { createPortal } from "react-dom";
import { useToolbarSlot } from "@/components/ui/toolbar";
import { cn } from "@/lib/utils";
import { useAnnouncePage } from "./page-info";

interface HeaderProps {
  /** Without it the page has the name of its menu entry. */
  title?: string;
  /** The page is one record, so its name is shown: the menu does not say which record is open. */
  record?: boolean;
  description?: string;
  actions?: React.ReactNode;
}

/**
 * The menu already marks the open page, so its name is not repeated on the screen. On a list screen the actions join
 * the toolbar, with the description behind a small sign; other pages get one line for both.
 */
export function PageHeader({ title, record = false, description, actions }: HeaderProps) {
  const toolbar = useToolbarSlot();
  useAnnouncePage(title, record);
  if (toolbar) {
    return createPortal(<div className={cn("order-last flex items-center gap-2", !actions && "max-sm:hidden")}>{description && <About text={description} />}{actions}</div>, toolbar);
  }
  return (
    <div className={cn("flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 px-3 md:px-5", record ? "min-h-12 border-b border-border bg-surface py-2" : "pt-3")}>
      <div className="flex min-w-0 items-baseline gap-3">
        {record && <h1 className="truncate max-lg:hidden text-[17px] font-semibold leading-6 tracking-[-0.015em]">{title}</h1>}
        <p className="text-[13px] text-muted">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** What a screen is for and how to read it, on demand. */
export function About({ text }: { text: string }) {
  return (
    <Popover.Root>
      <Popover.Trigger aria-label="About this screen" className="shrink-0 rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-text pointer-coarse:p-2.5">
        <Info className="size-4" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} collisionPadding={8} className="z-50 max-w-80 rounded-lg border border-border bg-surface px-3 py-2 text-[13px] shadow-pop">{text}</Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Pages made of separate blocks, on the grey background. */
export function PageBody({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("px-3 py-3 md:px-5 md:py-4", className)}>{children}</div>;
}

/** List screens: edge to edge, and on a desktop the table fills the height that is left and scrolls by itself. */
export function Workspace({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-col bg-surface lg:min-h-96 lg:flex-1 lg:basis-0", className)}>{children}</div>;
}
