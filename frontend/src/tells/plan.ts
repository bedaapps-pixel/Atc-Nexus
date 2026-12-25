/** The card of the line at the top of every page: which files its figures come from. */
import type { Format } from "hadi-ui";
import type { Batch, Data } from "../api/data";
import { DAYS } from "../words";
import { CARD, FILE } from "../words/tells";
import type { Told } from "./told";

/** `days` and `old`: how old the files are, and whether that is too much, as the line itself has it (P011). */
export function ofPlan(plan: Data, active: Batch, days: number, old: boolean, format: Format): Told {
  return {
    sign: "plan", title: `Plan ${plan.revision}`, of: CARD.files(format.date(active.cutoff)), value: { text: String(days), unit: `${days === 1 ? DAYS.one : DAYS.other} old`, tone: old ? "warning" : undefined },
    counts: "Every figure on this page is worked out from these files.",
    facts: [
      ...(active.summary.orders ? [{ label: "Open orders", value: format.number(active.summary.orders) }, { label: "Materials", value: format.number(active.summary.materials) }] : []),
      { label: "Uploaded", value: `${format.date(active.uploadedAt)}, ${active.uploadedBy}` },
      ...(active.publishedAt ? [{ label: "Published", value: `${format.date(active.publishedAt)}, ${active.publishedBy}` }] : []),
      ...(plan.excluded ? [{ label: "Excluded materials", value: format.number(plan.excluded) }] : []),
    ],
    rule: old ? `Files older than ${format.count(plan.staleAfter, DAYS)} should be replaced by new ones.` : undefined,
    source: [FILE.orders, FILE.stock, FILE.hold, FILE.receipts].join(", "),
  };
}
