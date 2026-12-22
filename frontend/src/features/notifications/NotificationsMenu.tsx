import * as Popover from "@radix-ui/react-popover";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, DatabaseZap, ListChecks, MessageSquare, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Notification {
  id: number;
  kind: "revision" | "task_assigned" | "task_comment" | "error";
  title: string;
  body: string;
  task_id: number | null;
  revision: number | null;
  created_at: string;
  read: boolean;
}

interface Inbox {
  unread: number;
  results: Notification[];
}

const ICON = { revision: DatabaseZap, task_assigned: ListChecks, task_comment: MessageSquare, error: TriangleAlert };
const KEY = ["notifications"];

export function NotificationsMenu() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const inbox = useQuery({ queryKey: KEY, queryFn: ({ signal }) => api<Inbox>("/notifications/", { signal }), refetchInterval: 60_000, refetchOnWindowFocus: true });
  const read = useMutation({
    mutationFn: (body: { id: number } | { up_to: number }) => api<Inbox>("/notifications/read", { method: "POST", body }),
    onSuccess: (data) => client.setQueryData(KEY, data),
  });
  const unread = inbox.data?.unread ?? 0;
  const rows = inbox.data?.results ?? [];

  const go = (n: Notification) => {
    setOpen(false);
    if (!n.read) read.mutate({ id: n.id });
    if (n.kind === "error") return void navigate("/settings/errors");
    if (n.task_id === null) return void navigate("/data-center/history");
    void client.invalidateQueries({ queryKey: ["tasks"] });
    void navigate(`/tasks?task=${n.task_id}`);
  };

  return (
    <Popover.Root open={open} onOpenChange={(next) => { setOpen(next); if (next) void inbox.refetch(); }}>
      <Popover.Trigger asChild>
        <Button variant="ghost" size="icon" className="relative text-muted" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
          <Bell />
          {unread > 0 && <span aria-hidden className="num absolute right-0.5 top-0.5 min-w-4 rounded-full bg-danger px-1 text-center text-[10px] font-semibold leading-4 text-white dark:text-action-fg">{unread > 99 ? "99+" : unread}</span>}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} collisionPadding={8} aria-label="Notifications" className="z-50 w-[min(24rem,calc(100vw-1rem))] rounded-lg border border-border bg-surface text-sm shadow-pop">
          <div className="flex h-11 items-center justify-between border-b border-border px-4">
            <p className="font-medium">Notifications</p>
            {unread > 0 && rows[0] && <Button variant="link" size="sm" className="px-0" disabled={read.isPending} onClick={() => read.mutate({ up_to: rows[0]!.id })}>Mark all as read</Button>}
          </div>
          {inbox.isError && <p role="alert" className="p-4 text-danger">Notifications could not be loaded.</p>}
          {!inbox.isError && rows.length === 0 && <p className="p-4 text-muted">{inbox.isPending ? "Loading…" : "You have no notifications."}</p>}
          <ul className="max-h-[min(28rem,70vh)] overflow-y-auto">
            {rows.map((n) => {
              const Icon = ICON[n.kind];
              return (
                <li key={n.id} className="border-b border-border last:border-b-0">
                  <button type="button" onClick={() => go(n)} className={cn("flex w-full gap-3 px-4 py-3 text-left hover:bg-surface-2", !n.read && "bg-primary/5")}>
                    <Icon className={cn("mt-0.5 size-4 shrink-0", n.read ? "text-muted" : "text-primary")} aria-hidden />
                    <span className="min-w-0">
                      <span className={cn("block break-words", !n.read && "font-medium")}>{!n.read && <><span className="sr-only">Unread:</span> </>}{n.title}</span>
                      {n.body && <span className="mt-0.5 line-clamp-2 break-words text-muted">{n.body}</span>}
                      <span className="num mt-0.5 block text-xs text-muted">{formatDateTime(n.created_at)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
