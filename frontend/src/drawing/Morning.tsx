import { ChevronDown, ChevronUp, Sunrise } from "lucide-react";
import { Button, IconButton } from "hadi-ui";
import { useState } from "react";
import { to } from "../addresses";
import { To } from "../parts";

/** Three sentences: what changed, what is worst, whom to start with. Each figure is one of Nexus, and leads to its list. */
export function Morning() {
  const [open, setOpen] = useState(true);
  if (!open)
    return <section className="mo mo-shut" aria-label="This morning"><Sunrise aria-hidden /><b>This morning</b><span className="hd-note">New plan since you were last here</span><IconButton label="Show the summary" icon={<ChevronDown />} onClick={() => setOpen(true)} /></section>;
  return (
    <section className="mo" aria-label="This morning">
      <Sunrise aria-hidden />
      <ol>
        <li><b>Changed</b><span><To href={to.orders({ view: "ready", months: 6 })}>4 more orders are ready</To> than on 17 Dec, 2 materials newly short.</span></li>
        <li><b>Worst</b><span><To href={to.material({ code: "CW-0250", uom: "KG" }, 6)}>Copper wire CW-0250</To> holds 23 orders, its oldest delivery 96 days late.</span></li>
        <li><b>Start with</b><span><To href={to.supplier("supplier:Dune Wire Works", 6)}>Dune Wire Works</To>: one answer frees 12 orders.</span></li>
      </ol>
      <Button variant="quiet">Ask more</Button>
      <IconButton label="Fold the summary" icon={<ChevronUp />} onClick={() => setOpen(false)} />
    </section>
  );
}
