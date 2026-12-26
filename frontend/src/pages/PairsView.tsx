import { Button, Empty, SearchInput, Status, useHadi, useMedia, type Column, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useMemo } from "react";
import { pairs, pairsExcel, type PairRow } from "../api/pairs";
import { may } from "../api/session";
import { useAnswer, useList, useView } from "../hooks";
import { withSteps } from "../Panel";
import { Bar, List, Top, useExcel, type PageProps } from "../parts";
import { wordsOf } from "../search";
import { shown } from "../table";
import { NO_FILTERS } from "../words";
import { DECIDED, PAIR_ROWS, PAIRS, decided } from "../words/data";
import { DataTabs } from "./DataTabs";
import { PairPanel } from "./PairPanel";

/** What a pair is called in an address: its two numbers, which hold in the next plan too. */
const keyOf = (r: PairRow) => `${r.order}|${r.reservation}`;

/** Written twice? (T085 to T087; R045, R046): one need that may stand in an order and in a reservation, and what a person decided about it. */
export function PairsView({ plan, active, user, onStop, onChange }: PageProps) {
  const { format } = useHadi();
  const view = useView();
  const excel = useExcel(onStop);
  const phone = useMedia("(max-width: 640px)");
  const text = view.get("q");
  const table = useList("pairs", plan.revision);
  // Read again also when the worker gave up: the plan is the same then, and the pair is not.
  const answer = useAnswer(`${plan.revision} ${plan.judging}`, () => pairs(plan.revision), onStop);
  const all = useMemo(() => answer.data?.rows ?? [], [answer.data]);
  const rows = useMemo(() => {
    const fits = wordsOf(text);
    return all.filter((r) => fits(r.soLine, r.product, r.order, r.reservation));
  }, [all, text]);
  const opened = all.find((r) => keyOf(r) === view.open);

  const columns = columnsOf(format);
  const filters = <SearchInput label="Search what is written twice" placeholder={PAIRS.search} value={view.typed} onChange={view.type} />;
  return (
    <DataPage
      title={PAIRS.title}
      strip={
        <Top
          title={PAIRS.title}
          views={<DataTabs value="twice" pairs={answer} />}
          filters={filters}
          shows={text && `“${text}”`}
          on={text ? 1 : 0}
          plan={plan}
          active={active}
          mayPublish={user.mayPublish}
          fault={excel.fault}
        />
      }
      table={
        <div className="nx-cards">
          <List
            list={table}
            excel={{ onWrite: () => excel.write(rows.length, PAIR_ROWS, () => pairsExcel(plan.revision, text)), busy: excel.busy }}
            answer={answer}
            failed={PAIRS.failed}
            mayPublish={user.mayPublish}
            label={PAIRS.title}
            toolbar={<Bar>{filters}</Bar>}
            columns={columns}
            rows={rows}
            rowKey={keyOf}
            noun={PAIR_ROWS}
            plain={phone}
            phone="cards"
            onOpen={(r) => view.show(keyOf(r))}
            openKey={view.open}
            empty={all.length ? <Empty title={PAIRS.noneFits} action={<Button onClick={() => view.set({ q: null })}>{NO_FILTERS}</Button>} /> : <Empty title={PAIRS.none}>{PAIRS.noneMeans}</Empty>}
            note={all.length ? PAIRS.foot : undefined}
          />
        </div>
      }
      panel={withSteps(
        opened && (
          <PairPanel
            key={keyOf(opened)}
            two={opened.pair}
            plan={plan}
            mayDecide={may(user, "deduct")}
            onStop={onStop}
            onDecided={() => {
              answer.again();
              onChange(); // the plan may be worked out again now, and the frame waits for it
            }}
            onClose={view.close}
          />
        ),
        view.open,
        () => shown(rows, columns, table.state).rows.map(keyOf),
        (key) => view.show(key),
      )}
    />
  );
}

/** They stand in sight beside the panel on a screen of 1440. Nothing of it can be filtered from its head, so that Export writes what the page shows. */
function columnsOf(format: Format): Column<PairRow>[] {
  const own = { filterable: false };
  const { columns: say } = PAIRS;
  return [
    { id: "soLine", header: say.soLine, value: (r) => r.soLine, cell: (r) => <strong>{r.soLine}</strong>, width: 124, pinned: true, ...own },
    { id: "product", header: say.product, value: (r) => r.product, cell: (r) => <span className="nx-since">{r.product}</span>, width: 192, ...own },
    { id: "order", header: say.order, value: (r) => r.order, width: 118, ...own },
    { id: "reservation", header: say.reservation, value: (r) => r.reservation, width: 126, ...own },
    { id: "same", header: say.same, kind: "number", value: (r) => r.same, cell: (r) => format.number(r.same), width: 106, ...own },
    { id: "start", header: say.start, kind: "date", value: (r) => r.start, cell: (r) => format.date(r.start), width: 102, ...own },
    {
      id: "decided", header: say.decided, value: (r) => DECIDED[decided(r)].label, width: 166, ...own,
      cell: (r) => <span className="nx-two"><Status tone={DECIDED[decided(r)].tone}>{DECIDED[decided(r)].label}</Status>{r.by && r.at && <small className="hd-note">{r.by}, {format.date(r.at)}</small>}</span>,
    },
  ];
}
