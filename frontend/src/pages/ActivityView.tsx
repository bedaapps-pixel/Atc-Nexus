import { Button, DateRange, Empty, PageBar, Person, SearchInput, Status, useHadi, useMedia, type Column, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { photoOf } from "../api/accounts";
import { activity, activityExcel, type Asked, type Line } from "../api/activity";
import type { ApiError } from "../api/call";
import type { User } from "../api/session";
import { Chooser } from "../Chooser";
import { useAnswer, useList, useView } from "../hooks";
import { moment } from "../moment";
import { Bar, Clear, Excel, List, Record, useExcel } from "../parts";
import { either, partsOf } from "../several";
import { NO_FILTERS } from "../words";
import { ACTIVITY, LINES, shownIn } from "../words/activity";
import { SettingsTabs } from "./SettingsTabs";

const NOTHING = { q: null, who: null, kind: null, from: null, to: null, page: null, before: null };

/** Who did what (T120, R062): a hundred lines at a time, the newest first, and all that fit as a file. */
export function ActivityView({ user, onStop }: { user: User; onStop: (e: ApiError) => void }) {
  const { format } = useHadi();
  const view = useView();
  const excel = useExcel(onStop);
  const small = useMedia("(max-width: 900px)");
  const asked: Asked = { who: view.get("who"), kind: view.get("kind"), from: view.get("from"), to: view.get("to"), q: view.get("q") };
  const page = Math.max(1, Math.trunc(Number(view.get("page"))) || 1);
  const before = view.get("before");
  const of = JSON.stringify([asked, page, before]);
  const table = useList("activity", 0, of);
  const answer = useAnswer(`activity ${of}`, () => activity(asked, page, before), onStop);
  const { data } = answer;
  // Another question begins at its first page, with the lines that came meanwhile.
  const ask = (change: Record<string, string | null>) => view.set({ ...change, page: null, before: null });
  const turn = (to: number) => view.set({ page: to > 1 ? String(to) : null, before: to > 1 && data ? String(data.before) : null });

  const { who = "", kind = "", from = "", to = "", q = "" } = asked;
  const on = [who, kind, from || to, q].filter(Boolean).length;
  const clear = { on, onClear: () => view.set(NOTHING) };
  const people = data?.people ?? [];
  const kinds = data?.kinds ?? [];
  const days = from || to ? `${format.date(from)} to ${format.date(to)}` : undefined;
  const shown = shownIn(either(partsOf(who).map((name) => people.find((p) => p.name === name)?.fullName ?? name)), either(partsOf(kind).map((of) => kinds.find((k) => k.kind === of)?.words ?? of)), days, q);
  const filters = (
    <>
      <SearchInput label="Search the activity" placeholder={ACTIVITY.search} value={view.typed} onChange={view.type} />
      <Chooser label={ACTIVITY.columns.who} several="people" all={ACTIVITY.everybody} value={who} onChange={(v) => ask({ who: v })} options={people.map((p) => ({ value: p.name, label: p.fullName }))} />
      <Chooser label={ACTIVITY.columns.did} several="kinds" all={ACTIVITY.everything} value={kind} onChange={(v) => ask({ kind: v })} options={kinds.map((k) => ({ value: k.kind, label: k.words }))} />
      <div className="nx-days">
        <DateRange label={ACTIVITY.days} value={from && to ? { from, to } : null} onChange={(range) => ask({ from: range?.from ?? null, to: range?.to ?? null })} />
      </div>
    </>
  );
  return (
    <DataPage
      title={ACTIVITY.title}
      strip={
        <PageBar
          label={`${ACTIVITY.title}: views and filters`}
          views={<><SettingsTabs value="activity" user={user} />{small && <Clear {...clear} />}</>}
          filters={small ? filters : undefined}
          on={on}
          actions={<Excel busy={excel.busy} onWrite={() => excel.write(data?.total ?? 0, LINES, () => activityExcel(asked, shown))} />}
        />
      }
      table={
        <Record label={ACTIVITY.title}>
          <List
            list={{ ...table, state: { ...table.state, page }, onState: (next) => (next.page === page ? table.onState(next) : turn(next.page)) }}
            answer={answer}
            failed={ACTIVITY.failed}
            mayPublish={false}
            label={ACTIVITY.title}
            toolbar={<Bar clear={clear}>{filters}</Bar>}
            columns={columnsOf(format)}
            rows={data?.rows ?? []}
            rowKey={(r) => String(r.id)}
            noun={LINES}
            plain
            phone="cards"
            server={{ total: data?.total ?? 0, pageSize: data?.size ?? 100 }}
            empty={<Empty title={ACTIVITY.noneFits} action={<Button onClick={() => view.set(NOTHING)}>{NO_FILTERS}</Button>} />}
            note={ACTIVITY.foot}
          />
        </Record>
      }
    />
  );
}

/** The server gives them in their one order, a page at a time: nothing is sorted or filtered from the heads. */
function columnsOf(format: Format): Column<Line>[] {
  const own = { sortable: false, filterable: false };
  const { columns: say } = ACTIVITY;
  return [
    { id: "at", header: say.at, value: (r) => moment(format, r.at), width: 174, pinned: true, ...own },
    { id: "who", header: say.who, value: (r) => r.who.fullName, cell: (r) => <Person name={r.who.fullName} picture={photoOf(r.who)} />, width: 180, ...own },
    { id: "did", header: say.did, value: (r) => r.did, cell: (r) => <strong>{r.did}</strong>, width: 230, ...own },
    { id: "about", header: say.about, value: (r) => r.about || null, width: 322, ...own },
    {
      id: "result", header: say.result, value: (r) => (r.result === "done" ? ACTIVITY.done : ACTIVITY.refused(r.why)), width: 278, ...own,
      cell: (r) => (r.result === "done" ? <Status tone="success">{ACTIVITY.done}</Status> : <span className="nx-why"><Status tone="warning">{ACTIVITY.refused(r.why)}</Status></span>),
    },
  ];
}
