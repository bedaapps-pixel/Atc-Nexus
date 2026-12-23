import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Barcode, Building2, ClipboardCheck, CornerDownLeft, FileText, Filter, Loader2, type LucideIcon, Package, Search, ShoppingCart, Star } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useMe } from "@/auth/session";
import { favoriteUrl, recordUrl, useFavorites } from "@/features/favorites/api";
import { QUICK_FILTERS } from "@/features/overview/quickFilters";
import { usePlan } from "@/features/planning/api";
import { cn } from "@/lib/utils";
import { useUi } from "@/theme/theme";
import { navGroups, visibleNav } from "./nav";

type RecordKind = "material" | "order" | "po" | "sec_item" | "supplier" | "so_line";
interface Found { kind: RecordKind; more: boolean; results: { ref?: string; code?: string; uom?: string; note: string }[] }
interface Item { id: string; label: string; note: string; to: string; icon: LucideIcon }
interface Group { title: string; items: Item[]; more?: boolean }

const RECORDS: Record<RecordKind, { title: string; icon: LucideIcon; to: (r: Found["results"][number]) => string }> = {
  material: { title: "Materials", icon: Package, to: (r) => favoriteUrl({ kind: "material", key: r.code!, uom: r.uom! }) },
  order: { title: "Manufacturing orders", icon: ClipboardCheck, to: (r) => recordUrl("order", r.ref!) },
  po: { title: "Purchase orders", icon: ShoppingCart, to: (r) => recordUrl("po", r.ref!) },
  sec_item: { title: "SEC Items", icon: Barcode, to: (r) => `/mo-readiness?${new URLSearchParams({ last: "11", sec: r.ref! })}` },
  supplier: { title: "Suppliers", icon: Building2, to: (r) => recordUrl("supplier", r.ref!) },
  so_line: { title: "Sales order lines", icon: FileText, to: (r) => `/mo-readiness?${new URLSearchParams({ last: "11", search: r.ref! })}` },
};
const RANGE = { first: 0, last: 5 };

/** The K key, also while an Arabic layout is on and the key types another letter. */
const isK = (e: KeyboardEvent) => e.key.toLowerCase() === "k" || (e.code === "KeyK" && !/^[a-z]$/i.test(e.key));

