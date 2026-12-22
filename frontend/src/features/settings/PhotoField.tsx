import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { Me, User } from "@/auth/types";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

/** Changes the photo at once, apart from the form it may stand in. Without `userId` it is one's own. */
export function PhotoField({ name, photo, userId }: { name: string; photo: string | null; userId?: number }) {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const path = userId === undefined ? "/auth/me/photo" : `/users/${userId}/photo`;
  // A form keeps the account as it was when it opened, so the last answer of the server is newer.
  const [saved, setSaved] = useState<string | null>();
  const shown = saved === undefined ? photo : saved;
  const save = useMutation({
    mutationFn: (file: File | null) => {
      if (!file) return api<User>(path, { method: "DELETE" });
      const body = new FormData();
      body.append("photo", file);
      return api<User>(path, { method: "PUT", body });
    },
    onSuccess: (user) => {
      setSaved(user.photo);
      client.setQueryData<Me>(["me"], (me) => (me?.id === user.id ? { ...me, photo: user.photo } : me));
      void client.invalidateQueries({ queryKey: ["users"] });
      void client.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
  return (
    <div className="flex items-center gap-4">
      <Avatar name={name} photo={shown} size="lg" />
      <div className="min-w-0">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" loading={save.isPending} onClick={() => input.current?.click()}>
            {shown ? "Change photo" : "Add photo"}
          </Button>
          {shown && <Button type="button" variant="ghost" size="sm" disabled={save.isPending} onClick={() => save.mutate(null)}>Remove photo</Button>}
        </div>
        <p className="mt-1 text-xs text-muted">JPEG, PNG or WebP, up to 10 MB.</p>
        {save.isError && <p role="alert" className="mt-1 text-sm text-danger">{save.error.message}</p>}
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label={`Photo of ${name}`}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // the same file can be chosen again after an error
            if (file) save.mutate(file);
          }}
        />
      </div>
    </div>
  );
}
