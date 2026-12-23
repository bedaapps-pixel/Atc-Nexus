import { AlertTriangle, Inbox } from "lucide-react";
import type * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

const LINES = ["72%", "88%", "64%", "80%", "58%"];

/** Quiet lines where the content will stand. A label says what takes a moment. */
export function Loading({ label, className }: { label?: string; className?: string }) {
  return (
    <div role="status" className={cn("hd-loading w-full content-start px-4 py-5 md:px-5", className)}>
      <span className={cn("text-[13px] text-muted", !label && "sr-only")}>{label ?? "Loading"}…</span>
      {LINES.map((width) => <i key={width} style={{ width }} aria-hidden />)}
    </div>
  );
}

export function EmptyState({ icon, title, children, className }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-14 text-center", className)}>
      <div className="mb-1 text-muted [&_svg]:size-6 [&_svg]:stroke-[1.5]">{icon ?? <Inbox />}</div>
      <p className="font-medium">{title}</p>
      {children ? <div className="max-w-md text-[13px] text-muted">{children}</div> : null}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <AlertTriangle className="size-6 text-danger" aria-hidden />
      <p className="text-sm">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("hd-block", className)} {...props} />;
}
