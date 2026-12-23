import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "hd-btn disabled:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "hd-btn-main",
        secondary: "",
        ghost: "hd-btn-quiet",
        danger: "hd-btn-danger",
        link: "hd-btn-quiet text-primary underline-offset-4 hover:bg-transparent hover:underline",
      },
      size: { sm: "pointer-fine:min-h-7 px-2", /** Inside a table row, which keeps its height on touch screens too. */ row: "min-h-7 px-2 pointer-coarse:min-h-8", md: "", icon: "hd-btn-icon" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild, loading, disabled, children, ...props }, ref) => {
    const classes = cn(buttonVariants({ variant, size }), className);
    if (asChild) {
      return <Slot ref={ref} className={classes} {...props}>{children}</Slot>;
    }
    return (
      <button
        ref={ref}
        className={classes}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading ? <span className="hd-spin" aria-hidden /> : null}
        {children}
      </button>
    );
  },
);
Button.displayName = "Button";
