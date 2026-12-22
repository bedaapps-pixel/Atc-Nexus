import { Outlet } from "react-router";
import { Spinner } from "@/components/ui/states";
import { useFreshness } from "@/features/datacenter/Freshness";
import { NoData } from "@/features/datacenter/NoData";
import { PageBody } from "@/layout/Page";
import { LinkedPanel } from "./LinkedPanel";

/** Planning screens need published data. */
export function PlanningLayout() {
  const { active, viewing } = useFreshness();
  if (!active || viewing === null) return <Spinner />;
  if (!active.batch) return <PageBody><NoData /></PageBody>;
  return (
    <>
      <Outlet />
      <LinkedPanel />
    </>
  );
}
