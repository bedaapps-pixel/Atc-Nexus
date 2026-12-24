import { DataPage } from "hadi-ui/templates";
import { today, type Answer } from "../api/today";
import { useAnswer, useList, useView } from "../hooks";
import { List, To, Top, Views, type PageProps } from "../parts";
import { to } from "../addresses";
import { ANSWERS, FIRST, VIEWS, WHO } from "../words/today";

const nameOf = (a: Answer) => a.name || WHO[a.who].name;

/** Not the page yet: T064 builds it here, both of its views. */
export function TodayView({ plan, active, user, onStop }: PageProps) {
  const view = useView();
  const list = useList("today", plan.revision);
  const answer = useAnswer(String(plan.revision), () => today(plan.revision), onStop);
  const months = plan.defaultMonths;
  return (
    <DataPage
      title="Today"
      strip={
        <Top
          title="Today"
          views={<Views label="Views of today" value={VIEWS.find((v) => v.id === view.get("view"))?.id ?? VIEWS[0].id} onChange={(v) => view.set({ view: v === VIEWS[0].id ? null : v })} tabs={VIEWS.map((v) => ({ value: v.id, label: v.label }))} />}
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
        />
      }
      table={
        <List
          list={list}
          answer={answer}
          failed="Today could not be read"
          mayPublish={user.mayPublish}
          plain
          label="Today: What to do first"
          columns={[
            { id: "who", header: "Speak to", value: nameOf, cell: (a) => <strong>{nameOf(a)}</strong>, width: 220, pinned: true, filterable: false },
            { id: "ask", header: "What to ask", value: (a) => a.ask, width: 220, filterable: false },
            { id: "wait", header: "Wait for it", kind: "number", value: (a) => a.wait, cell: (a) => <To href={to.orders({ view: "all", months, held: a.key })} or={a.wait}>{a.wait}</To> },
          ]}
          rows={answer.data?.answers ?? []}
          rowKey={(a) => a.key}
          noun={ANSWERS}
          note={FIRST}
        />
      }
    />
  );
}
