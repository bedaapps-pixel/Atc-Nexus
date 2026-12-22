import { Link } from "react-router";
import { formatQty } from "@/lib/format";
import type { OrderDetail } from "./api";
import { LinkButton, Section } from "./parts";

/** MO and PCON orders that may repeat this order's demand, and what was approved about it. */
export function OrderOverlap({ order: o, open }: { order: OrderDetail; open: (ref: string) => void }) {
  const approved = o.overlap_reductions ?? [];
  if (o.overlap_with.length === 0 && approved.length === 0) return null;
  const ref = (r: string) => (r === o.ref ? "this order" : <LinkButton onClick={() => open(r)}>{r}</LinkButton>);
  return (
    <Section title="MO and PCON overlap" note={approved.length > 0 ? "Approved quantities are counted on one order only." : "Nothing was removed. Check whether these orders repeat the same demand."}>
      <p className="flex flex-wrap gap-x-3 text-sm">{o.overlap_with.map((r) => <LinkButton key={r} onClick={() => open(r)}>{r}</LinkButton>)}</p>
      {approved.length > 0 && (
        <ul className="mt-2 space-y-1 text-[13px]">
          {approved.map((a) => (
            <li key={`${a.code} ${a.keep_ref} ${a.reduce_ref}`}>{formatQty(a.quantity)} {a.uom} of {a.code} taken off {ref(a.reduce_ref)}, kept on {ref(a.keep_ref)}. <span className="text-muted">{a.evidence}</span></li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-sm"><Link to="/overlap-review" className="link">Open Overlap Review</Link></p>
    </Section>
  );
}
