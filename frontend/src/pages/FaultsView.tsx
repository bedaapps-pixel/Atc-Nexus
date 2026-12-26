import { Button, Empty, Notice, PageBar, Status, useHadi, useToast, type Column, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import type { ApiError } from "../api/call";
import { faults, looked, type Fault } from "../api/faults";
import type { User } from "../api/session";
import { useAct, useAnswer, useList } from "../hooks";
import { moment } from "../moment";
import { List, Record } from "../parts";
import { FAULT_ROWS, FAULTS } from "../words/faults";
import { SettingsTabs } from "./SettingsTabs";

/** What broke in Nexus itself (T125, R065), under the number that the person was told. */
export function FaultsView({ user, onStop }: { user: User; onStop: (e: ApiError) => void }) {
  const { format } = useHadi();
  const toast = useToast();
  const table = useList("faults", 0);
  const answer = useAnswer("faults", faults, onStop);
  const { busy, fault, act } = useAct((e) => {
    onStop(e);
    answer.again(); // it happened again, or is gone: the list as it is now
  });
  const look = (of: Fault) =>
    void act(
      () => looked(of),
      () => {
        toast(FAULTS.looked(of.number));
        answer.again();
      },
    );
  return (
    <DataPage
      title={FAULTS.title}
      strip={
        <>
          <PageBar label={`${FAULTS.title}: views`} views={<SettingsTabs value="errors" user={user} errors={answer.data?.new} />} />
          {fault && <Notice tone="danger">{fault}</Notice>}
        </>
      }
      table={
        <Record label={FAULTS.title}>
          <List
            list={table}
            answer={answer}
            failed={FAULTS.failed}
            mayPublish={false}
            label={FAULTS.title}
            columns={columnsOf(format, busy, look)}
            rows={answer.data?.rows ?? []}
            rowKey={(r) => r.number}
            noun={FAULT_ROWS}
            plain
            phone="cards"
            rowTone={(r) => (r.new ? "warning" : undefined)}
            empty={<Empty title={FAULTS.none}>{FAULTS.noneMeans}</Empty>}
            note={FAULTS.foot}
          />
        </Record>
      }
    />
  );
}

function columnsOf(format: Format, busy: boolean, onLook: (of: Fault) => void): Column<Fault>[] {
  const { columns: say } = FAULTS;
  const own = { filterable: false };
  return [
    { id: "number", header: say.number, value: (r) => r.id, cell: (r) => <strong>{r.number}</strong>, width: 98, pinned: true, ...own },
    { id: "last", header: say.last, value: (r) => r.last, cell: (r) => moment(format, r.last), width: 150, ...own },
    { id: "count", header: say.count, kind: "number", value: (r) => r.count, width: 100, ...own },
    { id: "kind", header: say.kind, value: (r) => r.kind, width: 136, ...own },
    { id: "place", header: say.place, value: (r) => r.place, width: 272, ...own },
    { id: "version", header: say.version, value: (r) => r.version, width: 92, ...own },
    { id: "first", header: say.first, value: (r) => r.first, cell: (r) => moment(format, r.first), width: 150, ...own },
    {
      id: "state", header: say.state, value: (r) => (r.new ? FAULTS.fresh : r.seenBy), width: 188, ...own,
      cell: (r) =>
        r.new ? (
          <Button busy={busy} aria-label={FAULTS.lookOf(r.number)} onClick={() => onLook(r)}>{FAULTS.look}</Button>
        ) : (
          <span className="nx-two"><Status tone="success">{r.seenBy}</Status><small className="hd-note">{r.seenAt && moment(format, r.seenAt)}</small></span>
        ),
    },
  ];
}
