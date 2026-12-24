import { DataPage } from "hadi-ui/templates";
import { useList } from "../hooks";
import { Do, List } from "../parts";
import { asks, SUPPLIERS, UNNAMED, VIEWS } from "../words/buying";
import type { TabProps } from "./BuyingView";
import { SupplierPanel } from "./SupplierPanel";

/** Not the view yet: T062 builds it here. */
export function CallsTab(tab: TabProps) {
  const { answer, months, view, top, plan, user } = tab;
  const list = useList("calls", plan.revision, String(months));
  const open = answer.data?.calls.find((c) => c.key === view.open);
  return (
    <DataPage
      title="Buying and suppliers"
      strip={top()}
      table={
        <List
          list={list}
          answer={answer}
          failed="The suppliers could not be read"
          mayPublish={user.mayPublish}
          label="Buying: Call suppliers"
          columns={[
            { id: "supplier", header: "Supplier", value: (c) => c.supplier || UNNAMED, cell: (c) => <strong>{c.supplier || UNNAMED}</strong>, width: 200, pinned: true, filterable: false },
            { id: "ask", header: "What to ask", value: (c) => asks(c.dates, c.earlier), cell: (c) => <Do of={c.supplier || UNNAMED} onOpen={() => view.show(c.key)}>{asks(c.dates, c.earlier)}</Do>, width: 240, filterable: false },
            { id: "orders", header: "Wait for it", kind: "number", value: (c) => c.orders },
          ]}
          rows={answer.data?.calls ?? []}
          rowKey={(c) => c.key}
          noun={SUPPLIERS}
          onOpen={(c) => view.show(c.key)}
          openKey={view.open}
          note={VIEWS[0].means}
        />
      }
      panel={open && <SupplierPanel key={open.key} {...tab} call={open} />}
    />
  );
}
