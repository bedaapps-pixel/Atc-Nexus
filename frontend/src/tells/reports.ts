/** The cards of a report: what its server says of each column, and the figure of the cell. */
import type { Report, ReportRow } from "../api/reports";
import { quantity } from "../quantity";
import { REPORTS } from "../words/reports";
import { from } from "../words/tells";
import type { Answer, Told } from "./told";

const about = (of: Report, head: string): Pick<Told, "title" | "counts" | "rule" | "source"> | null => {
  const column = of.columns.find((c) => c.head === head);
  return column?.means ? { title: head, counts: /[.!]$/.test(column.means) ? column.means : `${column.means}.`, rule: `Its figures are those of ${of.page.replace(/, (?=[^,]*$)/, " and ")}.`, source: from("plan") } : null;
};
export const ofReportHead = (of: Report | null, head: string): Answer => of && about(of, head);
export function ofReport(of: Report, row: ReportRow, head: string): Answer {
  const meant = about(of, head);
  const i = of.columns.findIndex((c) => c.head === head);
  const cell = row.cells[i];
  if (!meant || of.columns[i]!.kind !== "number") return null;
  return { ...meant, of: row.cells.filter((c, k) => c && k !== i && of.columns[k]!.kind === "text").slice(0, 2).join(", "), value: { text: cell == null ? REPORTS.notKnown : quantity(Number(cell)), tone: Number(cell) < 0 ? "danger" : undefined } };
}
