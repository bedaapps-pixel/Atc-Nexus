import { DataPage } from "hadi-ui/templates";
import { keyOf } from "../api/materials";
import { useList } from "../hooks";
import { List } from "../parts";
import { inList } from "../quantity";
import { MATERIALS } from "../words";
import { VIEWS } from "../words/buying";
import type { TabProps } from "./BuyingView";

/** Not the view yet: T063 builds it here. */
export function QualityTab({ answer, months, top, plan, user }: TabProps) {
  const list = useList("hold", plan.revision, String(months));
  return (
    <DataPage
      title="Buying and suppliers"
      strip={top()}
      table={
        <List
          list={list}
          answer={answer}
          failed="The stock on hold could not be read"
          mayPublish={user.mayPublish}
          plain
          label="Buying: Ask quality"
          columns={[
            { id: "code", header: "Material", value: (m) => m.code, cell: (m) => <strong>{m.code}</strong>, width: 140, pinned: true, filterable: false },
            { id: "name", header: "Description", value: (m) => m.name, width: 300, filterable: false },
            { id: "held", header: "On hold", kind: "number", value: (m) => m.held, cell: (m) => inList(m.held) },
          ]}
          rows={answer.data?.hold ?? []}
          rowKey={keyOf}
          noun={MATERIALS}
          note={VIEWS[2].means}
        />
      }
    />
  );
}
