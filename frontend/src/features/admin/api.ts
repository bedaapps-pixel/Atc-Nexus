import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { GrantName, Role, User } from "@/auth/types";
import { api } from "@/lib/api";

export type UserWithTemp = User & { temporary_password?: string };

export interface UserInput {
  username?: string;
  full_name: string;
  role: Role;
  position: string;
  department: string;
  email: string;
  grants: GrantName[];
  is_active?: boolean;
  expected_updated_at?: string;
}

export function useUsers() {
  return useQuery({ queryKey: ["users"], queryFn: () => api<{ results: User[] }>("/users/").then((r) => r.results) });
}

export function useCreateUser() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: UserInput) => api<UserWithTemp>("/users/", { method: "POST", body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["users"] }),
  });
}

export function useUpdateUser() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<UserInput> & { id: number }) => api<User>(`/users/${id}`, { method: "PATCH", body }),
    onSettled: () => client.invalidateQueries({ queryKey: ["users"] }),
  });
}

export function useResetPassword() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api<UserWithTemp>(`/users/${id}/reset-password`, { method: "POST" }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["users"] }),
  });
}

export interface AuditEvent {
  id: number;
  at: string;
  actor: number | null;
  actor_name: string;
  actor_full_name: string;
  action: string;
  result: "success" | "failure" | "denied";
  target_type: string;
  target_id: string;
  target_label: string;
  ip_address: string | null;
  detail: Record<string, unknown>;
}

export interface Page<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface AuditFilters {
  action?: string;
  actor?: string;
  result?: string;
  from?: string;
  to?: string;
  page: number;
}

export function useAudit(filters: AuditFilters) {
  return useQuery({
    queryKey: ["audit", filters],
    queryFn: ({ signal }) => api<Page<AuditEvent>>("/audit/", { query: { ...filters, page_size: 50 }, signal }),
    placeholderData: keepPreviousData,
  });
}
