import { Outlet } from "react-router";
import { PageBody } from "@/layout/Page";

/** Import, Data Quality and Snapshot History. The menu leads to each of them. */
export function DataCenterLayout() {
  return <PageBody><Outlet /></PageBody>;
}
