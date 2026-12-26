/** What a chart of the server is drawn with, in an answer of Ask AI and on a card of a dashboard. */
import type { Format } from "hadi-ui";
import { figure, isWords } from "./ai";
import type { Drawn } from "./api/ai";
import type { Look, Drawn as Series } from "./Plot";

type Of = Omit<Drawn, "set" | "kind" | "title" | "about"> & { kind: string };

const labelOf = (x: Of, label: Drawn["labels"][number], format: Format) =>
  label === null ? "—" : isWords(label, x.labelKind) ? String(label) : x.labelKind === "month" ? format.monthShort(String(label)) : figure({ value: label, kind: x.labelKind, unit: "" }, format);
export const labelsOf = (x: Of, format: Format) => x.labels.map((l) => labelOf(x, l, format));

/** Where two would have one colour, or one has no meaning, none goes by it: as in the files (backend/ai/looks.py). */
export function seriesOf(of: Of, as: Series["as"] = of.kind === "line" ? "line" : "bar", stacked = of.kind === "stacked"): Series[] {
  const looks = of.series.map((s) => s.look);
  const means = looks.length === 1 || new Set(looks).size === looks.length;
  const look = (i: number): Look => (means && looks.every(Boolean) && looks[i]) || (`plain${i % 6}` as Look);
  return of.series.map(({ name, values }, i) => ({ name, values, look: look(i), looks: of.looks ?? undefined, as, stack: stacked ? "all" : undefined, alarm: look(i) === "rest" }));
}
