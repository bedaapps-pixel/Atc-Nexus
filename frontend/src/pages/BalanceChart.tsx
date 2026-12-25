import { useHadi } from "hadi-ui";
import type { MaterialDetail } from "../api/materials";
import { Plot } from "../Plot";
import { CHART } from "../words/materials";
import { BY } from "../words/periods";
import { keyIn, named } from "./periods";

/**
 * What goes out and what comes in, period by period, and the balance over it: where it falls below zero. It draws the
 * figures of the table beside it and works out none. A press on a period opens what makes its balance.
 */
export function BalanceChart({ m, onOpen }: { m: MaterialDetail; onOpen: (period: string) => void }) {
  const { format } = useHadi();
  const by = m.by ?? "month";
  // Nothing is known of it, and the page says why.
  if (m.months.some((t) => t.closing === null)) return null;
  // The day in the title stays on one line.
  const short = m.months.find((t) => t.closing! < 0);
  const late = m.months.some((t) => t.credit);
  return (
    <Plot
      title={short ? CHART.short(named(short, by, format, true).replaceAll(" ", "\u00a0").replace("–", "\u2060–\u2060")) : CHART.enough(BY[by].one)}
      labels={m.months.map((t) => named(t, by, format))}
      series={[
        { name: CHART.demand, as: "bar", look: "need", values: m.months.map((t) => t.demand) },
        { name: CHART.dated, as: "bar", look: "comes", stack: "incoming", values: m.months.map((t) => t.dated) },
        ...(late ? [{ name: CHART.late, as: "bar" as const, look: "unsure" as const, stack: "incoming", values: m.months.map((t) => t.credit) }] : []),
        // Red as below zero is everywhere, except of what is excluded: it raises no alert (R042).
        { name: CHART.balance, as: "line", look: "rest", alarm: !m.excluded, values: m.months.map((t) => t.closing) },
      ]}
      unit={m.uom}
      onOpen={(i) => onOpen(keyIn(m.months[i]!))}
      note={<>{m.months.some((t) => t.hangs) && `${CHART.hangs} `}{CHART.press(BY[by].one)}</>}
    />
  );
}
