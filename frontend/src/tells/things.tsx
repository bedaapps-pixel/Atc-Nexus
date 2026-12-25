/** The cards of the names: a material, an order and a supplier, from the same rows as their pages. */
import { useHadi, type Format } from "hadi-ui";
import { nameOf } from "../ring/things";
import type { Thing } from "../addresses";
import { callOf } from "../api/buying";
import type { ApiError } from "../api/call";
import { materialRow, type Condition, type MaterialRow } from "../api/materials";
import { orderRow } from "../api/orders";
import { useAnswer } from "../hooks";
import { quantity } from "../quantity";
import { reaching, type Months } from "../range";
import { CONDITION } from "../words";
import { DO, affected, namesOf } from "../words/materials";
import { TO_DO } from "../words/actions";
import { CARD, from } from "../words/tells";
import { Card } from "./Card";
import { ofSupplier } from "./buying";
import { ofOrder } from "./orders";
import type { Told } from "./told";

interface Of { thing: Thing; revision: number; months: Months; cutoff: string; onStop: (e: ApiError) => void }
export function ThingCard({ thing, revision, months, cutoff, onStop }: Of) {
  const { format } = useHadi();
  const { data, error, busy } = useAnswer(`${revision} ${months} ${thing.kind} ${thing.key}`, () => read(thing, revision, months, format, cutoff), onStop);
  if (data && !busy) return <Card told={data} />;
  return <Card told={{ sign: thing.kind, title: nameOf(thing), counts: error && !busy ? CARD.failed : busy ? `${CARD.loading}…` : CARD.gone[thing.kind] }} />;
}

async function read({ kind, key }: Thing, revision: number, months: Months, format: Format, cutoff: string): Promise<Told | null> {
  if (kind === "order") return orderRow(key, revision, months).then((r) => r && ofOrder(r, format, cutoff));
  if (kind === "supplier") return callOf(key, revision, months).then((c) => c && ofSupplier(c, format));
  return materialRow(key, revision, reaching(months, cutoff)).then((m) => m && ofMaterial(m.row, m.months, format));
}

export function ofMaterial(r: MaterialRow, months: string[], format: Format): Told {
  const is = (c: Condition) => r.conditions.includes(c);
  const orders = r.waiting ? ` ${affected(r.waiting, r.first, format)}` : "";
  // In the turn of the story in its panel. Where a balance could not be worked out nobody can judge it, whatever its orders say.
  const counts = is("excluded") ? CONDITION.excluded.means : r.opening === null && is("enough") ? "No order of these months asks for it." : r.waiting === null || [r.opening, ...r.balances].includes(null) ? `${CARD.unknown}${orders}` : r.shortFrom ? `It runs short in ${format.month(r.shortFrom)}.${orders}` : is("risk") ? `Enough in all, but only if a late delivery without a confirmed date still comes.${orders}` : is("wait") ? `Enough in all, but not in time.${orders}` : is("check") ? `Not certain: something in the files has to be put right first. As they stand, it is enough.${orders}` : CONDITION.enough.means;
  return {
    sign: "material",
    title: r.code,
    of: r.name,
    states: [...new Map(r.conditions.map((c) => [CONDITION[c].label, CONDITION[c]])).values()],
    counts,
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

