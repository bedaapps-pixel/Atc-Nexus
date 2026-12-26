import { useHadi } from "hadi-ui";
import { useRef } from "react";
import type { KeptPlan } from "../api/plans";
import { useRoom } from "../hooks";
import { hour } from "../moment";
import { namesOf, type Step } from "../plans";
import { STRIP } from "../words/plans";

interface Props {
  plans: KeptPlan[];
  steps: Step[];
  at: number;
  /** Left out: a picture that nobody presses, as on the large screen. */
  onAt?: (at: number) => void;
  height: number;
  /** How large its letters are, in the units of its height. */
  letters?: number;
}
/** The materials that are short in each plan: new ones over those that were short before, and under the line what was solved. The thumb of the slider stands under its plan. */
export function PlanSteps({ plans, steps, at, onAt, height, letters = 12 }: Props) {
  const { format } = useHadi();
  const box = useRef<HTMLDivElement>(null);
  const { w: width } = useRoom(box, { w: 900, h: height });
  const n = plans.length;
  const step = width / n;
  const wide = Math.min(step * 0.56, letters * 5);
  const [up, down] = [Math.max(1, ...plans.map((p) => p.short)), Math.max(0, ...steps.map((s) => s.solved))];
  const [TOP, FOOT] = [letters * 1.7, letters * 1.9];
  const room = height - TOP - FOOT - (down ? letters * 1.5 : 0);
  const one = room / (up + down);
  const zero = TOP + up * one;
  const mid = (i: number) => step * (i + 0.5);
  const names = namesOf(plans, format.date, hour);
  const says = (i: number) => STRIP.says(names[i]!, format.number(plans[i]!.short), i ? { fresh: format.number(steps[i]!.fresh), solved: format.number(steps[i]!.solved) } : undefined);
  // Days that have no room beside each other are left out, and that of the chosen plan never is.
  const every = Math.ceil((letters * 4.2) / step);
  const named = (i: number) => i === at || (Math.abs(i - at) >= every && (n - 1 - i) % every === 0);
  // The first and the last day stay within the picture where a plan is narrower than its day.
  const half = letters * 1.8;
  const within = (i: number) => Math.min(Math.max(mid(i), half), width - half);
  return (
    <div className="nx-plan-steps" style={{ "--step": `${step}px`, "--n": n } as React.CSSProperties}>
      <div ref={box}>
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} fontSize={letters} role={onAt ? undefined : "img"} aria-hidden={onAt ? true : undefined} aria-label={onAt ? undefined : plans.map((_, i) => says(i)).join(". ")}>
          <rect className="nx-now" x={step * at + 2} width={step - 4} y={0} height={height} rx={8} />
          {steps.map((s, i) => {
            const x = mid(i) - wide / 2;
            const { short } = plans[i]!;
            const still = short - s.fresh;
            const top = zero - short * one;
            return (
              <g key={i} data-at={i === at || undefined}>
                {still > 0 && <rect className="nx-block" data-part="short" data-old x={x} width={wide} y={zero - still * one} height={still * one} />}
                {s.fresh > 0 && <rect className="nx-block" data-part="short" x={x} width={wide} y={top} height={Math.max(2, s.fresh * one - 1.5)} rx={2} />}
                {s.solved > 0 && <rect className="nx-block" data-part="ready" x={x} width={wide} y={zero + 2} height={Math.max(2, s.solved * one)} rx={2} />}
                <text className="nx-n" x={mid(i)} y={top - letters * 0.45} textAnchor="middle">{format.number(short)}</text>
                {s.solved > 0 && <text className="nx-says" x={mid(i)} y={zero + s.solved * one + letters * 1.25} textAnchor="middle">{format.number(s.solved)}</text>}
                {named(i) && <text className={i === at ? "nx-n" : "nx-says"} x={within(i)} y={height - letters * 0.45} textAnchor="middle">{format.dateShort(plans[i]!.cutoff)}</text>}
              </g>
            );
          })}
          <line className="nx-axis" x1={0} x2={width} y1={zero + 1} y2={zero + 1} />
          {onAt && plans.map((_, i) => <rect key={i} className="nx-week" x={step * i} width={step} y={0} height={height} onClick={() => onAt(i)}><title>{says(i)}</title></rect>)}
        </svg>
      </div>
      {onAt && n > 1 && <input type="range" min={0} max={n - 1} step={1} value={at} aria-label={STRIP.slide} aria-valuetext={says(at)} onChange={(e) => onAt(e.target.valueAsNumber)} />}
    </div>
  );
}
/** What the colours of the bars say. */
export const StepsKey = () => (
  <ul className="nx-key nx-plan-steps-key">
    <li data-part="short"><i aria-hidden />{STRIP.key.fresh}</li>
    <li data-part="short" data-old><i aria-hidden />{STRIP.key.still}</li>
    <li data-part="ready"><i aria-hidden />{STRIP.key.solved}</li>
  </ul>
);
/** Against the plan before, in words. */
export function Than({ plans, at }: { plans: KeptPlan[]; at: number }) {
  const { format } = useHadi();
  const [before, now] = [plans[at - 1], plans[at]!];
  if (!before) return <p>{STRIP.oldest}</p>;
  const more = now.short - before.short;
  const when = STRIP.before(format.date(before.cutoff), before.cutoff === now.cutoff);
  return <p data-tone={more > 0 ? "danger" : more < 0 ? "success" : undefined}>{more ? STRIP.than(format.number(Math.abs(more)), more > 0, when) : STRIP.same(when)}</p>;
}
