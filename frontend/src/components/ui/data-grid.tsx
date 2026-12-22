import * as Popover from "@radix-ui/react-popover";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Columns3, Copy } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { useUi } from "@/theme/theme";
import { Button } from "./button";
import { useToolbarSlot } from "./toolbar";

export interface GridColumn<T> {
  id: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  width?: number;
  align?: "right";
  /** Server sort key; absent when the column cannot be sorted. */
  sort?: string;
  /** Stays in place while scrolling sideways. Pinned columns come first. */
  pinned?: boolean;
  /** Columns under one heading, for example a month. */
  group?: string;
  /** Columns that are shown, hidden and sized together, for example one measure across all months. */
  family?: { id: string; label: string };
  hiddenByDefault?: boolean;
  /** Heading while every group shows only one column, so the group needs no heading of its own. */
  solo?: string;
  /** Plain value for Ctrl+C. */
  copy?: (row: T) => string | null | undefined;
}

interface Saved {
  widths: Record<string, number>;
  hidden: Record<string, boolean>;
  order: string[];
}

interface Props<T> {
  columns: GridColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** Spoken name of a row, when the key is not readable. */
  rowLabel?: (row: T) => string;
  caption: string;
  /** Personal layout (widths, visibility, order) is kept in this browser under this name. */
  storageKey: string;
  sort?: string;
  onSort?: (sort: string) => void;
  empty?: React.ReactNode;
  /** One line under the table that explains what it shows. */
  note?: React.ReactNode;
  /** Page controls, at the end of the same line. */
  footer?: React.ReactNode;
  /** Adds a checkbox per row, to copy the first column of the chosen rows. Names what is copied, for example "codes". */
  selectable?: string;
  expanded?: (row: T) => React.ReactNode;
  busy?: boolean;
  /** Rows have room for a second line. */
  tall?: boolean;
  /** Hook that tells whether a row's details are open beside the table. Each row asks for itself, so opening one leaves the rest alone. */
  useCurrent?: (rowKey: string) => boolean;
}

const never = () => false;
const VIRTUAL_FROM = 60;
const ROW_HEIGHT = { compact: 32, comfortable: 40 };
const TALL_ROW_HEIGHT = { compact: 44, comfortable: 52 };
const BOX = 32;
/** Extra room at both ends, so the first and last column line up with the toolbar above. */
const EDGE = 12;
const MIN_WIDTH = 64;
const familyOf = <T,>(c: GridColumn<T>) => c.family?.id ?? c.id;

function useSaved(key: string) {
  const name = `nexus.grid.${key}`;
  const [saved, setSaved] = useState<Saved>(() => {
    const blank = { widths: {}, hidden: {}, order: [] };
    try {
      return { ...blank, ...JSON.parse(localStorage.getItem(name) ?? "{}") };
    } catch {
      return blank;
    }
  });
  const update = (next: Saved) => {
    setSaved(next);
    try {
      localStorage.setItem(name, JSON.stringify(next));
    } catch {
      // Private browsing: the layout lasts until the page closes.
    }
  };
  return [saved, update] as const;
}

function nextSort(sort: string, key: string, additive: boolean): string {
  const terms = sort ? sort.split(",") : [];
  const now = terms.find((t) => t.replace("-", "") === key);
  const next = now === undefined ? key : now === key ? `-${key}` : null;
  if (!additive) return next ?? "";
  return (now === undefined ? [...terms, next] : terms.map((t) => (t === now ? next : t))).filter(Boolean).join(",");
}

