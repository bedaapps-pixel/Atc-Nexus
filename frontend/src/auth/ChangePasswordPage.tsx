import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useSignOut } from "@/layout/UserMenu";
import { ApiError, api } from "@/lib/api";
import { AuthLayout } from "./LoginPage";
import { useMe, useSetMe } from "./session";
import type { Me } from "./types";

const schema = z
  .object({
    current_password: z.string().min(1, "Enter your current password."),
    new_password: z.string().min(10, "Use at least 10 characters."),
    confirm: z.string(),
  })
  .refine((v) => v.new_password === v.confirm, { path: ["confirm"], message: "The passwords do not match." })
  .refine((v) => v.new_password !== v.current_password, { path: ["new_password"], message: "Choose a different password." });
type Values = z.infer<typeof schema>;

export function ChangePasswordForm({ onDone }: { onDone: (me: Me) => void }) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { current_password: "", new_password: "", confirm: "" } });
  const { errors, isSubmitting } = form.formState;
  const onSubmit = form.handleSubmit(async ({ current_password, new_password }) => {
    setError(null);
    try {
      onDone(await api<Me>("/auth/password", { method: "POST", body: { current_password, new_password } }));
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors.new_password) {
        form.setError("new_password", { message: err.fieldErrors.new_password });
      } else {
        setError(err instanceof ApiError ? err.message : "Could not change the password.");
      }
    }
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {error && (
        <p role="alert" className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <Field label="Current password" htmlFor="current_password" error={errors.current_password?.message}>
        <Input id="current_password" type="password" autoComplete="current-password" aria-invalid={!!errors.current_password} {...form.register("current_password")} />
      </Field>
      <Field label="New password" htmlFor="new_password" error={errors.new_password?.message} hint="At least 10 characters, not only digits, not a common password.">
        <Input id="new_password" type="password" autoComplete="new-password" aria-invalid={!!errors.new_password} {...form.register("new_password")} />
      </Field>
      <Field label="Repeat new password" htmlFor="confirm" error={errors.confirm?.message}>
        <Input id="confirm" type="password" autoComplete="new-password" aria-invalid={!!errors.confirm} {...form.register("confirm")} />
      </Field>
      <Button type="submit" className="w-full" loading={isSubmitting}>
        Change password
      </Button>
    </form>
  );
}

export function ChangePasswordPage() {
  const { data: me } = useMe();
  const setMe = useSetMe();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const forced = !!me?.must_change_password;
  const done = (updated: Me) => {
    setMe(updated);
    toast.success("Password changed. Other sessions were signed out.");
    navigate("/", { replace: true });
  };
  return (
    <AuthLayout
      title={forced ? "Set your password" : "Change password"}
      subtitle={forced ? "Your password is temporary. Choose a new one to continue." : "Other devices will be signed out."}
    >
      <ChangePasswordForm onDone={done} />
      <div className="mt-4 text-center">
        {forced ? (
          <Button variant="link" size="sm" onClick={() => signOut.mutate()}>
            Sign out
          </Button>
        ) : (
          <Button variant="link" size="sm" onClick={() => navigate(-1)}>
            Cancel
          </Button>
        )}
      </div>
    </AuthLayout>
  );
}
