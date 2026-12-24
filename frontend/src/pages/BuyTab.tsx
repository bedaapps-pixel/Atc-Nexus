import { DataPage } from "hadi-ui/templates";
import { keyOf } from "../api/materials";
import { useList } from "../hooks";
import { Day, List } from "../parts";
import { inList } from "../quantity";
import { MATERIALS } from "../words";
import { SOON_AS_POSSIBLE, VIEWS } from "../words/buying";
import { BuyPanel } from "./BuyPanel";
import type { TabProps } from "./BuyingView";

/** Not the view yet: T063 builds it here. */
export function BuyTab(tab: TabProps) {
  const { answer, months, view, top, plan, active, user } = tab;
  const list = useList("buy", plan.revision, String(months));
  const open = answer.data?.buy.find((m) => keyOf(m) === view.open);
  return (
    <DataPage
      title="Buying and suppliers"
      strip={top()}
      table={
        <List
          list={list}
          answer={answer}
          failed="The materials to buy could not be read"
          mayPublish={user.mayPublish}
          label="Buying: Buy"
          columns={[
            { id: "code", header: "Material", value: (m) => m.code, cell: (m) => <strong>{m.code}</strong>, width: 140, pinned: true, filterable: false },
            { id: "name", header: "Description", value: (m) => m.name, width: 300, filterable: false },
            { id: "qty", header: "Buy", kind: "number", value: (m) => m.qty, cell: (m) => inList(m.qty) },
            { id: "uom", header: "Unit", value: (m) => m.uom, width: 70, filterable: false },
            { id: "by", header: "Arrive by", kind: "date", value: (m) => m.by, cell: (m) => (m.by ? <Day day={m.by} from={active.cutoff} /> : SOON_AS_POSSIBLE) },
          ]}
          rows={answer.data?.buy ?? []}
          rowKey={keyOf}
          noun={MATERIALS}
          onOpen={(m) => view.show(keyOf(m))}
          openKey={view.open}
          note={VIEWS[1].means}
        />
      }
      panel={open && <BuyPanel key={keyOf(open)} {...tab} material={open} />}
    />
  );
}
