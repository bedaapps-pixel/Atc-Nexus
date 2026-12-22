import { useEffect } from "react";
import { useSearchParams } from "react-router";
import { type PanelEntry, usePanel } from "./panel";

const RANGE = { first: 0, last: 5, granularity: "month" as const };

function entryOf(link: string): PanelEntry | null {
  const at = link.indexOf(":");
  const [kind, ref] = [link.slice(0, at), link.slice(at + 1)];
  if (!ref) return null;
  if (kind === "order") return { kind, ref, range: RANGE };
  if (kind === "po" || kind === "supplier") return { kind: "receipts", by: kind, value: ref, range: RANGE };
  return null;
}

/** Search results and favorites link to a list with `open=order:REF`; the record opens once and the address stays clean. */
export function LinkedPanel() {
  const [params, setParams] = useSearchParams();
  const open = usePanel((s) => s.open);
  const link = params.get("open");
  useEffect(() => {
    if (link === null) return;
    const entry = entryOf(link);
    if (entry) open(entry);
    setParams((prev) => { const next = new URLSearchParams(prev); next.delete("open"); return next; }, { replace: true });
  }, [link, open, setParams]);
  return null;
}
