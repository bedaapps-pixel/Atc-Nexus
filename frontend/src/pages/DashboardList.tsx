/** A list on a dashboard: exactly the columns that were asked for, sorted, filtered and searched like every table of Nexus. */
import { DataTable, fold, SearchInput, Status, useHadi, type Column } from "hadi-ui";
import { use, useMemo, useState } from "react";
import type { Cell, Head } from "../api/dashboard";
import { opens, said, type Known, type Piece } from "../cards";
import { larger, useTable, useWider, Wider } from "../hooks";
import { To } from "../parts";
import { wordsOf } from "../search";
import type { Tone } from "../words";
import { CARD } from "../words/dashboard";
import { STATE } from "../words/orders";

type Line = Cell[];
const unknown = (v: Cell | undefined): v is { unknown: true } => typeof v === "object" && v !== null;
const TONES = new Map<string, Tone>(Object.values(STATE).map((s) => [s.label, s.tone]));
/** By what stands in it: a code is short, and a name is long. */
const WIDTH: Record<string, number> = { ref: 150, code: 160, state: 185, name: 300, product: 300, supplier: 210, group: 170, sec: 180, uom: 80, why: 240 };
const wide = ({ id, kind, head }: Head) => WIDTH[id] ?? Math.max(kind === "text" ? 170 : 116, head.length * 7.5 + 44);

interface Props {
  id: string;
  title: string;
  of: NonNullable<Piece["list"]>;
  plan: number;
  reach: Pick<Known, "months" | "materials">;
  sliced: boolean;
  /** It is being arranged, and takes nothing. */
  still: boolean;
}
export function DashboardList({ id, title, of, plan, reach: { months, materials }, sliced, still }: Props) {
  const { format } = useHadi();
  const [words, setWords] = useState("");
  const { state, onState } = useTable(`board-${id}`, plan);
  const by = use(Wider);
  const { columns: heads, rows } = of;
  const columns = useMemo(
    () =>
      heads.map((h, i): Column<Line> => ({
          id: h.id,
          header: h.unit && !fold(h.head).includes(fold(h.unit)) ? `${h.head}, ${h.unit}` : h.head,
          kind: h.kind === "number" ? "number" : h.kind === "text" ? "text" : "date",
          width: wide(h),
          pinned: i === 0,
          value: (r) => (unknown(r[i]) ? CARD.unknown : (r[i] as string | number | null)),
          cell: (r) => {
            const v = r[i];
            if (unknown(v)) return <span className="hd-muted">{CARD.unknown}</span>;
            if (typeof v !== "string" || !v || h.kind !== "text") return said(v, h.kind, format);
            const tone = TONES.get(v);
            if (tone) return <Status tone={tone}>{v}</Status>;
            const href = opens(h, v, r, heads, { months, materials });
            return href ? <To href={href} or={v}>{v}</To> : v;
          },
      })),
    [heads, format, months, materials],
  );
  const found = useMemo(() => {
    const fits = wordsOf(words);
    return words.trim() ? rows.filter((r) => fits(...r.filter((v) => typeof v === "string"))) : rows;
  }, [rows, words]);
  const keys = useMemo(() => new Map(rows.map((r, i) => [r, String(i)])), [rows]);
  return (
    <div className="nx-mine-list" inert={still || undefined}>
      <DataTable
        label={CARD.lines(title)}
        columns={useWider(columns)}
        rows={found}
        rowKey={(r) => keys.get(r)!}
        noun={of.noun}
        state={larger(state, by)}
        onState={(next) => onState(larger(next, 1 / by))}
        fill
        zoom={false}
        phone="scroll"
        toolbar={<SearchInput label={CARD.search} placeholder={CARD.search} value={words} onChange={setWords} />}
        empty={rows.length || sliced ? CARD.none : CARD.empty}
        note={of.total > rows.length ? CARD.first(format.number(rows.length), format.count(of.total, of.noun)) : undefined}
      />
    </div>
  );
}
