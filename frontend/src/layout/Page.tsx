import { ToolbarScope } from "@/components/ui/toolbar";
import { cn } from "@/lib/utils";

/** Title band of a page. The main action sits at its right end on every screen. */
export function PageHeader({ title, description, actions, tabs }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; tabs?: React.ReactNode }) {
  return (
    <div className="shrink-0 border-b border-border bg-surface px-4 pt-3 md:px-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pb-3">
        <div className="min-w-0">
          <h1 className="font-display text-lg font-semibold leading-6 tracking-[-0.02em]">{title}</h1>
          {description && <div className="text-[13px] leading-5 text-muted">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {tabs}
    </div>
  );
}

/** Pages made of separate blocks, on the grey background. */
export function PageBody({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("p-4 md:px-6 md:py-5", className)}>{children}</div>;
}

/** List screens: edge to edge, and on a desktop the table fills the height that is left and scrolls by itself. */
export function Workspace({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <ToolbarScope>
      <div className={cn("flex flex-col bg-surface lg:min-h-96 lg:flex-1 lg:basis-0", className)}>{children}</div>
    </ToolbarScope>
  );
}
