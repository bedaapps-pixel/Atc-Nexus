import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";

export function TempPasswordDialog({ value, name, onClose }: { value: string | null; name: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!value) return;
    await navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopied(true);
  };
  return (
    <Dialog
      open={!!value}
      onOpenChange={(v) => {
        if (!v) {
          setCopied(false);
          onClose();
        }
      }}
    >
      <DialogContent title="Temporary password" description={`Give this to ${name} privately. It is shown only once and must be changed at first sign-in.`}>
        <div className="flex items-center gap-2 rounded-md border border-border bg-surface-2 p-3">
          <code className="num flex-1 select-all break-all font-mono text-base tracking-wide">{value}</code>
          <Button variant="secondary" size="sm" onClick={copy} aria-label="Copy temporary password">
            {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
