import { ArrowLeft, ArrowRightLeft, ClipboardPlus, Phone, ShoppingCart } from "lucide-react";
import { Button, SidePanel } from "hadi-ui";
import type { ReactNode } from "react";

const STEPS: { icon: ReactNode; kind: string; tone: string; what: ReactNode; why: ReactNode; touches: ReactNode; does: string }[] = [
  { icon: <Phone />, kind: "Call", tone: "warning", what: <>Norrvik Steel, for a day for 551.6 KG of core steel <b className="nx-day">CS-0023</b></>, why: "P02988 is 33 days late and has no new day.", touches: "13 other orders wait for the same delivery, so the call helps them too.", does: "Open the message" },
  { icon: <ArrowRightLeft />, kind: "Move", tone: "info", what: <>1 PC of bushing <b>BM-0170</b> from order P/MO/26147</>, why: "Without it this order waits for the delivery of 2 Mar 2027.", touches: "P/MO/26147 cannot start now in any case: its steel channel is not ordered. It keeps its state and gets a bushing back on 3 Mar.", does: "Compare both orders" },
  { icon: <ShoppingCart />, kind: "Buy", tone: "danger", what: <>7 PC of bushing <b>BM-0360</b>, here by 8 Jan</>, why: "Not ordered, and no other order has all seven to spare.", touches: "Nobody else is touched.", does: "Open the request" },
  { icon: <ShoppingCart />, kind: "Buy", tone: "danger", what: <>633.67 KG of insulating paper <b>PK-0120</b>, here by 8 Jan</>, why: "Not ordered. The delivery of 18 Feb comes too late for this order.", touches: "Nobody else is touched.", does: "Open the request" },
];

export function Rescue({ onBack, onClose }: { onBack: () => void; onClose: () => void }) {
  return (
    <SidePanel title={<>Rescue plan for ITEM-32 <span className="hd-muted">P/MO/26271</span></>} sub="Transformer 1500 kVA, 17.5 kV" onClose={onClose} panelKey="rescue"
      actions={<><Button variant="main" icon={<ClipboardPlus />}>Give the 4 steps as tasks</Button><Button>Ask about it</Button><Button variant="quiet" icon={<ArrowLeft />} onClick={onBack}>Back to the order</Button></>}>
      <div className="rs">
        <div className="rs-ends">
          <div><span>As it stands</span><strong>No day</strong><small>Four materials hold it</small></div>
          <div data-good><span>If all four steps come through by 8 Jan</span><strong>9 Jan 2027</strong><small>Its planned start</small></div>
        </div>
        <ol>
          {STEPS.map((s, i) => (
            <li key={i}>
              <i data-tone={s.tone} aria-hidden>{s.icon}</i>
              <div>
                <h3><span>{i + 1}. {s.kind}</span> {s.what}</h3>
                <p>{s.why}</p>
                <p className="rs-touch">{s.touches}</p>
              </div>
              <Button>{s.does}</Button>
            </li>
          ))}
        </ol>
        <p className="hd-note">Nexus moves nothing in Odoo and sends nothing. It does not know how long a purchase takes, so ask before you count on 9 Jan.</p>
      </div>
    </SidePanel>
  );
}
