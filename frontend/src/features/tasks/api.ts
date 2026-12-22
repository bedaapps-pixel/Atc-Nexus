import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Page } from "@/features/admin/api";
import type { Action } from "@/features/planning/api";
import { api } from "@/lib/api";

export interface Person {
  id: number;
  full_name: string;
  photo: string | null;
}

export interface Task {
  id: number;
  title: string;
  description: string;
  status: "open" | "completed";
  created_by: Person;
  created_at: string;
  assignee: Person;
  assigned_at: string;
  completed_by: Person | null;
  completed_at: string | null;
  updated_at: string;
  material_code: string;
  material_uom: string;
  order_ref: string;
  po: string;
  action: Action | "";
  pending_days: number;
  total_age: number;
  can_manage: boolean;
}

export interface HistoryItem {
  kind: "created" | "assigned" | "comment" | "completed";
  at: string;
  by: Person;
  to?: Person;
  text?: string;
}

export interface TaskDetail extends Task {
  history: HistoryItem[];
}

export type TaskViewName = "mine" | "team" | "completed";

export interface NewTask {
  title: string;
  description: string;
  assignee: number;
  material_code?: string;
  material_uom?: string;
  order_ref?: string;
  po?: string;
  action?: string;
  source_key?: string;
}

export type TaskDefaults = Partial<Omit<NewTask, "assignee">>;

export function useTasks(query: { view: TaskViewName; search: string; page: number; page_size: number }) {
  return useQuery({
    queryKey: ["tasks", "list", query],
    queryFn: ({ signal }) => api<Page<Task> & { counts: { mine: number; team: number } }>("/tasks/", { query, signal }),
    placeholderData: keepPreviousData,
  });
}

export function useTask(id: number) {
  return useQuery({ queryKey: ["tasks", id], queryFn: ({ signal }) => api<TaskDetail>(`/tasks/${id}`, { signal }) });
}

export function usePeople() {
  return useQuery({ queryKey: ["tasks", "people"], queryFn: ({ signal }) => api<{ results: Person[] }>("/tasks/people", { signal }).then((r) => r.results), staleTime: 60_000 });
}

/** Follow-up lines show their open task, so they are re-read with the task lists. */
function useTaskChange<V>(send: (v: V) => Promise<TaskDetail>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSettled: () => Promise.all([client.invalidateQueries({ queryKey: ["tasks"] }), client.invalidateQueries({ queryKey: ["data"], predicate: (q) => q.queryKey.includes("procurement/actions") })]),
  });
}

export const useCreateTask = () => useTaskChange((body: NewTask) => api("/tasks/", { method: "POST", body }));
export const useComment = (id: number) => useTaskChange((body: { body: string }) => api(`/tasks/${id}/comment`, { method: "POST", body }));
export const useAssign = (id: number) => useTaskChange((body: { holder: number; assignee: number; note: string }) => api(`/tasks/${id}/assign`, { method: "POST", body }));
export const useComplete = (id: number) => useTaskChange((body: { holder: number; note: string }) => api(`/tasks/${id}/complete`, { method: "POST", body }));
