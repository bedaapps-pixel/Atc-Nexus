/** What the stories are told with (StoryCard.tsx): what each has to say, and the few drawings they share. */
import { useHadi, type Format } from "hadi-ui";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import type { Batch, Data } from "../api/data";
import type { User } from "../api/session";
import type { Part } from "../board";
import { To } from "../parts";
import type { Months } from "../range";
import type { Beat } from "../words/story";

/** One part of a story. */
export interface Told {
  /** What is lit on the page: the first of these that is in sight. None: the card stands in the middle. */
  lit?: string[];
  title: string;
  text: string;
  drawn?: ReactNode;
}
export type Tale = Record<Beat, Told>;

/** What a story is told of: the plan, and the address of the page it stands on. */
export interface Of {
  revision: number;
  /** What the address says, for a page that reads its months in a way of its own. */
  get: (name: string) => string;
  /** As the address has them, else those a plan opens with. */
  months: Months;
  /** What the address has open: `code|unit` on Material Plan. */
  open: string | null;
  plan: Data;
  active: Batch;
  user: User;
  format: Format;
}
export interface Story<T> {
  sign: ReactNode;
  /** The same questions that the page asks, so most of the answers are there already. */
  read: (of: Of) => Promise<T>;
  tell: (answer: T, of: Of) => Tale;
  /** What narrows its page down, by the names in the address. The story does not go by it, and says so. */
  filters?: string[] | ((get: Of["get"]) => string[]);
}
/** For the list of them, where each has answers of its own. */
export const story = <T,>(one: Story<T>) => one as Story<unknown>;

// ------------------------------------------------------------------ the drawings

/** One bar out of its parts, with a name and a number for each. */
export function Strip({ parts }: { parts: { id: string; part: Part; n: number; label: string }[] }) {
  const { format } = useHadi();
  return (
    <div className="nx-story-strip">
      <span className="nx-stack" aria-hidden>{parts.map((p) => p.n > 0 && <i key={p.id} data-part={p.part} style={{ flexGrow: p.n }} />)}</span>
      <ul className="nx-key">{parts.map((p) => p.n > 0 && <li key={p.id} data-part={p.part}><i aria-hidden />{p.label} <b>{format.number(p.n)}</b></li>)}</ul>
    </div>
  );
}

interface Row {
  id: string;
  label: string;
  why?: string;
  n: number;
  /** Of `n`, in green: what this one frees. */
  free?: number;
  part?: Part;
  /** In place of the number. */
  figure?: string;
}
/** Bars under each other, each as long as its number is large: the first five. */
export function Rows({ rows: all }: { rows: Row[] }) {
  const { format } = useHadi();
  const rows = all.slice(0, 5);
  const most = Math.max(1, ...rows.map((r) => r.n));
  const long = (n: number) => ({ inlineSize: `${(Math.max(0, n) / most) * 100}%` });
  return (
    <ul className="nx-story-rows">
      {rows.map((r) => (
        <li key={r.id} data-part={r.part}>
          <span><span className="nx-one" title={r.label}>{r.label}</span>{r.why && <small className="nx-one" title={r.why}>{r.why}</small>}</span>
          <b>{r.figure ?? format.number(r.free ?? r.n)}{r.free !== undefined && <small> / {format.number(r.n)}</small>}</b>
          <span className="nx-meter" aria-hidden>{r.n > 0 && <i style={long(r.n)} />}{!!r.free && <i data-free style={long(r.free)} />}</span>
        </li>
      ))}
    </ul>
  );
}

interface Column {
  id: string;
  label: string;
  /** Below zero it hangs under the line. */
  n: number;
  part: Part;
  figure?: string;
}
/** Bars beside each other along the time. Where they are many, only the first, the highest and the last have words. */
export function Columns({ columns }: { columns: Column[] }) {
  const { format } = useHadi();
  const [high, low] = [Math.max(0, ...columns.map((c) => c.n)), Math.min(0, ...columns.map((c) => c.n))];
  const all = high - low || 1;
  const few = columns.length <= 8;
  const peak = columns.findIndex((c) => c.n === (high || low));
  // The highest one is named where its words do not run into those at the ends.
  const named = (i: number) => few || i === 0 || i === columns.length - 1 || (i === peak && i > 3 && i < columns.length - 4);
  return (
    <ol className="nx-story-columns" data-few={few || undefined}>
      {columns.map((c, i) => (
        <li key={c.id} data-part={c.part} title={`${c.label}: ${c.figure ?? format.number(c.n)}`}>
          <b data-off={!named(i) || undefined}>{c.figure ?? format.number(c.n)}</b>
          <span aria-hidden><i style={{ insetBlockStart: `${((high - Math.max(0, c.n)) / all) * 100}%`, blockSize: `${(Math.abs(c.n) / all) * 100}%` }} /></span>
          <small data-off={!named(i) || undefined}>{c.label}</small>
        </li>
      ))}
    </ol>
  );
}

/** Something to decide, and the place where it is done. */
export interface Way {
  id: string;
  part: Part;
  n: number;
  /** In place of the number. */
  figure?: string;
  says: string;
  why: string;
  href?: string;
  /** In place of `href`: where on this page it is done. */
  at?: string;
}
/** Once the story has closed, which gives the focus back to its sign. */
const goThere = (at: string) => setTimeout(() => {
  const there = document.querySelector<HTMLElement>(at);
  there?.scrollIntoView({ block: "start" });
  (there?.matches("[tabindex]") ? there : there?.querySelector<HTMLElement>("button, a, input, [tabindex]"))?.focus({ preventScroll: true });
});
export function Ways({ ways }: { ways: Way[] }) {
  const { format } = useHadi();
  return (
    <ul className="nx-story-ways">
      {ways.map((w) => {
        const said = <><b>{w.figure ?? format.number(w.n)}</b><span><strong>{w.says}</strong><small>{w.why}</small></span><ArrowRight aria-hidden /></>;
        return <li key={w.id} data-part={w.part}>{w.at ? <button type="button" onClick={() => goThere(w.at!)}>{said}</button> : <To href={w.href!}>{said}</To>}</li>;
      })}
    </ul>
  );
}
