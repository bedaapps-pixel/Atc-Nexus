import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";

interface Props {
  title: string;
  description: string;
  action: string;
  pending: boolean;
  error: Error | null;
  onSubmit: (reason: string) => void;
  onClose: () => void;
}

/** Take a shared decision back. Everyone sees the reason in the history. */
export function ReasonDialog({ title, description, action, pending, error, onSubmit, onClose }: Props) {
  const [reason, setReason] = useState("");
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title={title} description={description}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(reason.trim());
          }}
        >
          <Field label="Reason" htmlFor="undo-reason"><Input id="undo-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
          {error && <p role="alert" className="mt-3 text-sm text-danger">{error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={pending} disabled={!reason.trim()}>{action}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
