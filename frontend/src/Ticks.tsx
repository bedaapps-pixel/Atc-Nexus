import { Badge, Button, useHadi, type Format } from "hadi-ui";
import { FileSpreadsheet, ListPlus } from "lucide-react";
import { use, useState, type ReactNode } from "react";
import { TakesFiles } from "./hooks";
import { GiveTask } from "./pages/GiveTask";
import { TeamHere } from "./pages/TasksAbout";
import { quantity } from "./quantity";
import type { Tone } from "./words";
import { LETTERS } from "./words/tasks";
import { TICKS } from "./words/ticks";

/** One quantity of one row. None: not known. */
export interface Part {
  qty: number | null;
  uom: string;
}
/** One thing that is added up, as the page calls it. */
export interface Sum {
  label: string;
  /** Of an action: it wears its colour, as in the rows. */
  tone?: Tone;
  parts: Part[];
}
export interface Total {
  uom: string;
  qty: number;
}
/** Each unit has a sum of its own: kilograms and pieces are never added. The last digits are what a computer leaves of 0.1 + 0.2, and go; so does the sign of a zero. `unknown`: how many quantities nobody knows, and which are in no sum. */
export function totalsOf(parts: Part[]): { totals: Total[]; unknown: number } {
  const by = new Map<string, number>();
  let unknown = 0;
  for (const { qty, uom } of parts) {
    if (qty === null) unknown++;
    else by.set(uom, (by.get(uom) ?? 0) + qty);
  }
  return { totals: [...by].map(([uom, qty]) => ({ uom, qty: Math.round(qty * 1e6) / 1e6 || 0 })).sort((a, b) => a.uom.localeCompare(b.uom)), unknown };
}

/** The lines as the words of a task: as many whole ones as it can hold, and how many more there are. */
export function wordsOf(lines: string[], { number }: Pick<Format, "number">, room = LETTERS.words): string {
  const all = lines.join("\n");
  if (all.length <= room) return all;
  let [n, length] = [0, 0];
  const end = `\n${TICKS.more(number(lines.length))}`.length;
  while (length + lines[n]!.length + 1 + end <= room) length += lines[n++]!.length + 1;
  return [...lines.slice(0, n), TICKS.more(number(lines.length - n))].join("\n");
}

/** What is to be bought of a material. While its files have to be put right first nobody knows it, and that is no “None”. */
export const toBuy = (uom: string, buy: { qty: number | null } | undefined, unsure: boolean): Part[] => (buy ? [{ qty: buy.qty, uom }] : unsure ? [{ qty: null, uom }] : []);

/** What the form begins with. It stays as it was at the press, whatever becomes of the list. */
interface Begun {
  title: string;
  words: string;
  clear: () => void;
}
export type Noun = { one: string; other: string };
/**
 * One task about several rows. The page holds the form and not the bar: a new plan reads the list anew and takes the bar
 * away, and what a person was writing stays. `onGive` is undefined for whoever takes no part in tasks.
 */
export function useOneTask(noun: Noun) {
  const { format } = useHadi();
  const team = use(TeamHere);
  const [begun, setBegun] = useState<Begun | null>(null);
  const onGive = (first: string, lines: string[], clear: () => void) =>
    setBegun({ title: TICKS.title(first, lines.length > 1 ? format.count(lines.length - 1, TICKS.others(noun)) : ""), words: wordsOf(lines, format), clear });
  return {
    onGive: team ? onGive : undefined,
    form: team && begun && <GiveTask title={begun.title} words={begun.words} onGiven={() => { team.onTold(); begun.clear(); }} onClose={() => setBegun(null)} onStop={team.onStop} />,
  };
}

interface TicksProps {
  /** Which quantity is added, where the names of the sums do not say it. */
  adds?: string;
  sums: Sum[];
  /** Writes these only. */
  onExcel: () => void;
  busy: boolean;
  /** Opens the form of one task about these. Left out: no part in tasks. */
  onTask?: () => void;
  /** What only this page does with them. */
  children?: ReactNode;
}
/** What stands over a list while rows of it are ticked: their sums, their file and one task for all of them. Whoever may not take files or give tasks sees the sums alone. */
export function Ticks({ adds, sums, onExcel, busy, onTask, children }: TicksProps) {
  const { format } = useHadi();
  const files = use(TakesFiles);
  return (
    <>
      {adds && <span className="nx-adds">{adds}</span>}
      <dl className="nx-sums">
        {sums.map(({ label, tone, parts }) => {
          const { totals, unknown } = totalsOf(parts);
          return (
            <div key={label}>
              <dt>{tone ? <Badge tone={tone}>{label}</Badge> : label}</dt>
              {totals.map((t) => <dd key={t.uom}><b>{quantity(t.qty)}</b> {t.uom}</dd>)}
              {unknown > 0 && <dd className="hd-muted">{TICKS.unknown(format.number(unknown))}</dd>}
              {!parts.length && <dd className="hd-muted">{TICKS.none}</dd>}
            </div>
          );
        })}
      </dl>
      {children}
      {files && <Button icon={<FileSpreadsheet />} busy={busy} title={TICKS.excelMeans} onClick={onExcel}>{TICKS.excel}</Button>}
      {onTask && <Button icon={<ListPlus />} onClick={onTask}>{TICKS.task}</Button>}
    </>
  );
}
