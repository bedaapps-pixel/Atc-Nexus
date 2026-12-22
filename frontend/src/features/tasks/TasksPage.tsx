import { Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PersonName } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DataGrid, type GridColumn, Pager } from "@/components/ui/data-grid";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { useFreshness } from "@/features/datacenter/Freshness";
import { useFilters } from "@/features/planning/api";
import { useIsOpen, usePanel } from "@/features/planning/panel";
import { LinkButton, SearchBox, Segments } from "@/features/planning/parts";
import { ExportButton } from "@/features/reports/ExportButton";
import { Toolbar } from "@/components/ui/toolbar";
import { PageHeader, Workspace } from "@/layout/Page";
import { formatDateTime } from "@/lib/format";
import { type Task, type TaskViewName, useTasks } from "./api";
import { NewTaskDialog } from "./NewTaskDialog";
import { dayCount } from "./TaskView";

const SIZE = 50;

const EMPTY: Record<TaskViewName, { title: string; hint: string }> = {
  mine: { title: "Nothing is pending with you", hint: "A task appears here when a colleague hands it to you, or when you create one for yourself." },
  team: { title: "No open tasks in the team", hint: "Hand a follow-up to a colleague, for example a material to buy or a late delivery to chase, and see here who has it and for how long." },
  completed: { title: "No completed tasks yet", hint: "A task moves here with its whole history when someone completes it." },
};

export function TasksPage() {
  useFreshness();
  const filters = useFilters();
  const open = usePanel((s) => s.open);
  const [creating, setCreating] = useState(false);
  const raw = filters.get("view");
  const view: TaskViewName = raw === "team" || raw === "completed" ? raw : "mine";
  const tasks = useTasks({ view, search: filters.get("search"), page: filters.page, page_size: SIZE });
  const counts = tasks.data?.counts;
  const linked = Number(filters.get("task"));
  const { set } = filters;

  // A notification links to its task: open it once, then leave a clean address.
  useEffect(() => {
    if (!linked) return;
    open({ kind: "task", id: linked, title: `Task ${linked}` });
    set({ task: null });
  }, [linked, open, set]);

  const columns = useMemo<GridColumn<Task>[]>(() => {
    const done = view === "completed";
    return [
      { id: "title", header: "Task", width: 300, pinned: true, copy: (t) => t.title, cell: (t) => <LinkButton title={t.title} onClick={() => open({ kind: "task", id: t.id, title: t.title })}>{t.title}</LinkButton> },
      done
        ? { id: "completed_by", header: "Completed by", width: 160, cell: (t) => t.completed_by && <PersonName person={t.completed_by} /> }
        : { id: "assignee", header: "Pending with", width: 160, cell: (t) => <PersonName person={t.assignee} /> },
      { id: "pending", header: "Pending", width: 100, align: "right", cell: (t) => dayCount(t.pending_days) },
      { id: "age", header: "Total age", width: 100, align: "right", cell: (t) => dayCount(t.total_age) },
      { id: "material", header: "Material", width: 160, copy: (t) => t.material_code, cell: (t) => t.material_code || "—" },
      { id: "order", header: "Order", width: 150, copy: (t) => t.order_ref, cell: (t) => t.order_ref || "—" },
      { id: "po", header: "Purchase order", width: 140, copy: (t) => t.po, cell: (t) => t.po || "—" },
      { id: "by", header: "Created by", width: 150, cell: (t) => <PersonName person={t.created_by} /> },
      { id: "created", header: "Created", width: 150, cell: (t) => <span className="num">{formatDateTime(t.created_at)}</span> },
      done
        ? { id: "completed", header: "Completed", width: 150, cell: (t) => <span className="num">{formatDateTime(t.completed_at)}</span> }
        : { id: "updated", header: "Last update", width: 150, cell: (t) => <span className="num">{formatDateTime(t.updated_at)}</span> },
    ];
  }, [view, open]);

  return (
    <>
      <PageHeader title={view === "completed" ? "Completed Tasks" : undefined} description="Follow-ups between colleagues. Tasks never change planning quantities." actions={<><Button onClick={() => setCreating(true)}><Plus /> New task</Button><ExportButton report="tasks" filters={{ ...filters.pick(["search"]), view: [view] }} /></>} />
      <Workspace>
        <Toolbar>
          <Segments
            label="Which tasks"
            value={view}
            onChange={(v) => filters.set({ view: v })}
            options={[{ value: "mine", label: `My tasks${counts ? ` (${counts.mine})` : ""}` }, { value: "team", label: `Team tasks${counts ? ` (${counts.team})` : ""}` }, { value: "completed", label: "Completed" }]}
          />
          <SearchBox wide label="Search tasks" placeholder="Title, person, material, order or PO" value={filters.get("search")} onChange={(search) => filters.set({ search })} />
        </Toolbar>
        {tasks.isPending ? <Spinner /> : tasks.isError ? <ErrorState message={(tasks.error as Error).message} onRetry={() => tasks.refetch()} /> : (
          <DataGrid
            caption="Tasks"
            storageKey={view === "completed" ? "tasks-completed" : "tasks"}
            columns={columns}
            useCurrent={useIsOpen}
            rows={tasks.data.results}
            rowKey={(t) => String(t.id)}
            busy={tasks.isPlaceholderData}
            note={view === "completed" ? undefined : "Longest pending first"}
            footer={<Pager page={filters.page} count={tasks.data.count} pageSize={SIZE} noun="tasks" onPage={(p) => filters.set({ page: String(p) })} />}
            empty={
              filters.get("search") ? <EmptyState title="No matching tasks" /> : (
                <EmptyState title={EMPTY[view].title}>
                  {EMPTY[view].hint}
                  {view !== "completed" && <p className="mt-4"><Button variant="secondary" onClick={() => setCreating(true)}><Plus /> Create a task</Button></p>}
                </EmptyState>
              )
            }
          />
        )}
      </Workspace>
      {creating && <NewTaskDialog onClose={() => setCreating(false)} />}
    </>
  );
}
