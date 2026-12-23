import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

/** Notes what has the focus while the dialog is first drawn, which is before a field in it takes the focus. */
function KeepFocused({ in: ref }: { in: React.RefObject<Element | null> }) {
  const [element] = React.useState(() => document.activeElement);
  React.useEffect(() => {
    ref.current = element;
  }, [ref, element]);
  return null;
}

export function DialogContent({
  wide,
  className,
  children,
  title,
  description,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & { title: string; description?: string; wide?: boolean }) {
  // Most dialogs are opened by code, without a trigger that Radix could return the focus to.
  const opener = React.useRef<Element | null>(null);
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="hd-scrim" />
      <DialogPrimitive.Content
        className={cn("hd-dialog outline-none", wide && "hd-wide", className)}
        onCloseAutoFocus={(e) => {
          if (!(opener.current instanceof HTMLElement) || !opener.current.isConnected || opener.current === document.body) return;
          e.preventDefault();
          opener.current.focus({ preventScroll: true });
        }}
        {...props}
      >
        <KeepFocused in={opener} />
        <div className="px-5 pb-3 pr-14 pt-5">
          <DialogPrimitive.Title className="hd-title-2">{title}</DialogPrimitive.Title>
          {description ? (
            <DialogPrimitive.Description className="mt-1 text-[13px] text-muted">{description}</DialogPrimitive.Description>
          ) : (
            <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
          )}
        </div>
        <div className="hd-dialog-body text-text">{children}</div>
        <DialogPrimitive.Close asChild>
          <Button variant="ghost" size="icon" className="absolute right-3 top-3 text-muted" aria-label="Close"><X /></Button>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogFooter({ children }: { children: React.ReactNode }) {
  return <div className="hd-actions mt-5 px-0 pb-0">{children}</div>;
}
