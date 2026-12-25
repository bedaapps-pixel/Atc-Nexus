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
/** Each unit has a sum of its own: kilograms and pieces are never added. `unknown`: how many quantities nobody knows, and which are in no sum. */
export function totalsOf(parts: Part[]): { totals: Total[]; unknown: number } {
  const by = new Map<string, number>();
  let unknown = 0;
  for (const { qty, uom } of parts) {
    if (qty === null) unknown++;
    else by.set(uom, (by.get(uom) ?? 0) + qty);
  }
  return { totals: [...by].map(([uom, qty]) => ({ uom, qty })).sort((a, b) => a.uom.localeCompare(b.uom)), unknown };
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

interface TicksProps {
  /** How many, with their name: “3 orders”. */
  many: string;
  sums: Sum[];
  /** Writes these only. */
  onExcel: () => void;
  busy: boolean;
  /** Each row in a line, for a person who reads it without the list. */
  lines: string[];
  /** Once the task is given. */
  clear: () => void;
  /** What only this page does with them. */
  children?: ReactNode;
}
/** What stands over a list while rows of it are ticked: their sums, their file and one task for all of them. Whoever may not take files or give tasks sees the sums alone. */
export function Ticks({ many, sums, onExcel, busy, lines, clear, children }: TicksProps) {
  const { format } = useHadi();
  const team = use(TeamHere);
  const files = use(TakesFiles);
  const [giving, setGiving] = useState(false);
  return (
    <>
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
      {team && <Button icon={<ListPlus />} onClick={() => setGiving(true)}>{TICKS.task}</Button>}
      {team && giving && <GiveTask title={TICKS.title(many)} words={wordsOf(lines, format)} onGiven={() => { team.onTold(); clear(); }} onClose={() => setGiving(false)} onStop={team.onStop} />}
    </>
  );
}
