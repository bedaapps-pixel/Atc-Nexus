import { useMutation, useQueryClient } from "@tanstack/react-query";
import { KeyRound, LogOut, Monitor, Moon, Sun } from "lucide-react";
import { useNavigate } from "react-router";
import { resetSession, useMe } from "@/auth/session";
import type { Me, Theme } from "@/auth/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useUi } from "@/theme/theme";

export function useSaveTheme() {
  const setTheme = useUi((s) => s.setTheme);
  const client = useQueryClient();
  return (theme: Theme) => {
    setTheme(theme);
    api<Me>("/auth/me/preferences", { method: "PATCH", body: { theme } })
      .then((me) => client.setQueryData(["me"], me))
      .catch(() => undefined); // appearance still applies locally
  };
}

export function useSignOut() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" }),
    onSettled: () => {
      resetSession(client);
      navigate("/login", { replace: true });
    },
  });
}

export function UserMenu({ named, className }: { named?: boolean; className?: string }) {
  const { data: me } = useMe();
  const theme = useUi((s) => s.theme);
  const saveTheme = useSaveTheme();
  const signOut = useSignOut();
  const navigate = useNavigate();
  if (!me) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn("flex items-center gap-2.5 rounded-md p-1 hover:bg-surface-2", className)}
        aria-label={`Account menu for ${me.full_name}`}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-brand text-xs font-semibold text-brand-fg">{initials(me.full_name)}</span>
        {named && (
          <span className="min-w-0 text-left leading-tight">
            <span className="block truncate text-[13px] font-medium">{me.full_name}</span>
            <span className="block truncate text-xs text-muted">{me.role_label}</span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        <DropdownMenuLabel>
          <span className="block text-sm font-medium text-text">{me.full_name}</span>
          <span className="block font-normal">@{me.username}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate("/account/password")}>
          <KeyRound /> Change password
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Appearance</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={(v) => saveTheme(v as Theme)}>
          <DropdownMenuRadioItem value="light"><Sun /> Light</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark"><Moon /> Dark</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system"><Monitor /> System</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => signOut.mutate()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
