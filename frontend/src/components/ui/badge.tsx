import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badge = cva("inline-flex items-baseline gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium leading-4 [&_svg]:size-3 [&_svg]:self-center", {
  variants: {
    tone: {
      neutral: "bg-neutral/12 text-muted",
      info: "bg-covered/10 text-covered",
      success: "bg-success/10 text-success",
      warning: "bg-warning/10 text-warning",
      danger: "bg-danger/10 text-danger",
      issue: "bg-data-issue/10 text-data-issue",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ tone, className, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>) {
  return <span className={cn(badge({ tone }), className)} {...props} />;
}
