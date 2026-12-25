import { Badge, Facts, Failed, Loading, PageBar, Section, Status, useHadi } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import type { ReactNode } from "react";
import type { ApiError } from "../api/call";
import { rules, type Rules } from "../api/rules";
import type { User } from "../api/session";
import { useLoad } from "../hooks";
import { CONDITION, GROUPS, LINE, type Tone } from "../words";
import { TO_DO } from "../words/actions";
import { STATE, TODO, UNCONFIRMED } from "../words/orders";
import { COUNTS } from "../words/counts";
import { FIXED, LINE_MEANS, TITLE, TODO_MEANS } from "../words/rules";
import { SettingsTabs } from "./SettingsTabs";

/** The fixed rules, to read (P050): the figures are those of the calculation, the names and colours those of the pages. */
export function RulesView({ user, onStop }: { user: User; onStop: (e: ApiError) => void }) {
  const { data, error, busy, again } = useLoad("rules", rules, onStop);
  const body = () => {
    if (error && !busy) return <Failed title="The rules could not be read" onRetry={again}>{error.message}</Failed>;
    return data ? <Read of={data} /> : <Loading rows={12} />;
  };
  return (
    <DataPage
      title={TITLE}
      strip={<PageBar label={`${TITLE}: views`} views={<SettingsTabs value="rules" user={user} />} />}
      table={
        // Nothing in it takes the keyboard, so it does itself: the arrows read on.
        <div className="nx-scroll nx-rules" role="region" aria-label={TITLE} tabIndex={0}>{body()}</div>
      }
    />
  );
}

function Read({ of }: { of: Rules }) {
  const { format } = useHadi();
  return (
    <>
      <p>{FIXED(of.version)}</p>
      {COUNTS(of, format).map((x) => (
        <Section key={x.title} title={x.title}>
          <Facts items={x.items} />
        </Section>
      ))}
      <div className="nx-pairs">
        <Words title="The state of an order" note="The first of these that is true of the order, of one of its materials or of a part that is made for it." of={Object.values(STATE)} as={Status} />
        <Words title="The state of one material in an order" of={(Object.keys(LINE_MEANS) as (keyof typeof LINE)[]).map((k) => ({ ...LINE[k], means: LINE_MEANS[k] }))} as={Status} />
        <Words title="The state of a material" of={GROUPS.map(({ label, means, of: [first] }) => ({ label, means, tone: CONDITION[first!].tone }))} as={Status} />
        <Words title="What to do about a material" of={Object.values(TO_DO)} as={Badge} />
        <Words title="What to do about an order" note={`“${UNCONFIRMED}” stands wherever an order hangs on a late delivery.`} of={(Object.keys(TODO) as (keyof typeof TODO)[]).map((k) => ({ ...TODO[k], means: TODO_MEANS[k] }))} as={Badge} />
      </div>
    </>
  );
}

interface Word {
  label: string;
  tone: Tone;
  means: string;
}
const Words = ({ title, note, of, as: Name }: { title: string; note?: string; of: Word[]; as: (p: { tone: Tone; children: ReactNode }) => ReactNode }) => (
  <Section title={title} note={note}>
    <dl className="nx-means">
      {of.map((w) => (
        <div key={w.label}>
          <dt><Name tone={w.tone}>{w.label}</Name></dt>
          <dd>{w.means}</dd>
        </div>
      ))}
    </dl>
  </Section>
);
