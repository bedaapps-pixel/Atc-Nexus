/** The two charts of a dashboard that are no bars over an axis: bars that lie, for long names, and a ring for the parts of a whole. */
import { useHadi } from "hadi-ui";
import { shares, sums, type Chart } from "./cards";
import { Way } from "./parts";
import type { Look } from "./Plot";
import { inList, quantity } from "./quantity";
import { CARD } from "./words/dashboard";

export function Lying({ of, title }: { of: Chart; title: string }) {
  const all = sums(of);
  const most = Math.max(...all.map((v) => Math.abs(v ?? 0))) || 1;
  const below = all.some((v) => v !== null && v < 0);
  const look = (i: number): Look => of.series[0]!.looks?.[i] ?? of.series[0]!.look;
  return (
    <ol className="nx-lying" aria-label={title} tabIndex={0} data-below={below || undefined}>
      {of.labels.map((label, i) => (
        <li key={i}>
          <Way className="nx-shape-way" href={of.hrefs?.[i]}>
            <span title={label}>{label}</span>
            <span aria-hidden className="nx-lying-track"><i data-look={(all[i] ?? 0) < 0 ? "less" : look(i)} style={{ inlineSize: `${(100 * Math.abs(all[i] ?? 0)) / most}%` }} /></span>
            <b>{quantity(all[i])}{of.unit && all[i] !== null && ` ${of.unit}`}</b>
          </Way>
        </li>
      ))}
    </ol>
  );
}

/** So many parts have a colour of their own. What is left stands together, in grey. */
const APART = 6;
const [R, IN] = [50, 35];
const at = (turn: number, r: number) => `${(50 + r * Math.sin(turn * 2 * Math.PI)).toFixed(3)} ${(50 - r * Math.cos(turn * 2 * Math.PI)).toFixed(3)}`;

export function Ring({ of, title }: { of: Chart; title: string }) {
  const { format } = useHadi();
  const parts = sums(of)
    .map((v, i) => ({ label: of.labels[i]!, n: v ?? 0, href: of.hrefs?.[i], look: of.series[0]!.looks?.[i] }))
    .toSorted((a, b) => b.n - a.n)
    .map((p, i) => ({ ...p, look: p.look ?? (`plain${i % APART}` as Look) }));
  const apart = parts.length > APART && !of.series[0]!.looks ? parts.slice(0, APART - 1) : parts;
  const rest = parts.slice(apart.length).reduce((sum, p) => sum + p.n, 0);
  const shown = rest ? [...apart, { label: CARD.others, n: rest, href: undefined, look: "need" as Look }] : apart;
  const sum = shown.reduce((all, p) => all + p.n, 0);
  const places = shares(shown.map((p) => p.n));
  return (
    <div className="nx-ring-of" role="group" aria-label={title} tabIndex={0}>
      <svg viewBox="-1 -1 102 102" aria-hidden>
        {shown.map((p, i) => {
          const [a, b] = places[i]!;
          if (b <= a) return null;
          // One part alone is a whole ring, and an arc cannot end where it begins.
          if (b - a > 0.9999) return <circle key={p.label} className="nx-ring-all" data-look={p.look} cx={50} cy={50} r={(R + IN) / 2} strokeWidth={R - IN} />;
          const far = b - a > 0.5 ? 1 : 0;
          return <path key={p.label} data-look={p.look} d={`M${at(a, R)}A${R} ${R} 0 ${far} 1 ${at(b, R)}L${at(b, IN)}A${IN} ${IN} 0 ${far} 0 ${at(a, IN)}Z`}><title>{`${p.label}: ${format.number(p.n)}`}</title></path>;
        })}
        <text x={50} y={of.noun || of.unit ? 50 : 55}>{inList(sum)}</text>
        {(of.noun || of.unit) && <text x={50} y={62} className="nx-ring-noun">{of.unit || of.noun}</text>}
      </svg>
      <ul>
        {shown.map((p) => (
          <li key={p.label}>
            <Way className="nx-shape-way" href={p.href}>
              <i data-look={p.look} aria-hidden />
              <span title={p.label}>{p.label}</span>
              <b>{quantity(p.n)}</b>
              <small>{Math.round((100 * p.n) / sum)}%</small>
            </Way>
          </li>
        ))}
      </ul>
    </div>
  );
}
