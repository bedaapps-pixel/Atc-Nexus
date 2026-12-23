import { cn } from "@/lib/utils";

/** The meanings a colour can carry. "Unknown" is what the data cannot tell. */
export type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "unknown";

export function Badge({ tone = "neutral", className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return <span data-tone={tone} className={cn("hd-badge inline-flex items-center gap-1 [&_svg]:size-3", className)} {...props} />;
}
