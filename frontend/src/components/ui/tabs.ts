import { cn } from "@/lib/utils";

/** Look of one tab in a row of page tabs, for links and buttons alike. */
export const tabClass = (on: boolean) =>
  cn("whitespace-nowrap border-b-2 px-1 pb-2 pt-0.5 text-[13px] font-medium transition-colors", on ? "border-action text-text" : "border-transparent text-muted hover:border-border-strong hover:text-text");
