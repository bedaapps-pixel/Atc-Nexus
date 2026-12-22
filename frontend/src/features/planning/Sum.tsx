import { cn } from "@/lib/utils";
import type { Qty } from "./api";
import { QtyText } from "./parts";

export interface SumStep {
  label: string;
  value: Qty;
  sign?: "+" | "−";
  /** A total on the way. The last step is always one. */
  strong?: boolean;
}

/** Without the noise of binary fractions. Only for lines of a sum; every total comes from the server. */
const tidy = (n: number) => String(Math.round(n * 1e8) / 1e8);

export const plus = (...all: Qty[]): Qty => (all.includes(null) ? null : tidy(all.reduce((n, x) => n + Number(x), 0)));

export const minus = (a: Qty, b: Qty): Qty => (a === null || b === null ? null : tidy(Number(a) - Number(b)));

/** How a quantity was made. The last line is the quantity that was selected. */
export function Sum({ caption, steps, uom, className }: { caption: string; steps: SumStep[]; uom: string; className?: string }) {
  return (
    <table className={cn("w-full max-w-md text-sm", className)}>
      <caption className="sr-only">{caption}</caption>
      <tbody>
        {steps.map((s, i) => {
          const strong = s.strong || i === steps.length - 1;
          return (
            <tr key={i} className={cn(strong && "border-t border-border font-semibold")}>
              <th scope="row" className={cn("py-1.5 text-left", !strong && "font-normal text-muted")}>{s.label}</th>
              <td className="num py-1.5 text-right">{s.sign} <QtyText value={s.value} /> <span className="text-xs font-normal text-muted">{uom}</span></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
