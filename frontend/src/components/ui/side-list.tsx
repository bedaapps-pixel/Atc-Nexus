import { cn } from "@/lib/utils";

/** One entry of the list beside a table, for example a supplier or a report. */
export function SideListItem({ on, count, className, children, ...props }: { on: boolean; count?: number } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-current={on || undefined}
      className={cn("flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[13px] leading-5 -outline-offset-2 hover:bg-surface-2 pointer-coarse:py-2", on && "bg-chosen font-medium text-primary", className)}
      {...props}
    >
      <span className="truncate">{children}</span>
      {count !== undefined && <>{" "}<span className="num shrink-0 text-xs font-normal text-muted">{count.toLocaleString("en-US")}</span></>}
    </button>
  );
}
