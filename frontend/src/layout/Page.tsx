import { createPortal } from "react-dom";
import { useToolbarSlot } from "@/components/ui/toolbar";
import { cn } from "@/lib/utils";
import { useAnnouncePage } from "./page-info";

interface HeaderProps {
  /** Shown in the top bar. Without it the bar shows the name of the menu entry. */
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  tabs?: React.ReactNode;
}

/**
 * Names the page in the top bar. On a list screen the actions join the toolbar and the description
 * moves behind the title, so the table starts as high as possible; other pages get one line for both.
 */
export function PageHeader({ title, description, actions, tabs }: HeaderProps) {
  const toolbar = useToolbarSlot();
  useAnnouncePage(title, toolbar ? description : undefined);
  if (toolbar) return actions ? createPortal(<div className="order-last flex gap-2">{actions}</div>, toolbar) : null;
  if (!description && !actions && !tabs) return null;
  return (
    <div className="shrink-0 border-b border-border bg-surface px-4 md:px-5">
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2">
        <p className="min-w-0 text-[13px] text-muted">{description}</p>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {tabs}
    </div>
  );
}

/** Pages made of separate blocks, on the grey background. */
export function PageBody({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("p-3 md:p-5", className)}>{children}</div>;
}

/** List screens: edge to edge, and on a desktop the table fills the height that is left and scrolls by itself. */
export function Workspace({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-col bg-surface lg:min-h-96 lg:flex-1 lg:basis-0", className)}>{children}</div>;
}
