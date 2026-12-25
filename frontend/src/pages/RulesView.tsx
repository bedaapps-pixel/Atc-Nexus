import { Badge, Facts, Failed, Loading, PageBar, Section, Status, useHadi } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import type { ReactNode } from "react";
import type { ApiError } from "../api/call";
import { rules, type Rules } from "../api/rules";
import type { User } from "../api/session";
import { useLoad } from "../hooks";
import { CONDITION, DAYS, GROUPS, LINE, type Tone } from "../words";
import { TO_DO } from "../words/actions";
import { STATE, TODO, UNCONFIRMED } from "../words/orders";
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

const all = (of: string[]) => (of.length > 1 ? `${of.slice(0, -1).join(", ")} and ${of.at(-1)}` : of[0]);

function Read({ of }: { of: Rules }) {
  const { format } = useHadi();
  const [early, late] = of.usable;
  const months = (n: number) => format.count(n, { one: "month", other: "months" });
  return (
    <>
      <p>{FIXED(of.version)}</p>
      <Section title="What is needed">
        <Facts
          items={[
            { label: "Orders that count", value: all(of.orderStates) },
            { label: "Materials that count", value: `The categories ${all(of.materialRoots)}, with all that stands below them` },
            { label: "How much", value: "The real quantity of each component, as the order has it" },
            { label: "Who gets it first", value: "The order with the earlier start. On the same day, the lower order number" },
            { label: "An order without a start", value: "Takes no material and is a data issue, until the files have its start" },
          ]}
        />
      </Section>
      <Section title="What is there">
        <Facts
          items={[
            { label: "Usable stock", value: "On hand less quality hold, and never below 0" },
            { label: "Deliveries that count", value: `From a supplier, ${of.deliveryStatus} in Odoo, with a code, a quantity and a day, in the unit of the stock` },
            { label: `Due before day ${of.deferralDay} of a month`, value: `Usable the next day. Due ${format.date(early!.due)}: from ${format.date(early!.from)}` },
            { label: `Due on day ${of.deferralDay} or later`, value: `Usable on the 1st of the next month. Due ${format.date(late!.due)}: from ${format.date(late!.from)}` },
            { label: "A late delivery", value: "Covers what is needed and promises no day. It counts once, in the first month" },
            { label: "Deliveries against the stock report", value: `They agree when they differ by ${of.tolerance} at most. Until they do, Nexus says neither buy nor expedite` },
          ]}
        />
      </Section>
      <Section title="What Nexus asks about">
        <Facts
          items={[
            { label: "The day to ask a supplier for", value: `The last one that can still be used by the start. ${of.ask.map((x) => `Start ${format.date(x.start)}: ${format.date(x.by)}`).join(". ")}. Once that day has passed: as soon as possible` },
            { label: "Is the order still needed?", value: `Its start is more than ${format.count(of.oldStart, DAYS)} before the day of the files. It keeps its share` },
            { label: "Is the delivery still coming?", value: `It is more than ${format.count(of.stillComing, DAYS)} late. It counts as before` },
            { label: "Are the files too old?", value: `More than ${format.count(of.staleAfter, DAYS)} after their day` },
            { label: "How far the lists look", value: `${months(of.months.usual)}, and up to ${of.months.most}` },
            { label: "Rounding", value: "Only what is shown is rounded, never what is counted with" },
          ]}
        />
      </Section>
      <div className="nx-pairs">
        <Words title="The state of an order" note="The first of these that is true of the order, of one of its materials or of a part that is made for it." of={Object.values(STATE)} as={Status} />
        <Words title="The state of one material in an order" of={(Object.keys(LINE_MEANS) as (keyof typeof LINE)[]).map((k) => ({ ...LINE[k], means: LINE_MEANS[k] }))} as={Status} />
        <Words title="The state of a material" of={[...GROUPS.map(({ label, means, of: [first] }) => ({ label, means, tone: CONDITION[first!].tone })), CONDITION.excluded]} as={Status} />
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
