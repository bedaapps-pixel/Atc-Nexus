import { SearchInput } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { keyOf, materials } from "../api/materials";
import { useAnswer, useList, useTyped, useView } from "../hooks";
import { Bar, List, Period, Top, monthsOf, type PageProps } from "../parts";
import { inList } from "../quantity";
import { finder } from "../search";
import { MATERIALS } from "../words";

/** Not the page yet: T101 builds it here. The address holds the material as `open=code|unit` (`to.plan`). */
export function PlanView({ plan, active, user, onStop }: PageProps) {
  const view = useView();
  const months = monthsOf(view.get("months"), plan);
  const text = view.get("q");
  const [typed, type] = useTyped(text, (q) => view.set({ q }));
  const list = useList("plan", plan.revision, String(months));
  const answer = useAnswer(`${plan.revision} ${months}`, () => materials(plan.revision, months), onStop);
  const filters = (
    <>
      <SearchInput label="Search the materials" placeholder="Code or name" value={typed} onChange={type} />
      <Period months={months} plan={plan} onChange={(m) => view.set({ months: m })} />
    </>
  );
  return (
    <DataPage
      title="Material Plan"
      strip={<Top title="Material Plan" views={null} filters={filters} on={(text ? 1 : 0) + (months === plan.defaultMonths ? 0 : 1)} plan={plan} active={active} mayPublish={user.mayPublish} />}
      table={
        <List
          list={list}
          answer={answer}
          failed="The materials could not be read"
          mayPublish={user.mayPublish}
          label="Material Plan"
          toolbar={<Bar>{filters}</Bar>}
          columns={[
            { id: "code", header: "Code", value: (m) => m.code, cell: (m) => <strong>{m.code}</strong>, width: 156, pinned: true, filterable: false },
            { id: "name", header: "Description", value: (m) => m.name, width: 300, filterable: false },
            { id: "opening", header: "Usable", kind: "number", value: (m) => m.opening, cell: (m) => inList(m.opening) },
            { id: "uom", header: "Unit", value: (m) => m.uom, width: 70, filterable: false },
          ]}
          rows={(answer.data?.rows ?? []).filter(finder(text))}
          rowKey={keyOf}
          noun={MATERIALS}
        />
      }
    />
  );
}
