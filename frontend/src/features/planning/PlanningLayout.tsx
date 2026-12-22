import { Outlet } from "react-router";
import { Card, EmptyState, Spinner } from "@/components/ui/states";
import { useFreshness } from "@/features/datacenter/Freshness";
import { LinkedPanel } from "./LinkedPanel";
import { SidePanel } from "./SidePanel";

/** Planning screens need published data; the side panel is shared by all of them. */
export function PlanningLayout() {
  const { active, viewing } = useFreshness();
  if (!active || viewing === null) return <Spinner />;
  if (!active.batch) {
    return <Card><EmptyState title="No planning data yet">Publish a snapshot in the Data Center and this screen will fill in.</EmptyState></Card>;
  }
  return (
    <>
      <Outlet />
      <SidePanel />
      <LinkedPanel />
    </>
  );
}
