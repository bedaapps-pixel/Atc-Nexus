import type { ReactNode } from "react";
import { buying, type Buying } from "../api/buying";
import { useAnswer, useView, type Answered } from "../hooks";
import { Top, Views, monthsOf, type PageProps, type TopProps } from "../parts";
import { VIEWS } from "../words/buying";
import { BuyTab } from "./BuyTab";
import { CallsTab } from "./CallsTab";
import { QualityTab } from "./QualityTab";

export interface TabProps extends PageProps {
  answer: Answered<Buying>;
  months: number;
  view: ReturnType<typeof useView>;
  /** The line over the page. A view adds what is its own: its filters, how many are on, Export, a fault. */
  top: (own?: Pick<TopProps, "filters" | "on" | "excel" | "fault">) => ReactNode;
}

/**
 * The frame of the page: its views, their numbers and the one answer they all read. Each view draws the rest of the
 * page in a file of its own, `DataPage` with its table and its panel, so that T062 and T063 are built side by side.
 */
export function BuyingView(page: PageProps) {
  const { plan, active, user, onStop } = page;
  const view = useView();
  const tab = VIEWS.find((v) => v.id === view.get("view")) ?? VIEWS[0];
  const months = monthsOf(view.get("months"), plan);
  const answer = useAnswer(`${plan.revision} ${months}`, () => buying(plan.revision, months), onStop);
  const { data } = answer;
  const counts = { calls: data?.calls.length, buy: data?.buy.length, hold: data?.hold.length };
  const Tab = { calls: CallsTab, buy: BuyTab, hold: QualityTab }[tab.id];
  const views = (
    <Views
      label="Buying by whom to speak to"
      value={tab.id}
      onChange={(v) => view.set({ view: v === "calls" ? null : v, open: null, part: null, q: null })}
      tabs={VIEWS.map((v) => ({ value: v.id, label: v.label, count: counts[v.id] ?? null }))}
    />
  );
  return (
    <Tab
      {...page}
      answer={answer}
      months={months}
      view={view}
      top={(own) => <Top title="Buying and suppliers" views={views} plan={plan} active={active} mayPublish={user.mayPublish} {...own} />}
    />
  );
}
