import { SearchInput, type Column } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useMemo } from "react";
import { buying, type ActionRow } from "../api/buying";
import { useAnswer, useList, useTyped, useView } from "../hooks";
import { Bar, Day, Do, List, Period, Top, Views, monthsOf, type PageProps } from "../parts";
import { inList } from "../quantity";
import { wordsOf } from "../search";
import { ACTION_ROWS, ACTIONS, NO_ACTION, VIEWS } from "../words/buying";
import { BuyPanel } from "./BuyPanel";
import { SupplierPanel } from "./SupplierPanel";

/** Whose panel a row opens: the key of its supplier, or `code|unit` of what nobody has ordered yet. */
const panelOf = (r: ActionRow) => r.supplierKey ?? (r.action === "purchase" ? `${r.code}|${r.uom}` : "");

/** Not the page yet: T062 builds it here, with its filters and headings, and T063 the second view and `BuyPanel`. */
export function BuyingView({ plan, active, user, onStop }: PageProps) {
  const view = useView();
  const tab = VIEWS.find((v) => v.id === view.get("view")) ?? VIEWS[0];
  const months = monthsOf(view.get("months"), plan);
  const text = view.get("q");
  const [typed, type] = useTyped(text, (q) => view.set({ q }));
  const list = useList("procurement", plan.revision, `${tab.id} ${months}`);
  const answer = useAnswer(`${plan.revision} ${months}`, () => buying(plan.revision, months), onStop);

  const rows = useMemo(() => {
    const found = (answer.data?.actions ?? []).filter((r) => wordsOf(text)(r.supplier ?? "", r.country ?? "", r.po ?? "", r.code, r.name));
    return tab.id === "supplier" ? found : found.toSorted((a, b) => a.code.localeCompare(b.code) || a.uom.localeCompare(b.uom));
  }, [answer.data, text, tab]);
  const columns: Column<ActionRow>[] = [
    { id: "code", header: "Material", value: (r) => r.code, cell: (r) => <strong>{r.code}</strong>, width: 140, pinned: true, filterable: false },
    { id: "action", header: "Action", value: (r) => ACTIONS[r.action].label, cell: (r) => (panelOf(r) ? <Do of={r.code} onOpen={() => view.show(panelOf(r))}>{ACTIONS[r.action].label}</Do> : ACTIONS[r.action].label), width: 190 },
    { id: "supplier", header: "Supplier", value: (r) => r.supplier, width: 220 },
    { id: "qty", header: "Quantity", kind: "number", value: (r) => r.qty, cell: (r) => inList(r.qty) },
    { id: "uom", header: "Unit", value: (r) => r.uom, width: 70, filterable: false },
    { id: "first", header: "Needed by", kind: "date", value: (r) => r.first, cell: (r) => <Day day={r.first} from={active.cutoff} />, width: 130 },
    { id: "orders", header: "Affected orders", kind: "number", value: (r) => r.orders },
  ];
  const filters = (
    <>
      <SearchInput label="Search the actions" placeholder="Supplier, country, purchase order or material" value={typed} onChange={type} />
      <Period months={months} plan={plan} onChange={(m) => view.set({ months: m })} />
    </>
  );
  const call = answer.data?.calls.find((c) => c.key === view.open);
  const toBuy = answer.data?.actions.find((r) => r.action === "purchase" && panelOf(r) === view.open);
  const panel = { plan, months, onStop, onClose: view.close };
  return (
    <DataPage
      title="Procurement"
      strip={
        <Top
          title="Procurement"
          views={
            <Views
              label="Procurement by supplier or by material"
              value={tab.id}
              onChange={(v) => view.set({ view: v === "supplier" ? null : v, open: null, part: null })}
              tabs={VIEWS.map((v) => ({ value: v.id, label: v.label }))}
            />
          }
          filters={filters}
          on={(text ? 1 : 0) + (months === plan.defaultMonths ? 0 : 1)}
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
        />
      }
      table={
        <List
          key={tab.id}
          list={list}
          answer={answer}
          failed="The actions could not be read"
          mayPublish={user.mayPublish}
          label={`Procurement: ${tab.label}`}
          toolbar={<Bar>{filters}</Bar>}
          columns={columns}
          rows={rows}
          rowKey={(r) => r.key}
          noun={ACTION_ROWS}
          empty={text ? undefined : NO_ACTION}
          note={tab.means}
        />
      }
      panel={
        call ? <SupplierPanel key={call.key} {...panel} call={call} /> : toBuy && <BuyPanel key={toBuy.key} {...panel} material={{ code: toBuy.code, name: toBuy.name, uom: toBuy.uom, n: toBuy.n! }} />
      }
    />
  );
}
