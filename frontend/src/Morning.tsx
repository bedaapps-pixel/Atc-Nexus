import { Button, IconButton, useHadi } from "hadi-ui";
import { ChevronDown, ChevronUp, Sunrise } from "lucide-react";
import { useContext, useState, type ReactNode } from "react";
import { to } from "./addresses";
import { morning, type Morning as Said } from "./api/morning";
import type { ApiError } from "./api/call";
import { OpenAsk } from "./ask";
import { useAnswer } from "./hooks";
import { To } from "./parts";
import { DAYS, MATERIALS, ORDERS } from "./words";
import { MORNING } from "./words/morning";

/** The plan at which this person folded the line. It stays folded, and says when there is another one. */
const FOLDED = "nexus.morning.folded";
const folded = () => {
  try {
    return localStorage.getItem(FOLDED);
  } catch {
    return null;
  }
};
const keep = (at: string | null) => {
  try {
    if (at === null) localStorage.removeItem(FOLDED);
    else localStorage.setItem(FOLDED, at);
  } catch {
    // A browser that keeps nothing shows it unfolded the next time.
  }
};

/** Three sentences above the first page. They speak of the whole plant, and what cannot be read is not missed: the page below has it all. */
export function Morning({ revision, onStop }: { revision: number; onStop: (e: ApiError) => void }) {
  const [shut, setShut] = useState(folded);
  const { data, error, busy } = useAnswer(`morning ${revision}`, () => morning(revision), onStop);
  const ask = useContext(OpenAsk);
  if (error && !busy && !data) return null;
  const fold = (at: string | null) => { keep(at); setShut(at); };
  if (shut !== null)
    return (
      <section className="nx-morning" data-shut aria-label={MORNING.name}>
        <Sunrise aria-hidden />
        <b>{MORNING.name}</b>
        {shut !== String(revision) && <span className="hd-note">{MORNING.news}</span>}
        <IconButton label={MORNING.unfold} icon={<ChevronDown />} aria-expanded={false} onClick={() => fold(null)} />
      </section>
    );
  return (
    <section className="nx-morning" aria-label={MORNING.name} aria-busy={busy}>
      <Sunrise aria-hidden />
      <ol>{data ? <Sentences of={data} /> : <li aria-hidden>&nbsp;</li>}</ol>
      {ask && <Button variant="quiet" onClick={() => ask()}>{MORNING.more}</Button>}
      <IconButton label={MORNING.fold} icon={<ChevronUp />} aria-expanded onClick={() => fold(String(revision))} />
    </section>
  );
}

const Sentence = ({ name, children }: { name: string; children: ReactNode }) => <li><b>{name}</b>{" "}<span>{children}</span></li>;
const Leads = ({ href, children }: { href: string; children: string }) => <To href={href} or={children}>{children}</To>;

function Sentences({ of }: { of: Said }) {
  const { format } = useHadi();
  const { months, before, worst, start } = of;
  const orders = (n: number) => format.count(n, ORDERS);
  const more = before ? of.ready - before.ready : 0;
  return (
    <>
      <Sentence name={before ? MORNING.changed : MORNING.now}>
        <Leads href={to.orders({ view: "ready", months })}>{MORNING.ready(of.ready, orders(of.ready))}</Leads>
        {before ? MORNING.than(more, format.number(Math.abs(more)), format.date(before.cutoff)) : ". "}
        {before ? MORNING.newlyShort(before.newlyShort, format.count(before.newlyShort, MATERIALS)) : MORNING.short(of.short, format.count(of.short, MATERIALS))}
      </Sentence>
      <Sentence name={MORNING.worst}>
        {worst ? (
          <>
            <span title={worst.name}><Leads href={to.short(worst, months)}>{worst.code}</Leads></span>
            {MORNING.holds(orders(worst.orders))}{worst.late === null ? "." : `${MORNING.late(format.count(worst.late, DAYS))}.`}
          </>
        ) : MORNING.nothing}
      </Sentence>
      <Sentence name={MORNING.start}>
        {start ? (
          <>
            <Leads href={start.buy ? to.procurement({ view: "material", action: "purchase", q: start.code, months }) : to.supplier(start.key, months)}>{start.buy ? MORNING.buy(start.code) : start.supplier}</Leads>
            {start.frees ? MORNING.frees(orders(start.frees), start.buy) : MORNING.waits(start.orders, orders(start.orders), start.buy)}
          </>
        ) : MORNING.nobody}
      </Sentence>
    </>
  );
}
