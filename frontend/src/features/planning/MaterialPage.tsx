import { ArrowLeft } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { FavoriteButton } from "@/features/favorites/FavoriteButton";
import { PageBody, PageHeader } from "@/layout/Page";
import { materialKey, rangeOf, useFilters } from "./api";
import { MaterialView } from "./MaterialView";
import { usePanel } from "./panel";
import { CopyButton, RangePicker } from "./parts";

/** One material on a page of its own, with an address to keep or send. */
export function MaterialPage() {
  const filters = useFilters();
  const open = usePanel((s) => s.open);
  const range = rangeOf(filters);
  const code = filters.get("code");
  const uom = filters.get("uom");
  if (!code || !uom) return <EmptyState title="Choose a material"><Link to="/material-plan" className="link">Open Material Plan</Link></EmptyState>;
  return (
    <>
      <PageHeader title={code} record description={`Unit: ${uom}`} actions={<><RangePicker range={range} filters={filters} /><Button asChild variant="ghost"><Link to="/material-plan"><ArrowLeft /> All materials</Link></Button><FavoriteButton item={{ kind: "material", key: code, uom }} label={code} /><CopyButton value={code} /></>} />
      <PageBody className="flex-1 bg-surface px-5 [--sticky-top:3.5rem] lg:[--sticky-top:0rem] pb-8 pt-4 md:p-5 md:pt-4">
        <h2 className="sr-only">Supply and demand</h2>
        <MaterialView key={materialKey({ code, uom })} code={code} uom={uom} range={range} go={open} />
      </PageBody>
    </>
  );
}
