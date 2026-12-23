import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Toaster } from "sonner";
import { resetSession, useMe } from "@/auth/session";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError, onUnauthorized } from "@/lib/api";
import { useUi, watchSystemTheme } from "@/theme/theme";

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        gcTime: 30 * 60_000, // going back to a screen shows it at once
        retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      },
    },
  });
}

/** Applies personal preferences from the account once signed in. */
function PreferenceSync() {
  const { data: me } = useMe();
  const setTheme = useUi((s) => s.setTheme);
  const setCollapsed = useUi((s) => s.setSidebarCollapsed);
  useEffect(() => {
    if (me?.preferences.theme) setTheme(me.preferences.theme);
    if (me?.preferences.sidebar_collapsed !== undefined) setCollapsed(me.preferences.sidebar_collapsed);
  }, [me?.id, me?.preferences.theme, me?.preferences.sidebar_collapsed, setTheme, setCollapsed]);
  useEffect(() => watchSystemTheme(), []);
  return null;
}

export function Providers({ children, client }: { children: React.ReactNode; client?: QueryClient }) {
  const [queryClient] = useState(() => client ?? makeQueryClient());
  useEffect(() => {
    onUnauthorized(() => {
      // Session ended (sign-out elsewhere, reset, deactivation): drop cached data; guards route to sign-in.
      resetSession(queryClient);
    });
  }, [queryClient]);
  const theme = useUi((s) => s.theme);
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={300}>
        <PreferenceSync />
        {children}
        <Toaster position="bottom-right" richColors closeButton theme={theme} style={{ fontFamily: "inherit" }} toastOptions={{ style: { borderRadius: "var(--hd-radius-control)" } }} />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
