import { useState } from "react";
import { toast } from "sonner";
import { useMe } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field, Input, inputClass, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { type TaskDefaults, useCreateTask, usePeople } from "./api";

/** Create a task, optionally about a material, order, PO or follow-up action. */
export function NewTaskDialog({ defaults = {}, onClose }: { defaults?: TaskDefaults; onClose: () => void }) {
  const { data: me } = useMe();
  const people = usePeople();
  const create = useCreateTask();
  const [title, setTitle] = useState((defaults.title ?? "").slice(0, 200));
  const [description, setDescription] = useState(defaults.description ?? "");
  const [assignee, setAssignee] = useState("");
  const about = [defaults.material_code, defaults.order_ref, defaults.po].filter(Boolean).join(", ");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title="New task" description={about ? `About ${about}` : undefined}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate({ ...defaults, title: title.trim(), description: description.trim(), assignee: Number(assignee || me?.id) }, {
              onSuccess: (t) => {
                toast.success(`Task assigned to ${t.assignee.full_name}.`);
                onClose();
              },
            });
          }}
        >
          <Field label="Title" htmlFor="task-title"><Input id="task-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} autoFocus /></Field>
          <Field label="Description" htmlFor="task-description">
            <textarea id="task-description" rows={5} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} className={cn(inputClass, "h-auto py-2")} />
          </Field>
          <Field label="Assign to" htmlFor="task-assignee">
            <Select id="task-assignee" value={assignee || me?.id} onChange={(e) => setAssignee(e.target.value)}>
              {(people.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.id === me?.id ? " (me)" : ""}</option>)}
            </Select>
          </Field>
          {create.isError && <p role="alert" className="text-sm text-danger">{create.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={create.isPending} disabled={!title.trim() || !people.data}>Create task</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
