import { DataPage } from "hadi-ui/templates";
import { to } from "../addresses";
import { overview } from "../api/overview";
import { useAnswer, useList } from "../hooks";
import { List, To, Top, type PageProps } from "../parts";
import { MATERIALS } from "../words";
import { ACTIONS } from "../words/buying";
import { CRITICAL } from "../words/overview";

/** Not the page yet: T064 builds it here, with its cards, its chart and its suppliers. */
export function OverviewView({ plan, active, user, onStop }: PageProps) {
  const list = useList("overview", plan.revision);
  const months = plan.defaultMonths;
  const answer = useAnswer(String(plan.revision), () => overview(plan.revision, months), onStop);
  return (
    <DataPage
      title="Overview"
      strip={<Top title="Overview" views={null} plan={plan} active={active} mayPublish={user.mayPublish} />}
      table={
        <List
          list={list}
          answer={answer}
          failed="The overview could not be read"
          mayPublish={user.mayPublish}
          plain
          label={`Overview: ${CRITICAL.label}`}
          columns={[
            { id: "code", header: "Code", value: (m) => m.code, cell: (m) => <To href={to.material(m, answer.data?.months.materials.length)} or={m.code}>{m.code}</To>, width: 220, pinned: true, filterable: false },
            { id: "action", header: "Action", value: (m) => m.actions.map((a) => ACTIONS[a.kind].label).join(", "), width: 320, filterable: false },
            { id: "orders", header: "Affected orders", kind: "number", value: (m) => m.orders },
          ]}
          rows={answer.data?.critical.rows ?? []}
          rowKey={(m) => `${m.code}|${m.uom}`}
          noun={MATERIALS}
          note={CRITICAL.means}
        />
      }
    />
  );
}
