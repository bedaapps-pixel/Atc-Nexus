import { Chart, useHadi } from "hadi-ui";
import type { CSSProperties } from "react";
import type { MaterialDetail } from "../api/materials";
import { CHART } from "../words/materials";
import { BY } from "../words/periods";
import { keyIn, named } from "./periods";

/**
 * The balance of a material beside what goes out and what comes in, period by period: where it falls below zero. It
 * draws the figures of the table under it and works out none. A press on a period opens what makes its balance.
 */
export function BalanceChart({ m, onOpen }: { m: MaterialDetail; onOpen: (period: string) => void }) {
  const { format } = useHadi();
  const by = m.by ?? "month";
  // Nothing is known of it, and the page says why.
  if (m.months.some((t) => t.closing === null)) return null;
  const labels = m.months.map((t) => named(t, by, format));
  const short = m.months.find((t) => t.closing! < 0);
  // The axis ends at a round figure that can have one digit more than any of these, and the sign.
  const drawn = m.months.flatMap((t) => [t.demand, t.incoming, t.closing]).map((q) => q ?? 0);
  const most = 10 ** Math.ceil(Math.log10(Math.max(1, ...drawn.map(Math.abs))));
  const letters = format.number(Math.min(...drawn) < 0 ? -most : most).length;
  return (
    <div className="nx-balance" style={{ "--letters": letters } as CSSProperties}>
      <Chart
        title={short ? CHART.short(named(short, by, format, true)) : CHART.enough(BY[by].one)}
        labels={labels}
        kind="line"
        series={[
          { name: "Demand", values: m.months.map((t) => t.demand) },
          { name: "Incoming", values: m.months.map((t) => t.incoming) },
          // Red as below zero is everywhere, except of what is excluded: it raises no alert (R042).
          { name: "Balance", values: m.months.map((t) => t.closing), tone: short && !m.excluded ? "danger" : undefined },
        ]}
        unit={m.uom}
        height={200}
        onOpen={(label) => onOpen(keyIn(m.months[labels.indexOf(label)]!))}
        note={<>{m.months.some((t) => t.hangs) && `${CHART.hangs} `}{CHART.press(BY[by].one)}</>}
      />
    </div>
  );
}
