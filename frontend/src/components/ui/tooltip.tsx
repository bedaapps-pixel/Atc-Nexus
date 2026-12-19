import * as T from "@radix-ui/react-tooltip";
import * as React from "react";

export const TooltipProvider = T.Provider;

export function Tooltip({ content, children, side = "top" }: { content: React.ReactNode; children: React.ReactElement; side?: "top" | "right" | "bottom" | "left" }) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={6}
          className="z-50 rounded bg-[#172033] px-2 py-1 text-xs text-white shadow dark:bg-[#e5e9f0] dark:text-[#0b1220]"
        >
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
