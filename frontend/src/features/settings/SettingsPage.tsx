import { useQuery } from "@tanstack/react-query";
import { Lock, type LucideIcon, Monitor, Moon, Rows2, Rows4, Sun } from "lucide-react";
import { useMe } from "@/auth/session";
import type { Theme } from "@/auth/types";
import { Card, ErrorState, Spinner } from "@/components/ui/states";
import { PageBody, PageHeader } from "@/layout/Page";
import { useSaveTheme } from "@/layout/UserMenu";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { type Density, useUi } from "@/theme/theme";
import { ProfileCard } from "./ProfileCard";
import { SystemCard } from "./SystemCard";

interface Rules {
  rule_version: string;
  rules: { name: string; value: string; reference: string }[];
}

const THEMES: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

const DENSITIES: { value: Density; label: string; icon: LucideIcon }[] = [
  { value: "compact", label: "Compact", icon: Rows4 },
  { value: "comfortable", label: "Comfortable", icon: Rows2 },
];

function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string; icon: LucideIcon }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex flex-1 flex-col items-center gap-1.5 rounded-md border border-border-strong p-3 text-sm hover:bg-surface-2",
            value === o.value && "border-primary bg-primary/10 font-medium text-primary hover:bg-primary/10",
          )}
        >
          <o.icon className="size-5" aria-hidden />
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SettingsPage() {
  const administrator = useMe().data?.capabilities.includes("manage_settings");
  const theme = useUi((s) => s.theme);
  const density = useUi((s) => s.density);
  const setDensity = useUi((s) => s.setDensity);
  const saveTheme = useSaveTheme();
  const rules = useQuery({ queryKey: ["rules"], queryFn: () => api<Rules>("/rules"), staleTime: Infinity });

  return (
    <>
      <PageHeader title="Settings" description="Appearance is personal. Planning rules are fixed and shown for reference." />
      <PageBody className="grid gap-4 xl:grid-cols-[22rem_1fr]">
        <div className="space-y-4">
          <Card className="p-4">
            <h2 className="font-medium">Appearance</h2>
            <p className="mb-3 text-sm text-muted">Saved to your account.</p>
            <Choice label="Theme" options={THEMES} value={theme} onChange={saveTheme} />
            <h3 className="mb-0.5 mt-5 text-sm font-medium">Table rows</h3>
            <p className="mb-3 text-sm text-muted">Kept in this browser.</p>
            <Choice label="Table rows" options={DENSITIES} value={density} onChange={setDensity} />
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
      </PageBody>
    </>
  );
}
