import { ShieldOff } from "lucide-react";
import type * as React from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { useMe } from "./session";
import type { Capability } from "./types";

export function RequireAuth() {
  const { data: me, isPending, isError, refetch } = useMe();
  const location = useLocation();
  if (isPending) return <Spinner label="Loading" className="h-full" />;
  if (isError) return <ErrorState message="Cannot reach the server." onRetry={() => refetch()} />;
  if (!me) {
    const next = location.pathname + location.search;
    return <Navigate to={next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (me.must_change_password && location.pathname !== "/account/password") {
    return <Navigate to="/account/password" replace />;
  }
  return <Outlet />;
}

export function RequireCapability({ capability, children }: { capability: Capability; children: React.ReactNode }) {
  const { data: me } = useMe();
  if (!me?.capabilities.includes(capability)) {
    return (
      <EmptyState icon={<ShieldOff />} title="You do not have access to this page">
        Ask a Super Admin if you need this permission.
      </EmptyState>
    );
  }
  return <>{children}</>;
}

/** Only for signed-out pages: a signed-in user goes to the app. */
export function GuestOnly({ children }: { children: React.ReactNode }) {
  const { data: me, isPending } = useMe();
  if (isPending) return <Spinner className="h-full" />;
  if (me) return <Navigate to={me.must_change_password ? "/account/password" : "/"} replace />;
  return <>{children}</>;
}
