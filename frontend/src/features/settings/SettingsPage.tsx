import { useQuery } from "@tanstack/react-query";
import { Lock, Monitor, Moon, Sun } from "lucide-react";
import { useMe } from "@/auth/session";
import type { Theme } from "@/auth/types";
import { Card, ErrorState, Spinner } from "@/components/ui/states";
import { PageHeader } from "@/layout/AppShell";
import { useSaveTheme } from "@/layout/UserMenu";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useUi } from "@/theme/theme";
import { ProfileCard } from "./ProfileCard";
import { SystemCard } from "./SystemCard";

interface Rules {
  rule_version: string;
  rules: { name: string; value: string; reference: string }[];
}

const THEMES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

export function SettingsPage() {
  const administrator = useMe().data?.capabilities.includes("manage_settings");
  const theme = useUi((s) => s.theme);
  const saveTheme = useSaveTheme();
  const rules = useQuery({ queryKey: ["rules"], queryFn: () => api<Rules>("/rules"), staleTime: Infinity });

  return (
    <>
      <PageHeader title="Settings" description="Appearance is personal. Planning rules are fixed and shown for reference." />
      <div className="grid gap-4 xl:grid-cols-[22rem_1fr]">
        <div className="space-y-4">
          <Card className="p-4">
            <h2 className="font-medium">Appearance</h2>
            <p className="mb-3 text-sm text-muted">Saved to your account.</p>
            <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
              {THEMES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={theme === t.value}
                  onClick={() => saveTheme(t.value)}
                  className={cn(
                    "flex flex-col items-center gap-1.5 rounded-md border border-border p-3 text-sm hover:bg-surface-2",
                    theme === t.value && "border-primary bg-primary/10 text-primary",
                  )}
                >
                  <t.icon className="size-5" aria-hidden />
                  {t.label}
                </button>
              ))}
            </div>
          </Card>
          <ProfileCard />
          {administrator && <SystemCard />}
        </div>

        <Card className="h-fit">
          <div className="flex items-center justify-between border-b border-border p-4">
            <div>
              <h2 className="font-medium">Planning rules</h2>
              <p className="text-sm text-muted">Read-only. Changes need an owner decision and a new rule version.</p>
            </div>
            {rules.data && (
              <span className="num inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted">
                <Lock className="size-3" aria-hidden /> v{rules.data.rule_version}
              </span>
            )}
          </div>
          {rules.isPending ? (
            <Spinner />
          ) : rules.isError ? (
            <ErrorState message={(rules.error as Error).message} onRetry={() => rules.refetch()} />
          ) : (
            <dl className="divide-y divide-border">
              {rules.data.rules.map((r) => (
                <div key={r.name} className="grid gap-1 px-4 py-3 sm:grid-cols-[16rem_1fr_6rem]">
                  <dt className="text-sm font-medium">{r.name}</dt>
                  <dd className="text-sm">{r.value}</dd>
                  <dd className="text-xs text-muted sm:text-right">{r.reference}</dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
      </div>
    </>
  );
}
