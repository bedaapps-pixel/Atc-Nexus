import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { ScrollRegion } from "./scroll-region";

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the names must match the library's
  interface ColumnMeta<TData, TValue> {
    align?: "right";
  }
}

interface Props<T> {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  empty?: React.ReactNode;
  caption: string;
  rowClassName?: (row: T) => string | undefined;
}

/** Compact sortable table with a sticky header. Server-paged screens pass one page of rows. */
export function DataTable<T>({ data, columns, empty, caption, rowClassName }: Props<T>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  return (
    <ScrollRegion label={caption}>
      <table className="w-full border-collapse text-[13px]">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-10 bg-surface">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((header) => {
                const sortable = header.column.getCanSort();
                const dir = header.column.getIsSorted();
                return (
                  <th
                    key={header.id}
                    scope="col"
                    aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined}
                    className={cn("whitespace-nowrap border-b border-border-strong px-3 py-2 text-xs font-medium text-muted first:pl-4 last:pr-4 md:first:pl-5 md:last:pr-5", header.column.columnDef.meta?.align === "right" ? "text-right" : "text-left")}
                  >
                    {sortable ? (
                      <button type="button" onClick={header.column.getToggleSortingHandler()} className="group/sort inline-flex items-center gap-1 hover:text-text">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {dir === "asc" ? <ArrowUp className="size-3" /> : dir === "desc" ? <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-0 group-hover/sort:opacity-70 group-focus-visible/sort:opacity-70" />}
                      </button>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length}><div className="sticky left-0 w-[100cqw]">{empty}</div></td>
            </tr>
          ) : (
            table.getRowModel().rows.map((row) => (
              <tr key={row.id} className={cn("border-b border-border last:border-0 hover:bg-surface-2", rowClassName?.(row.original))}>
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className={cn("px-3 py-1.5 align-middle first:pl-4 last:pr-4 md:first:pl-5 md:last:pr-5", cell.column.columnDef.meta?.align === "right" && "text-right")}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
