import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, KeyRound, MoreHorizontal, Pencil, Plus, Search, UserCheck, UserX, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useMe } from "@/auth/session";
import { GRANT_LABEL, type User } from "@/auth/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Toolbar } from "@/components/ui/toolbar";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { PageHeader, Workspace } from "@/layout/Page";
import { ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useResetPassword, useUpdateUser, useUsers } from "./api";
import { TempPasswordDialog } from "./TempPasswordDialog";
import { UserFormDialog } from "./UserFormDialog";

type Confirm = { kind: "reset" | "deactivate" | "activate"; user: User } | null;

export function UsersPage() {
  const { data: me } = useMe();
  const users = useUsers();
  const update = useUpdateUser();
  const reset = useResetPassword();
  const [query, setQuery] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<User | undefined>();
  const [formOpen, setFormOpen] = useState(false);
  const [temp, setTemp] = useState<{ value: string; name: string } | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (users.data ?? []).filter(
      (u) => (showInactive || u.is_active) && (!q || `${u.full_name} ${u.username} ${u.department} ${u.position}`.toLowerCase().includes(q)),
    );
  }, [users.data, query, showInactive]);

  const columns = useMemo<ColumnDef<User, unknown>[]>(
    () => [
      {
        accessorKey: "full_name",
        header: "Name",
        cell: ({ row }) => (
          <div className="min-w-36">
            <div className="font-medium">{row.original.full_name}</div>
            <div className="text-xs text-muted">@{row.original.username}</div>
          </div>
        ),
      },
      { accessorKey: "role_label", header: "Role" },
      {
        id: "grants",
        header: "Permissions",
        enableSorting: false,
        cell: ({ row }) =>
          row.original.role === "super_admin" ? (
            <span className="text-xs text-muted">All</span>
          ) : row.original.grants.length ? (
            <div className="flex flex-wrap gap-1">
              {row.original.grants.map((g) => (
                <Badge key={g} tone="info">{GRANT_LABEL[g]}</Badge>
              ))}
            </div>
          ) : (
            <span className="text-xs text-muted">Role defaults</span>
          ),
      },
      { accessorKey: "department", header: "Department", cell: ({ getValue }) => (getValue() as string) || <span className="text-muted">—</span> },
      {
        accessorKey: "is_active",
        header: "Status",
        cell: ({ row }) =>
          row.original.is_active ? (
            row.original.must_change_password ? <Badge tone="warning"><KeyRound /> Password pending</Badge> : <Badge tone="success"><CheckCircle2 /> Active</Badge>
          ) : (
            <Badge><XCircle /> Inactive</Badge>
          ),
      },
      { accessorKey: "last_login", header: "Last sign-in", cell: ({ getValue }) => <span className="num whitespace-nowrap">{formatDateTime(getValue() as string | null)}</span> },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => {
          const u = row.original;
          const self = u.id === me?.id;
          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={`Actions for ${u.full_name}`}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => { setEditing(u); setFormOpen(true); }}><Pencil /> Edit</DropdownMenuItem>
                <DropdownMenuItem disabled={self} onSelect={() => setConfirm({ kind: "reset", user: u })}><KeyRound /> Reset password</DropdownMenuItem>
                <DropdownMenuSeparator />
                {u.is_active ? (
                  <DropdownMenuItem disabled={self} onSelect={() => setConfirm({ kind: "deactivate", user: u })}><UserX /> Deactivate</DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onSelect={() => setConfirm({ kind: "activate", user: u })}><UserCheck /> Reactivate</DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
      },
    ],
    [me?.id],
  );

  const runConfirm = async () => {
    if (!confirm) return;
    const { kind, user } = confirm;
    try {
      if (kind === "reset") {
        const r = await reset.mutateAsync(user.id);
        setTemp({ value: r.temporary_password ?? "", name: user.full_name });
      } else {
        await update.mutateAsync({ id: user.id, is_active: kind === "activate", expected_updated_at: user.updated_at });
        toast.success(kind === "activate" ? `${user.full_name} can sign in again.` : `${user.full_name} was deactivated and signed out.`);
      }
      setConfirm(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "The action failed.");
    }
  };

  return (
    <>
      <PageHeader
        title="Users"
        description="Named local accounts, roles and individual permissions."
        actions={
          <Button onClick={() => { setEditing(undefined); setFormOpen(true); }}>
            <Plus /> New user
          </Button>
        }
      />
      <Workspace className="lg:basis-auto">
        <Toolbar>
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter by name or department" aria-label="Filter users" className="pl-7" />
          </div>
          <label className="flex items-center gap-1.5 text-[13px]">
            <input type="checkbox" className="size-3.5 accent-action" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            Show inactive
          </label>
          <span className="num ml-auto text-xs text-muted">{rows.length} of {users.data?.length ?? 0}</span>
        </Toolbar>
        {users.isPending ? (
          <Spinner />
        ) : users.isError ? (
          <ErrorState message={(users.error as Error).message} onRetry={() => users.refetch()} />
        ) : (
          <DataTable
            caption="Users"
            data={rows}
            columns={columns}
            rowClassName={(u) => (u.is_active ? undefined : "bg-surface-2/50")}
            empty={<EmptyState title="No matching users" />}
          />
        )}
      </Workspace>

      <UserFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        user={editing}
        onCreated={(u) => setTemp({ value: u.temporary_password ?? "", name: u.full_name })}
      />
      <TempPasswordDialog value={temp?.value ?? null} name={temp?.name ?? ""} onClose={() => setTemp(null)} />
      <Dialog open={!!confirm} onOpenChange={(v) => !v && setConfirm(null)}>
        {confirm && (
          <DialogContent
            title={confirm.kind === "reset" ? "Reset password?" : confirm.kind === "deactivate" ? "Deactivate account?" : "Reactivate account?"}
            description={
              confirm.kind === "reset"
                ? `${confirm.user.full_name} will be signed out everywhere and must set a new password.`
                : confirm.kind === "deactivate"
                  ? `${confirm.user.full_name} will be signed out and cannot sign in. Their tasks and history are kept.`
                  : `${confirm.user.full_name} will be able to sign in again.`
            }
          >
            <DialogFooter>
              <Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
              <Button variant={confirm.kind === "deactivate" ? "danger" : "primary"} loading={update.isPending || reset.isPending} onClick={runConfirm}>
                {confirm.kind === "reset" ? "Reset password" : confirm.kind === "deactivate" ? "Deactivate" : "Reactivate"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
