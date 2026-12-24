import { SearchInput, type Column } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useMemo } from "react";
import { holds, orders, ordersExcel, type OrderRow } from "../api/orders";
import { useAnswer, useList, useTyped, useView } from "../hooks";
import { Bar, Day, Do, List, Period, Top, Views, monthsOf, useExcel, type PageProps } from "../parts";
import { wordsOf } from "../search";
import { isOn } from "../switches";
import { shown } from "../table";
import { ORDERS } from "../words";
import { STATE, VIEWS } from "../words/orders";
import { OrderPanel } from "./OrderPanel";

/** Not the page yet: T060 builds it here. It stands on every shared part, so that it shows how they are used. */
export function OrdersView({ plan, active, user, onStop }: PageProps) {
  const view = useView();
  const excel = useExcel(onStop);
  const tab = VIEWS.find((v) => v.id === view.get("view")) ?? VIEWS[0]!;
  const months = monthsOf(view.get("months"), plan);
  const text = view.get("q");
  const [held, kind] = [view.get("held"), view.get("kind")];
  const [typed, type] = useTyped(text, (q) => view.set({ q }));
  const list = useList("orders", plan.revision, `${tab.id} ${months}`);
  const answer = useAnswer(`${plan.revision} ${months}`, () => orders(plan.revision, months), onStop);

  const found = useMemo(() => (answer.data?.rows ?? []).filter((r) => wordsOf(text)(r.ref, r.product, r.soLine, r.sec) && (!held || holds(r, held, kind))), [answer.data, text, held, kind]);
  const rows = useMemo(() => found.filter((r) => tab.id === "all" || r.status === tab.id), [found, tab]);
  const { cutoff } = active;
  const columns: Column<OrderRow>[] = [
    { id: "ref", header: "Order", value: (r) => r.ref, cell: (r) => <strong>{r.ref}</strong>, width: 150, pinned: true, filterable: false },
    { id: "start", header: "Start", kind: "date", value: (r) => r.start, cell: (r) => <Day day={r.start} from={cutoff} />, width: 130 },
    { id: "product", header: "Product", value: (r) => r.product, width: 300, filterable: false },
    { id: "state", header: "State", value: (r) => STATE[r.status].label, width: 170 },
    { id: "do", header: "What to do", value: () => "", cell: (r) => <Do of={r.ref} onOpen={() => view.show(r.ref)}>Open</Do>, width: 130, filterable: false, sortable: false },
  ];
  const open = answer.data?.rows.find((r) => r.ref === view.open);
  const write = () => {
    const now = shown(rows, columns, list.state).rows;
    excel.write(now.length, ORDERS, () => ordersExcel(plan.revision, months, tab.id, now.map((r) => r.n), tab.label));
  };
  const filters = (
    <>
      <SearchInput label="Search the orders" placeholder="Order, product or sales line" value={typed} onChange={type} />
      <Period months={months} plan={plan} onChange={(m) => view.set({ months: m })} />
    </>
  );
  return (
    <DataPage
      title="MO Readiness"
      strip={
        <Top
          title="MO Readiness"
          views={
            <Views
              label="Orders by their state"
              value={tab.id}
              onChange={(v) => view.set({ view: v === "all" ? null : v, open: null })}
              tabs={VIEWS.map((v) => ({ value: v.id, label: v.label, count: answer.data ? found.filter((r) => v.id === "all" || r.status === v.id).length : null }))}
            />
          }
          filters={filters}
          on={(text ? 1 : 0) + (held ? 1 : 0) + (months === plan.defaultMonths ? 0 : 1)}
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
          excel={isOn("excel") ? { onWrite: write, busy: excel.busy } : undefined}
          fault={excel.fault}
        />
      }
      table={
        <List
          key={tab.id}
          list={list}
          answer={answer}
          failed="The orders could not be read"
          mayPublish={user.mayPublish}
          label={`MO Readiness: ${tab.label}`}
          toolbar={<Bar>{filters}</Bar>}
          columns={columns}
          rows={rows}
          rowKey={(r) => r.ref}
          noun={ORDERS}
          onOpen={(r) => view.show(r.ref)}
          openKey={view.open}
          note={tab.means}
        />
      }
      panel={open && <OrderPanel key={open.ref} n={open.n} part={view.part} plan={plan} active={active} user={user} onStop={onStop} onClose={view.close} onFollow={view.follow} />}
    />
  );
}
