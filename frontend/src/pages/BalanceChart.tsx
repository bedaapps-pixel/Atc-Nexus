import { Button, useHadi, useMedia } from "hadi-ui";
import { useState } from "react";
import type { ApiError } from "../api/call";
import { materialNear, type By, type MaterialDetail, type MonthLine } from "../api/materials";
import { useLoad } from "../hooks";
import { spanOf, useNearer } from "../nearer";
import { Plot } from "../Plot";
import { sightAt, written, type Sight } from "../sight";
import { CHART } from "../words/materials";
import { BY, NEAR } from "../words/periods";
import { keyIn, named } from "./periods";

/** A period in the address of the panel. In a finer cut than that of the page its name says which. */
export const partIn = (t: MonthLine, by?: By) => `balance:${keyIn(t)}${by ? `:${by}` : ""}`;
/** What a material is asked for in this cut. */
export const nearOf = (n: number, revision: number, { first, months, by }: Sight) => materialNear(n, revision, months, { from: first.slice(0, 7), by });

/** What has no day stands after every day of its month. */
const dayOf = (t: MonthLine) => (t.last === null ? `${t.first.slice(0, 7)}-99` : t.first);

interface Props {
  m: MaterialDetail;
  revision: number;
  /** A period in a finer cut that is open already: the chart begins there. */
  at?: { day: string; by: By } | null;
  onStop: (e: ApiError) => void;
  onOpen: (part: string) => void;
}
/**
 * What goes out and what comes in, period by period, and the balance over it: where it falls below zero. It draws the
 * figures of the table beside it and works out none. A press on a period opens what makes its balance. The wheel goes
 * into a month, by half month, by week and by day, and there it draws what the server says of these.
 */
export function BalanceChart({ m, revision, at, onStop, onOpen }: Props) {
  const { format } = useHadi();
  const touch = useMedia("(hover: none)");
  const every = [...new Set(m.months.map((t) => `${t.first.slice(0, 7)}-01`))];
  const whole: Sight = { first: every[0]!, months: every.length, by: m.by ?? "month" };
  const near = useNearer(whole, { start: at ? sightAt(whole, at.day, at.by) : undefined });
  const inside = near.path.length > 1;
  const load = useLoad(inside ? `${revision} ${m.n} ${written(near.now)}` : null, () => nearOf(m.n, revision, near.now), onStop);
  const got = !inside ? { sight: whole, months: m.months } : load.data && !load.old ? { sight: near.now, months: load.data.months } : null;
  // Until the figures of a step are there, those of the one before stay.
  const [shown, setShown] = useState(got ?? { sight: whole, months: m.months });
  if (got && (got.months !== shown.months || written(got.sight) !== written(shown.sight))) setShown(got);
  const { sight, months } = got ?? shown;
  const by = sight.by;
  // Nothing is known of it, and the page says why.
  if (m.months.some((t) => t.closing === null)) return null;
  // The day in the title stays on one line.
  const short = months.find((t) => t.closing! < 0);
  const late = months.some((t) => t.credit);
  const way = near.deeper ? (touch ? NEAR.fingers : NEAR.wheel) : touch ? NEAR.fingersOut : NEAR.wheelOut;
  return (
    <Plot
      title={short ? CHART.short(named(short, by, format, true).replaceAll(" ", "\u00a0").replace("–", "\u2060–\u2060")) : CHART.enough(BY[by].one, inside ? spanOf(sight, format) : undefined)}
      labels={months.map((t) => named(t, by, format))}
      series={[
        { name: CHART.demand, as: "bar", look: "need", values: months.map((t) => t.demand) },
        { name: CHART.dated, as: "bar", look: "comes", stack: "incoming", values: months.map((t) => t.dated) },
        ...(late ? [{ name: CHART.late, as: "bar" as const, look: "unsure" as const, stack: "incoming", values: months.map((t) => t.credit) }] : []),
        // Red as below zero is everywhere, except of what is excluded: it raises no alert (R042).
        { name: CHART.balance, as: "line", look: "rest", alarm: !m.excluded, values: months.map((t) => t.closing) },
      ]}
      unit={m.uom}
      onOpen={(i) => onOpen(partIn(months[i]!, sight.by === whole.by ? undefined : by))}
      time={{ near, drawn: written(sight), busy: load.busy, at: (short ?? months[0]!).first, start: at?.day, dayOf: (i) => dayOf(months[i]!) }}
      note={
        <>
          {load.error && !load.busy && <span role="alert">{CHART.unread} <Button variant="quiet" onClick={load.again}>Try again</Button> </span>}
          {months.some((t) => t.hangs) && `${CHART.hangs} `}{way} {CHART.press(BY[by].one)}
        </>
      }
    />
  );
}
