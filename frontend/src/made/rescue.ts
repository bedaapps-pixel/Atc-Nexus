/** The rescue plan in the made-up plant, read from the orders of the plant. How it is worked out is `backend/ahead/rescue.py`. */
import type { AskStep, MoveStep, Rescue, Step } from "../api/rescue";
import { TODAY, type Plant } from "./plant";
import type { Hands } from "./hands";

const DO = { confirm: "call", advance: "earlier", buy: "buy" } as const;
const MONTHS = 6;
const TURN = ["check", "move", "call", "earlier", "buy"];

export function rescue(plant: Plant, hands: Hands, n: number, revision: number): Rescue | null {
  const detail = plant.one(n, revision);
  if (!detail) return null;
  const { order: o, todo } = detail;
  const takes = hands.letGo(n, revision)!.takes;
  const steps = todo.map((t): Step => {
    const { material: code, uom, name, key } = t;
    if (t.kind === "check" || t.kind === "start") return { do: "check", kind: t.kind, code, uom, name, check: t.check! };
    const giver = takes.find((x) => x.code === code)?.givers.find((g) => g.could >= t.qty!);
    if (giver) {
      const its = plant.one(giver.n, revision)!;
      return {
        do: "move", code, uom, name, qty: t.qty!, to: n, via: o.ref,
        giver: { n: giver.n, ref: giver.ref, status: its.order.status, waits: [...new Set(its.todo.map((x) => x.material).filter((x) => x && x !== code))].sort(), back: null, late: 0, buy: t.qty! },
      } satisfies MoveStep;
    }
    const others = plant.orders.filter((x) => x.row.n !== n && x.waits.some((w) => w.key === key && w.material?.code === code)).length;
    return { do: DO[t.kind], key, code, uom, name, qty: t.qty!, by: t.by, supplier: t.supplier, po: t.delivery?.po ?? "", due: t.delivery?.due ?? null, days: t.days, still: t.still, come: t.come, promised: [], held: t.kind === "buy" ? (t.held ?? 0) : 0, others } satisfies AskStep;
  }).toSorted((a, b) => TURN.indexOf(a.do) - TURN.indexOf(b.do));
  const asked = steps.filter((s) => s.do !== "check" && s.do !== "move");
  const why = steps.some((s) => s.do === "check") || !o.start ? "check" : asked.some((s) => !s.by) ? "late" : "";
  const days = asked.map((s) => s.by!).sort();
  return {
    revision, order: { n: o.n, ref: o.ref, sec: o.sec, product: o.product, start: o.start, status: o.status, ready: o.ready }, held: todo.length, months: MONTHS, steps,
    then: why ? { day: null, by: null, why } : { day: asked.length || o.start! > TODAY ? o.start : TODAY, by: days[0] ?? null, why },
  };
}
