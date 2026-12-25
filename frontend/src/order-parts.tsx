/** What the panel of an order, its map and two orders side by side have in common. */
import { useMemo } from "react";
import type { Choice } from "./Chooser";
import { orderRow, type OrderLine, type OrderRow } from "./api/orders";
import type { ApiError } from "./api/call";
import { useAnswer, type Answered } from "./hooks";
import type { Months } from "./range";
import { STATE } from "./words/orders";

const choice = (r: OrderRow): Choice => ({ value: r.ref, label: [r.sec, r.ref, r.product].filter(Boolean).join(" · "), tone: STATE[r.status].tone });
/** The orders to choose from: each by its SEC item first, as everywhere. `one` and `other` are shown, and perhaps not in the list, such as a part that starts after these months. */
export function useOrderChoices(rows: OrderRow[] | undefined, one: OrderRow | null, other: OrderRow | null = null): Choice[] {
  const all = useMemo(() => (rows ?? []).map(choice), [rows]);
  return useMemo(() => [...[one, other].filter((r) => r !== null).filter((r) => !all.some((c) => c.value === r.ref)).map(choice), ...all], [all, one, other]);
}

/** Without one in the address: the first that something holds, since there is little to see in the others. */
export const firstHeld = (rows: OrderRow[]) => rows.find((r) => r.held.length) ?? rows[0] ?? null;

/** The row of the order in the address. It waits for no list, and it is found after these months too. `gone`: it is not open. */
export function useOrderRow(ref: string, plan: number, months: Months, onStop: (e: ApiError) => void): { row: OrderRow | null; gone: boolean; answer: Answered<OrderRow | null> } {
  const answer = useAnswer(ref ? `${plan} ${months} ${ref}` : null, () => orderRow(ref, plan, months), onStop);
  const row = answer.old ? null : answer.data;
  return { row, gone: !!ref && !row && !answer.old && !answer.busy && !answer.error, answer };
}

/** In the colours of the states of page 12 that they lead to. Missing raises no alert where the material is excluded (R042). */
const FROM = [["good", "stock"], ["unsure", "overdue"], ["ahead", "dated"], ["less", "missing"]] as const;
/** What is needed, and where that comes from, as one bar. Where a figure is not known there is none. */
export const Shares = ({ of }: { of: Pick<OrderLine, "need" | "stock" | "overdue" | "dated" | "missing" | "excluded"> }) =>
  !of.need || FROM.some(([, k]) => of[k] === null) ? null : (
    <span className="nx-made-of" aria-hidden>{FROM.map(([look, k]) => of[k]! > 0 && <i key={look} data-look={look === "less" && of.excluded ? "need" : look} style={{ flexGrow: of[k]! / of.need!, flexBasis: 0 }} />)}</span>
  );
