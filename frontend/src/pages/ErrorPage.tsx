import { TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { useRouteError } from "react-router";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { ApiError } from "@/lib/api";
import { reportError } from "@/lib/monitor";

/** In place of a screen that failed. The menu stays usable, because only the screen is replaced. */
export function ErrorPage() {
  const error = useRouteError();
  useEffect(() => reportError(error), [error]);
  return (
    <div role="alert">
      <EmptyState icon={<TriangleAlert />} title="This page could not be shown">
        <p>{error instanceof ApiError ? error.message : "The problem was reported to the administrators. Your data is not affected."}</p>
        <Button className="mt-4" onClick={() => window.location.reload()}>Reload page</Button>
      </EmptyState>
    </div>
  );
}