/** Dense planning table: sticky headings, frozen and resizable columns, saved layout, arrow keys and copy. */
export function DataGrid<T>({ columns, rows, rowKey, rowLabel = rowKey, caption, storageKey, sort = "", onSort, empty, note, footer, selectable, expanded, busy, tall, useCurrent = never }: Props<T>) {
  const rowHeight = (tall ? TALL_ROW_HEIGHT : ROW_HEIGHT)[useUi((s) => s.density)];
  const slot = useToolbarSlot();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [saved, save] = useSaved(storageKey);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const scroller = useRef<HTMLDivElement>(null);
  const isHidden = (c: GridColumn<T>) => saved.hidden[familyOf(c)] ?? c.hiddenByDefault ?? false;
  const widthOf = (c: GridColumn<T>) => saved.widths[familyOf(c)] ?? c.width ?? 120;
  const position = (c: GridColumn<T>) => {
    const i = saved.order.indexOf(familyOf(c));
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const arranged = [
    ...columns.filter((c) => c.pinned),
    ...columns.filter((c) => !c.pinned && !c.group).sort((a, b) => position(a) - position(b)),
    ...columns.filter((c) => !c.pinned && c.group),
  ];
  const shown = arranged.filter((c) => !isHidden(c));
  const grouped = shown.filter((c) => c.group);
  const solo = grouped.every((c) => c.solo) && new Set(grouped.map((c) => c.group)).size === grouped.length;
  const visible = solo ? shown.map((c) => (c.group ? { ...c, group: undefined, header: c.solo! } : c)) : shown;
  const leadCells = (selectable ? 1 : 0) + (expanded ? 1 : 0);
  const lead = leadCells ? leadCells * BOX + EDGE : 0;
  const expandAt = selectable ? lead - BOX : 0;
  let left = lead;
  // Where and how each column stands, worked out once for its heading and all its cells.
  const placed = visible.map((c, i) => {
    const first = i === 0 && leadCells === 0;
    const last = i === visible.length - 1;
    const width = widthOf(c) + (first ? EDGE : 0) + (last ? EDGE : 0);
    const at = left;
    if (c.pinned) left += width;
    const className = cn("px-2", first && "pl-4 md:pl-5", last && "pr-4 md:pr-5", c.group && visible[i - 1]?.group !== c.group && "border-l", c.pinned && "sticky", c.pinned && !visible[i + 1]?.pinned && "border-r");
    return { c, width, className, style: c.pinned ? { left: at } : undefined };
  });
  const total = lead + placed.reduce((n, p) => n + p.width, 0);
  const groups = visible.reduce<{ label: string; span: number }[]>((acc, c) => {
    const last = acc.at(-1);
    if (c.group && last?.label === c.group) last.span += 1;
    else if (c.group) acc.push({ label: c.group, span: 1 });
    return acc;
  }, []);
  // Under month headings, every other column spans both header rows.
  const rowSpan = groups.length > 0 ? 2 : undefined;

  const virtual = rows.length > VIRTUAL_FROM && open.size === 0;
  const virtualizer = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => rowHeight, overscan: 12, enabled: virtual });
  const items = virtual ? virtualizer.getVirtualItems() : rows.map((_, index) => ({ index, start: 0, end: 0 }));
  const before = virtual ? items[0]?.start ?? 0 : 0;
  const after = virtual ? virtualizer.getTotalSize() - (items.at(-1)?.end ?? 0) : 0;
  const span = visible.length + leadCells;
  useEffect(() => virtualizer.measure(), [virtualizer, rowHeight]);

  // Only rows on this page count as selected; a new page, sort or filter leaves none hidden behind it.
  const selected = selectable ? rows.filter((r) => chosen.has(rowKey(r))) : [];
  const first = visible[0];
  const codes = [...new Set(selected.map((r) => first?.copy?.(r)).filter(Boolean))].join("\n");
  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  };

  const resize = (c: GridColumn<T>, width: number) => save({ ...saved, widths: { ...saved.widths, [familyOf(c)]: Math.max(MIN_WIDTH, Math.round(width)) } });
  const startResize = (c: GridColumn<T>, e: React.PointerEvent) => {
    e.preventDefault();
    const from = e.clientX;
    const base = widthOf(c);
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const move = (ev: Event) => resize(c, base + (ev as PointerEvent).clientX - from);
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const td = (e.target as HTMLElement).closest<HTMLTableCellElement>("td[data-col]");
    if (!td) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c" && !window.getSelection()?.toString()) {
      void navigator.clipboard?.writeText(td.dataset.copy ?? td.innerText);
      return;
    }
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (!step) return;
    e.preventDefault();
    const row = Number(td.dataset.row) + step[0]!;
    const col = Number(td.dataset.col) + step[1]!;
    const target = scroller.current?.querySelector<HTMLElement>(`td[data-row="${row}"][data-col="${col}"]`);
    (target?.querySelector<HTMLElement>("button, a") ?? target)?.focus();
    target?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };

  const heading = ({ c, className, style }: (typeof placed)[number]) => {
    const terms = sort.split(",");
    const at = c.sort ? terms.findIndex((t) => t.replace("-", "") === c.sort) : -1;
    const desc = at >= 0 && terms[at]!.startsWith("-");
    return (
      <th
        key={c.id}
        scope="col"
        rowSpan={c.group ? undefined : rowSpan}
        style={style}
        aria-sort={at < 0 ? undefined : desc ? "descending" : "ascending"}
        className={cn("group relative h-8 border-b border-border-strong bg-surface text-xs font-medium text-muted", c.align === "right" ? "text-right" : "text-left", className, c.pinned && "z-30")}
      >
        {c.sort && onSort ? (
          <button
            type="button"
            title="Click to sort. Shift+click adds a second sort column."
            onClick={(e) => onSort(nextSort(sort, c.sort!, e.shiftKey))}
            className={cn("inline-flex min-h-6 max-w-full items-center gap-1 hover:text-text", c.align === "right" && "flex-row-reverse", at >= 0 && "text-text")}
          >
            <span className="truncate">{c.header}</span>
            {at < 0 ? <ArrowUpDown className="size-3 shrink-0 opacity-0 group-hover:opacity-70 group-focus-within:opacity-70" /> : desc ? <ArrowDown className="size-3 shrink-0" /> : <ArrowUp className="size-3 shrink-0" />}
            {at >= 0 && terms.length > 1 && <span className="num">{at + 1}</span>}
          </button>
        ) : (
          <span className="block truncate">{c.header}</span>
        )}
        <span
          role="separator"
          aria-orientation="vertical"
          aria-label={`Resize ${c.header}`}
          aria-valuenow={widthOf(c)}
          tabIndex={-1}
          onPointerDown={(e) => startResize(c, e)}
          className="absolute inset-y-1 right-0 w-1.5 cursor-col-resize touch-none rounded hover:bg-primary/40"
        />
      </th>
    );
  };

  const menu = <ColumnMenu columns={arranged} isHidden={isHidden} saved={saved} save={save} />;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {slot ? createPortal(menu, slot) : <div className="flex justify-end border-b border-border px-4 py-2">{menu}</div>}
      <div
        ref={scroller}
        tabIndex={0}
        role="region"
        aria-label={caption}
        aria-busy={busy || undefined}
        className={cn("@container max-h-[calc(100dvh-8rem)] min-h-64 flex-1 overflow-auto -outline-offset-2 lg:max-h-none", busy && "opacity-60")}
      >
        <table className="border-separate border-spacing-0 text-[13px]" style={{ width: total, minWidth: "100%", tableLayout: "fixed" }} onKeyDown={onKeyDown}>
          <caption className="sr-only">{caption}</caption>
          <colgroup>
            {selectable && <col style={{ width: BOX + EDGE }} />}
            {expanded && <col style={{ width: lead - expandAt }} />}
            {placed.map((p) => (
              <col key={p.c.id} style={{ width: p.width }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-20">
            <tr>
              {selectable && (
                <th rowSpan={rowSpan} className="sticky left-0 z-30 border-b border-border-strong bg-surface pl-4 text-left md:pl-5">
                  <input
                    type="checkbox"
                    aria-label="Select all rows on this page"
                    className="size-3.5 align-middle"
                    disabled={rows.length === 0}
                    checked={rows.length > 0 && selected.length === rows.length}
                    ref={(el) => { if (el) el.indeterminate = selected.length > 0 && selected.length < rows.length; }}
                    onChange={(e) => setChosen(new Set(e.target.checked ? rows.map(rowKey) : []))}
                  />
                </th>
              )}
              {expanded && (
                <th rowSpan={rowSpan} className="sticky z-30 border-b border-border-strong bg-surface" style={{ left: expandAt }}>
                  <span className="sr-only">Details</span>
                </th>
              )}
              {placed.filter((p) => !p.c.group).map(heading)}
              {groups.map((g) => (
                <th key={g.label} colSpan={g.span} scope="colgroup" className="h-7 border-b border-l border-border bg-surface px-2 text-left text-xs font-semibold">
                  <span className="sticky inline-block" style={{ left: left + 8 }}>{g.label}</span>
                </th>
              ))}
            </tr>
            {groups.length > 0 && <tr>{placed.filter((p) => p.c.group).map(heading)}</tr>}
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={span}><div className="sticky left-0 w-[100cqw]">{empty}</div></td>
              </tr>
            )}
            {before > 0 && <tr aria-hidden><td colSpan={span} style={{ height: before, padding: 0 }} /></tr>}
            {items.map(({ index }) => {
              const row = rows[index]!;
              const key = rowKey(row);
              const isOpen = open.has(key);
              const isChosen = !!selectable && chosen.has(key);
              const tint = isChosen ? "bg-[color-mix(in_srgb,var(--primary)_9%,var(--surface))]" : "bg-surface group-hover/row:bg-surface-2 group-aria-[current=true]/row:bg-[color-mix(in_srgb,var(--primary)_9%,var(--surface))]";
              return (
                <Fragment key={key}>
                  <Row id={key} useCurrent={useCurrent}>
                    {selectable && (
                      <td className={cn("sticky left-0 z-10 border-b border-border pl-4 md:pl-5", tint)}>
                        <input type="checkbox" aria-label={`Select ${rowLabel(row)}`} className="size-3.5 align-middle" checked={isChosen} onChange={() => toggle(key)} />
                      </td>
                    )}
                    {expanded && (
                      <td className={cn("sticky z-10 border-b border-border", selectable ? "pl-1" : "pl-4", tint)} style={{ left: expandAt }}>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          aria-label={`Details for ${rowLabel(row)}`}
                          onClick={() => {
                            const next = new Set(open);
                            if (!next.delete(key)) next.add(key);
                            setOpen(next);
                          }}
                          className="rounded p-0.5 align-middle text-muted hover:text-text"
                        >
                          {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                        </button>
                      </td>
                    )}
                    {placed.map(({ c, className, style }, col) => (
                      <td
                        key={c.id}
                        tabIndex={-1}
                        data-row={index}
                        data-col={col}
                        data-copy={c.copy?.(row) ?? undefined}
                        style={{ ...style, height: rowHeight }}
                        className={cn("truncate border-b border-border", tall && "py-1 align-top", className, tint, c.align === "right" && "num text-right", c.pinned && "z-10")}
                      >
                        {c.cell(row)}
                      </td>
                    ))}
                  </Row>
                  {isOpen && expanded && (
                    <tr>
                      <td colSpan={span} className="border-b border-border bg-surface-2 p-0">
                        <div className="sticky left-0 w-fit max-w-[min(100cqw,72rem)] px-5 py-4">{expanded(row)}</div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {after > 0 && <tr aria-hidden><td colSpan={span} style={{ height: after, padding: 0 }} /></tr>}
          </tbody>
        </table>
      </div>
      <TableFooter className="flex-wrap justify-between gap-x-6 gap-y-1 py-1 text-xs text-muted">
        {selected.length > 0 ? (
          <div role="status" className="flex items-center gap-2">
            <span className="num font-medium text-text">{selected.length} selected</span>
            <CopyCodes text={codes} what={selectable!} />
            <Button variant="ghost" size="sm" onClick={() => setChosen(new Set())}>Clear</Button>
          </div>
        ) : note && rows.length > 0 && <div className="min-w-0">{note}</div>}
        {footer}
      </TableFooter>
    </div>
  );
}

function Row({ id, useCurrent, children }: { id: string; useCurrent: (rowKey: string) => boolean; children: React.ReactNode }) {
  return <tr className="group/row" aria-current={useCurrent(id) || undefined}>{children}</tr>;
}

function CopyCodes({ text, what }: { text: string; what: string }) {
  const [copied, setCopied] = useState("");
  const done = copied !== "" && copied === text;
  return (
    <Button variant="secondary" size="sm" onClick={() => void navigator.clipboard?.writeText(text).then(() => setCopied(text))}>
      {done ? <Check /> : <Copy />} {done ? "Copied" : `Copy ${what}`}
    </Button>
  );
}

function ColumnMenu<T>({ columns, isHidden, saved, save }: { columns: GridColumn<T>[]; isHidden: (c: GridColumn<T>) => boolean; saved: Saved; save: (s: Saved) => void }) {
  const seen = new Set<string>();
  const entries = columns.filter((c) => !seen.has(familyOf(c)) && seen.add(familyOf(c)));
  const movable = entries.filter((c) => !c.pinned && !c.group);
  const move = (c: GridColumn<T>, by: number) => {
    const ids = movable.map(familyOf);
    const i = ids.indexOf(familyOf(c));
    const [id] = ids.splice(i, 1);
    ids.splice(i + by, 0, id!);
    save({ ...saved, order: ids });
  };
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button variant="ghost">
          <Columns3 /> Columns
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={4} aria-label="Columns" className="z-50 max-h-[70vh] w-72 overflow-y-auto rounded-lg border border-border bg-surface p-2 shadow-pop">
          {entries.map((c) => {
            const label = c.family?.label ?? c.header;
            const at = movable.indexOf(c);
            return (
              <div key={familyOf(c)} className="flex items-center gap-1 rounded px-2 py-1 text-sm hover:bg-surface-2">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={!isHidden(c)}
                    disabled={c.pinned}
                    onChange={(e) => save({ ...saved, hidden: { ...saved.hidden, [familyOf(c)]: !e.target.checked } })}
                  />
                  <span className="truncate">{label}</span>
                </label>
                {at >= 0 && (
                  <>
                    <button type="button" disabled={at === 0} onClick={() => move(c, -1)} aria-label={`Move ${label} left`} className="rounded p-1 text-muted hover:text-text disabled:opacity-30">
                      <ChevronUp className="size-4" />
                    </button>
                    <button type="button" disabled={at === movable.length - 1} onClick={() => move(c, 1)} aria-label={`Move ${label} right`} className="rounded p-1 text-muted hover:text-text disabled:opacity-30">
                      <ChevronDown className="size-4" />
                    </button>
                  </>
                )}
              </div>
            );
          })}
          <button type="button" onClick={() => save({ widths: {}, hidden: {}, order: [] })} className="mt-1 w-full rounded px-2 py-1.5 text-left text-sm text-primary hover:bg-surface-2">
            Reset layout
          </button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** The line under a table. It is not there while it has nothing to say, for example when no row matches. */
export function TableFooter({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("flex min-h-10 shrink-0 items-center border-t border-border px-4 empty:hidden md:px-5", className)}>{children}</div>;
}

export function Pager({ page, count, pageSize, noun, onPage }: { page: number; count: number; pageSize: number; noun: string; onPage: (page: number) => void }) {
  if (count === 0) return null;
  const pages = Math.ceil(count / pageSize);
  return (
    <div className="num ml-auto flex items-center gap-1 text-xs text-muted">
      <span className="mr-3">{count.toLocaleString("en-US")} {count === 1 ? noun.replace(/s$/, "") : noun}</span>
      <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft /></Button>
      <span>Page {page} of {pages}</span>
      <Button variant="ghost" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight /></Button>
    </div>
  );
}
