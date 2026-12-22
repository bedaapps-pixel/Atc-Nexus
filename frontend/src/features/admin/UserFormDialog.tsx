import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { GRANT_LABEL, GRANTABLE, type GrantName, ROLE_LABEL, type Role, type User } from "@/auth/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { PhotoField } from "@/features/settings/PhotoField";
import { ApiError } from "@/lib/api";
import { useCreateUser, useUpdateUser, type UserWithTemp } from "./api";

const schema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9._-]{2,63}$/, "Use 3–64 lowercase letters, digits, dot, dash or underscore."),
  full_name: z.string().trim().min(1, "Enter the full name.").max(150),
  role: z.enum(["super_admin", "engineer", "viewer"]),
  position: z.string().trim().max(120),
  department: z.string().trim().max(120),
  email: z.union([z.literal(""), z.email("Enter a valid email address.")]),
  grants: z.array(z.enum(["publish_data", "manage_exclusions", "approve_overlap", "export_reports", "task_manager"])),
});
type Values = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  user?: User;
  onCreated?: (user: UserWithTemp) => void;
}

export function UserFormDialog({ open, onOpenChange, user, onCreated }: Props) {
  const create = useCreateUser();
  const update = useUpdateUser();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<Values>({ resolver: zodResolver(schema) });
  const { errors, isSubmitting } = form.formState;
  const role = form.watch("role") as Role | undefined;
  const grants = form.watch("grants") ?? [];

  useEffect(() => {
    if (!open) return;
    setError(null);
    form.reset({
      username: user?.username ?? "",
      full_name: user?.full_name ?? "",
      role: user?.role ?? "engineer",
      position: user?.position ?? "",
      department: user?.department ?? "",
      email: user?.email ?? "",
      grants: user?.grants ?? [],
    });
  }, [open, user, form]);

  // Grants the chosen role cannot hold are dropped as soon as the role changes.
  useEffect(() => {
    if (!role) return;
    const allowed = GRANTABLE[role];
    const kept = (form.getValues("grants") ?? []).filter((g) => allowed.includes(g));
    if (kept.length !== (form.getValues("grants") ?? []).length) form.setValue("grants", kept);
  }, [role, form]);

  const toggleGrant = (g: GrantName) =>
    form.setValue("grants", grants.includes(g) ? grants.filter((x) => x !== g) : [...grants, g], { shouldDirty: true });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      if (user) {
        const { username: _u, ...rest } = values;
        await update.mutateAsync({ id: user.id, ...rest, expected_updated_at: user.updated_at });
        onOpenChange(false);
      } else {
        const created = await create.mutateAsync(values);
        onOpenChange(false);
        onCreated?.(created);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const fields = err.fieldErrors;
        let mapped = false;
        for (const key of Object.keys(fields)) {
          if (key in values) {
            form.setError(key as keyof Values, { message: fields[key] });
            mapped = true;
          }
        }
        if (!mapped) setError(err.message);
      } else setError("Could not save the account.");
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={user ? `Edit ${user.full_name}` : "New user"} description={user ? `@${user.username}` : "A temporary password is generated. The user must change it at first sign-in."}>
        <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
          {error && (
            <p role="alert" className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger sm:col-span-2">
              {error}
            </p>
          )}
          {user && (
            <div className="sm:col-span-2">
              <PhotoField key={user.id} name={user.full_name} photo={user.photo} userId={user.id} />
            </div>
          )}
          {!user && (
            <Field label="Username" htmlFor="u-username" error={errors.username?.message}>
              <Input id="u-username" autoComplete="off" aria-invalid={!!errors.username} {...form.register("username")} />
            </Field>
          )}
          <Field label="Full name" htmlFor="u-full_name" error={errors.full_name?.message} className={user ? "sm:col-span-2" : undefined}>
            <Input id="u-full_name" aria-invalid={!!errors.full_name} {...form.register("full_name")} />
          </Field>
          <Field label="Role" htmlFor="u-role">
            <Select id="u-role" {...form.register("role")}>
              {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Email" htmlFor="u-email" error={errors.email?.message}>
            <Input id="u-email" type="email" aria-invalid={!!errors.email} {...form.register("email")} />
          </Field>
          <Field label="Position" htmlFor="u-position">
            <Input id="u-position" {...form.register("position")} />
          </Field>
          <Field label="Department" htmlFor="u-department">
            <Input id="u-department" {...form.register("department")} />
          </Field>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-sm font-medium">Individual permissions</legend>
            {role === "super_admin" ? (
              <p className="text-sm text-muted">Super Admins hold every permission.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {role &&
                  GRANTABLE[role].map((g) => (
                    <label key={g} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-surface-2">
                      <input type="checkbox" className="size-4" checked={grants.includes(g)} onChange={() => toggleGrant(g)} />
                      {GRANT_LABEL[g]}
                    </label>
                  ))}
              </div>
            )}
          </fieldset>
          <div className="sm:col-span-2">
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={isSubmitting}>
                {user ? "Save changes" : "Create user"}
              </Button>
            </DialogFooter>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