/** Ctrl+K: pages, quick filters, favorites and every record of the active snapshot. */
export function CommandPalette() {
  const open = useUi((s) => s.paletteOpen);
  const setOpen = useUi((s) => s.setPaletteOpen);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && isK(e)) {
        e.preventDefault();
        setOpen(!useUi.getState().paletteOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="hd-scrim" />
        <DialogPrimitive.Content className="fixed left-1/2 top-[8vh] z-50 w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface shadow-pop sm:top-[22vh]">
          <DialogPrimitive.Title className="sr-only">Search</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Find a page, material, order, purchase order, SEC Item, supplier or sales order line</DialogPrimitive.Description>
          <Palette onClose={() => setOpen(false)} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Palette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const canPlan = !!me?.capabilities.includes("view_plan");
  const q = query.trim();
  const favorites = useFavorites().data;

  useEffect(() => {
    const t = setTimeout(() => setTerm(q), 200);
    return () => clearTimeout(t);
  }, [q]);
  const wanted = canPlan && q.length >= 2;
  const records = usePlan<{ groups: Found[] }>("search", { q: term }, wanted && term.length >= 2);
  // Results of an earlier term stay hidden, so Enter can never open a record that was not typed.
  const settled = wanted && term === q && !records.isPlaceholderData;
  const found = settled ? records.data : undefined;

  const groups = useMemo<Group[]>(() => {
    const has = (text: string) => text.toLowerCase().includes(q.toLowerCase());
    const pages = navGroups(visibleNav(me?.capabilities ?? [])).flatMap(({ head, rest }) => [{ ...head, under: "" }, ...rest.map((i) => ({ ...i, under: head.label }))]).filter((i) => has(`${i.label} ${i.under} ${i.keywords ?? ""}`));
    const quick = canPlan ? QUICK_FILTERS.filter((f) => has(f.label)) : [];
    const stars = (favorites ?? []).filter((f) => f.available && has(`${f.label} ${f.note}`)).slice(0, q ? 5 : 8);
    return [
      { title: "Favorites", items: stars.map((f) => ({ id: `f${f.id}`, label: f.label, note: f.note, to: favoriteUrl(f), icon: Star })) },
      { title: "Pages", items: pages.map((i) => ({ id: i.to, label: i.label, note: i.under, to: i.to, icon: i.icon })) },
      { title: "Quick filters", items: quick.map((f) => ({ id: f.label, label: f.label, note: f.hint, to: f.to(RANGE), icon: Filter })) },
      ...(found?.groups ?? []).map((g) => ({
        title: RECORDS[g.kind].title, more: g.more,
        items: g.results.map((r) => ({ id: `${g.kind} ${r.ref ?? r.code} ${r.uom ?? ""}`, label: r.ref ?? r.code!, note: [r.uom, r.note].filter(Boolean).join(", "), to: RECORDS[g.kind].to(r), icon: RECORDS[g.kind].icon })),
      })),
    ].filter((g) => g.items.length > 0);
  }, [q, me, canPlan, favorites, found]);

  const flat = groups.flatMap((g) => g.items);
  const current = Math.min(active, Math.max(0, flat.length - 1));
  const go = (item: Item | undefined) => {
    if (!item) return;
    onClose();
    void navigate(item.to);
  };
  const move = (to: number) => {
    setActive(to);
    list.current?.querySelector(`#palette-${to}`)?.scrollIntoView?.({ block: "nearest" });
  };
  const waiting = wanted && !settled && !records.isError;

  return (
    <>
      <div className="flex items-center gap-2 border-b border-border px-4">
        {waiting ? <Loader2 className="size-4 animate-spin text-muted" aria-hidden /> : <Search className="size-4 text-muted" aria-hidden />}
        <input
          autoFocus
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); move(Math.min(current + 1, flat.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); move(Math.max(current - 1, 0)); }
            else if (e.key === "Enter") { e.preventDefault(); go(flat[current]); }
          }}
          placeholder={canPlan ? "Material, order, PO, SEC Item, supplier or page" : "Search pages"}
          aria-label="Search"
          role="combobox"
          aria-expanded
          aria-controls="palette-results"
          aria-activedescendant={flat[current] ? `palette-${current}` : undefined}
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        />
      </div>
      <div id="palette-results" ref={list} role="listbox" aria-label="Results" aria-busy={waiting} className="max-h-[min(26rem,52vh)] overflow-y-auto p-1">
        {groups.map((g) => (
          <div key={g.title} role="group" aria-label={g.title}>
            <p aria-hidden className="flex justify-between px-3 pb-1 pt-2 text-xs font-medium text-muted">{g.title}{g.more && <span className="font-normal">More match. Type more to narrow.</span>}</p>
            {g.items.map((item) => {
              const i = flat.indexOf(item);
              return (
                <div
                  key={item.id}
                  id={`palette-${i}`}
                  role="option"
                  aria-selected={i === current}
                  onMouseMove={() => i !== current && setActive(i)}
                  onClick={() => go(item)}
                  className={cn("flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm", i === current && "bg-chosen")}
                >
                  <item.icon className="size-4 shrink-0 text-muted" aria-hidden />
                  <span className="max-w-[60%] shrink-0 truncate">{item.label}</span>
                  <span className="min-w-0 flex-1 truncate text-right text-xs text-muted">{item.note}</span>
                  <CornerDownLeft className={cn("size-3.5 shrink-0 text-muted", i !== current && "invisible")} aria-hidden />
                </div>
              );
            })}
          </div>
        ))}
        {flat.length === 0 && !waiting && !records.isError && <p className="px-3 py-6 text-center text-sm text-muted">No matches</p>}
        {wanted && records.isError && <p role="alert" className="px-3 py-4 text-center text-sm text-danger">Records could not be searched. {(records.error as Error).message}</p>}
      </div>
    </>
  );
}
