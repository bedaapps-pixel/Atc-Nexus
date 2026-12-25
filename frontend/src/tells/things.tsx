/** The cards of the names: a material, an order and a supplier, from the same rows as their pages. */
import { useHadi, type Format } from "hadi-ui";
import { nameOf } from "../ring/things";
import type { Thing } from "../addresses";
import { callOf } from "../api/buying";
import type { ApiError } from "../api/call";
import { materialRow, type MaterialRow } from "../api/materials";
import { orderRow } from "../api/orders";
import { useAnswer } from "../hooks";
import { quantity } from "../quantity";
import type { Months } from "../range";
import { CONDITION, ORDERS } from "../words";
import { DO, namesOf } from "../words/materials";
import { TO_DO } from "../words/actions";
import { CARD, from } from "../words/tells";
import { Card } from "./Card";
import { ofSupplier } from "./buying";
import { ofOrder } from "./orders";
import type { Told } from "./told";

interface Of { thing: Thing; revision: number; months: number; cutoff: string; onStop: (e: ApiError) => void }
export function ThingCard({ thing, revision, months, cutoff, onStop }: Of) {
  const { format } = useHadi();
  const { data, error, busy } = useAnswer(`${revision} ${months} ${thing.kind} ${thing.key}`, () => read(thing, revision, months, format, cutoff), onStop);
  const told: Told | null | undefined = data;
  if (told && !busy) return <Card told={told} />;
  return <Card told={{ sign: thing.kind, title: nameOf(thing), counts: error && !busy ? CARD.failed : busy ? `${CARD.loading}…` : CARD.gone }} />;
}

async function read({ kind, key }: Thing, revision: number, months: Months, format: Format, cutoff: string): Promise<Told | null> {
  if (kind === "order") return orderRow(key, revision, months).then((r) => r && ofOrder(r, format, cutoff));
  if (kind === "supplier") return callOf(key, revision, months).then((c) => c && ofSupplier(c, format));
  return materialRow(key, revision, Number(months)).then((m) => m && ofMaterial(m.row, m.months, format));
}

function ofMaterial(r: MaterialRow, months: string[], format: Format): Told {
  const left = r.conditions.includes("excluded");
  return {
    sign: "material",
    title: r.code,
    of: r.name,
    states: [...new Map(r.conditions.map((c) => [CONDITION[c].label, CONDITION[c]])).values()],
    counts: left ? CONDITION.excluded.means : r.waiting === null ? CONDITION.check.means : r.shortFrom ? `It runs short in ${format.month(r.shortFrom)}. ${format.count(r.waiting, ORDERS)} ${r.waiting === 1 ? "is" : "are"} affected${r.first ? `, the first starts ${format.date(r.first)}` : ""}.` : r.waiting ? `Enough in all, and ${format.count(r.waiting, ORDERS)} ${r.waiting === 1 ? "waits" : "wait"} for a delivery.` : CONDITION[r.conditions[0] ?? "enough"].means,
    months: { label: `Balance at the end of each month, ${r.uom}`, months: months.map((m) => format.monthShort(m)), values: r.balances },
    facts: [
      { label: "Usable now", value: `${quantity(r.opening)} ${r.uom}` },
      ...(r.held ? [{ label: "On quality hold", value: `${quantity(r.held)} ${r.uom}` }] : []),
      ...(r.credit ? [{ label: "Late, no date", value: `${quantity(r.credit)} ${r.uom}`, tone: "warning" as const }] : []),
      ...r.actions.flatMap((a) => namesOf(a.kind, { disputed: r.disputed, fault: "", unread: 0 }).map((kind) => ({ label: TO_DO[kind].label, value: a.qty === null ? "—" : `${quantity(a.qty)} ${r.uom}`, tone: DO[a.kind].tone }))),
    ],
    source: from("stock", "orders", "receipts"),
    press: CARD.press.name,
  };
}

