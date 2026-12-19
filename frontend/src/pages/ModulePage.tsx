import { Construction } from "lucide-react";
import { useLocation } from "react-router";
import { Card, EmptyState } from "@/components/ui/states";
import { PageHeader } from "@/layout/AppShell";
import { findNav } from "@/layout/nav";

/** Shown for modules whose phase has not been delivered yet (docs/IMPLEMENTATION_PLAN.md). */
export function ModulePage() {
  const item = findNav(useLocation().pathname);
  return (
    <>
      <PageHeader title={item?.label ?? "Module"} />
      <Card>
        <EmptyState icon={<Construction />} title="Not available yet">
          This screen is delivered in phase {item?.phase ?? "—"} of the implementation plan. It will read only published planning data.
        </EmptyState>
      </Card>
    </>
  );
}

export function NotFoundPage() {
  return (
    <Card>
      <EmptyState title="Page not found">Check the address or use the menu.</EmptyState>
    </Card>
  );
}
