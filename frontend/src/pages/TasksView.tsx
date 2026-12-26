import { ListPlus } from "lucide-react";
import { Button, Empty, PageBar, Person, SearchInput, Status, useHadi, useMedia, useToast, type Column, type Format } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { to } from "../addresses";
import { photoOf } from "../api/accounts";
import { tasks, type Glance, type TaskDetail, type TaskRow, type Tasks, type TaskView } from "../api/tasks";
import { useNotices } from "../Bell";
import { Chooser } from "../Chooser";
import { useAnswer, useList, useStep, useView } from "../hooks";
import { withSteps } from "../Panel";
import { Bar, Clear, List, To, Top, Views, type PageProps } from "../parts";
import { joined, partsOf } from "../several";
import { NO_FILTERS } from "../words";
import { NOTICES } from "../words/notices";
import { stateOf, TASK_ROWS, TASK_VIEWS, TASKS } from "../words/tasks";
import { GiveTask, usePeople } from "./GiveTask";
import { NoticeList } from "./NoticeList";
import { TaskPanel } from "./TaskPanel";

export interface TasksProps extends Omit<PageProps, "active" | "onChange"> {
  /** Left out before the first plan: a task belongs to none (R061). */
  active?: PageProps["active"];
  /** What the question of the minute said last. */
  told?: Glance;
  /** Something was done here: the frame asks at once. */
  onTold: () => void;
}
/** For the action ring: what the task is about. */
const leads = ({ about }: TaskRow) => (about ? to.about(about) : undefined);
const time = (at: string | null | undefined) => (at ? Date.parse(at) : 0);

/** So many hundreds of them, one after the other. */
async function firstOf(parts: number, view: TaskView, q: string, who?: string): Promise<Tasks> {
  let all = await tasks(view, { q, who });
  for (let i = 1; i < parts && all.next; i++) {
    const more = await tasks(view, { q, who, before: all.next });
    all = { ...more, rows: [...all.rows, ...more.rows] };
  }
  return all;
}

/** Tasks (T122, p22): what waits for me, what the team has, and what is completed. */
export function TasksView({ plan, active, user, onStop, told, onTold }: TasksProps) {
  const { format } = useHadi();
  const toast = useToast();
  const view = useView();
  const small = useMedia("(max-width: 900px)");
  const tab = TASK_VIEWS.find((v) => v.id === view.get("view")) ?? TASK_VIEWS[0]!;
  const noticing = view.get("view") === "notices";
  const [pages, setPages] = useState(1);
  const found = useNotices(pages, { told: noticing ? told : undefined, onTold, onStop });
  const text = view.get("q");
  // The numbers of people, and nothing else that an address can say.
  const who = joined(partsOf(view.get("who")).filter((x) => /^[1-9]\d{0,8}$/.test(x))) || undefined;
  const of = `${tab.id} ${who ?? ""} ${text}`;
  const [parts, setParts] = useStep(`tasks ${of}`, () => 1);
  const [giving, setGiving] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [news, setNews] = useState(0);
  const list = useList("tasks", 0, of);
  const answer = useAnswer(`tasks ${of} ${plan.today}`, () => firstOf(parts, tab.id, text, who), onStop);
  const { data, again } = answer;
  const { data: people } = usePeople(onStop);

  /** Up to when all is known here: whatever is written later, somebody else wrote. Null: nothing was said yet. */
  const known = useRef(told ? time(told.touched) : null);
  const knows = (at: number) => void (known.current = Math.max(known.current ?? 0, at));
  const heard = useEffectEvent((at: number) => {
    const news = known.current !== null && at > known.current;
    knows(at);
    if (!news) return;
    toast(TASKS.news); // said before the rows are drawn anew (p22)
    setNews((n) => n + 1);
    again();
  });
  useEffect(() => { if (told) heard(time(told.touched)); }, [told]);
  const done = (now: TaskDetail) => {
    knows(time(now.touched));
    again();
    onTold();
  };

  const add = <Button variant="main" icon={<ListPlus />} onClick={() => setGiving(true)}>{TASKS.give}</Button>;
  const filters = (
    <>
      <SearchInput label="Search the tasks" placeholder={TASKS.search} value={view.typed} onChange={view.type} />
      {tab.id !== "mine" && (
        <Chooser label={TASKS.person} several="people" all={TASKS.anybody} value={who ?? ""} onChange={(v) => view.set({ who: v })} options={(people ?? []).map((p) => ({ value: String(p.id), label: p.fullName }))} />
      )}
    </>
  );
  const views = (
    <Views
      label={TASKS.title}
      value={noticing ? "notices" : tab.id}
      onChange={(v) => view.set({ view: v === "mine" ? null : v, who: null, open: null })}
      tabs={[...TASK_VIEWS.map((v) => ({ value: v.id as string, label: v.label, count: data?.counts[v.id] ?? null })), { value: "notices", label: NOTICES.tab, count: told?.unread ?? null }]}
    />
  );
  const on = [text, who].filter(Boolean).length;
  const clear = { on: noticing ? 0 : on, onClear: () => view.set({ q: null, who: null }) };
  const open = view.open && /^\d{1,15}$/.test(view.open) ? Number(view.open) : null;
  const all = data?.total ?? 0;
  const rows = data?.rows ?? [];
  return (
    <>
      {/* Those of other tasks are not in sight (newest.ts). */}
      <i hidden data-unsaved={Object.values(drafts).some((d) => d.trim()) || undefined} />
      <DataPage
        title={TASKS.title}
        strip={
          active ? (
            <Top title={TASKS.title} views={views} filters={noticing ? undefined : filters} on={clear.on} clear={clear} plan={plan} active={active} mayPublish={user.mayPublish} shows={noticing ? NOTICES.tab : tab.label} />
          ) : (
            <PageBar label={`${TASKS.title}: views and filters`} views={<>{views}{small && <Clear {...clear} />}</>} filters={small && !noticing ? filters : undefined} on={clear.on} />
          )
        }
        table={noticing ? <NoticeList of={found} onMore={() => setPages(pages + 1)} /> :
          <div className="nx-cards">
            <List
              list={list}
              answer={answer}
              failed={TASKS.failed}
              mayPublish={false}
              label={TASKS.title}
              toolbar={<><Bar clear={clear}>{filters}</Bar>{add}</>}
              columns={columnsOf(format, tab.id === "done", open !== null)}
              rows={rows}
              total={data?.total}
              rowKey={(t) => String(t.id)}
              leads={leads}
              noun={TASK_ROWS}
              plain
              phone="cards"
              openKey={view.open}
              onOpen={(t) => view.show(String(t.id))}
              rowTone={(t) => (t.late ? "warning" : undefined)}
              note={
                <>
                  {TASKS.foot[tab.id === "done" ? "done" : "open"]}
                  {data?.next && <> {TASKS.part(format.number(rows.length), format.number(all))} <button type="button" className="hd-link" onClick={() => { setParts(parts + 1); again(); }}>{TASKS.more}</button></>}
                </>
              }
              empty={
                on ? (
                  <Empty title={TASKS.noneFits} action={<Button onClick={clear.onClear}>{NO_FILTERS}</Button>} />
                ) : (
                  <Empty title={TASKS.none[tab.id]}>{TASKS.noneMeans[tab.id]}</Empty>
                )
              }
            />
          </div>
        }
        panel={withSteps(
          !noticing && open !== null && (
            <TaskPanel key={open} id={open} news={`${news} ${plan.today} ${plan.revision}`} draft={drafts[open] ?? ""} onDraft={(words) => setDrafts((d) => ({ ...d, [open]: words }))} onDone={done} onClose={view.close} onStop={onStop} />
          ),
          view.open,
          () => rows.map((t) => String(t.id)), // the server gives them in their one order
          (id) => view.show(id),
        )}
      />
      {giving && <GiveTask onGiven={done} onClose={() => setGiving(false)} onStop={onStop} />}
    </>
  );
}

/** The server gives them in their one order. `narrow`: beside an open panel, which says the rest. */
function columnsOf(format: Format, done: boolean, narrow: boolean): Column<TaskRow>[] {
  const say = done ? TASKS.done : TASKS.open;
  const all: (Column<TaskRow> | false)[] = [
    { id: "title", header: say.title, value: (t) => t.title, cell: (t) => <strong className="nx-task-name">{t.title}</strong>, width: narrow ? 216 : 286, pinned: true },
    !narrow && { id: "about", header: say.about, value: (t) => t.about?.label, cell: (t) => (t.about ? <To href={to.about(t.about)} or={t.about.label}>{t.about.label}</To> : "—"), width: 180 },
    { id: "person", header: say.person, value: (t) => t.person.fullName, cell: (t) => <Person name={t.person.fullName} picture={photoOf(t.person)} />, width: 176 },
    { id: "pending", header: say.pending, kind: "number", value: (t) => t.pending, cell: (t) => <b>{format.number(t.pending)}</b>, width: 96 },
    { id: "days", header: say.days, kind: "number", value: (t) => t.days, width: 88 },
    done
      ? { id: "done", header: say.due, value: (t) => t.done?.at, cell: (t) => format.date(t.done!.at), width: 118 }
      : { id: "due", header: say.due, value: (t) => t.due, cell: (t) => <span className="nx-due" data-tone={t.late ? "warning" : undefined}>{format.date(t.due)}</span>, width: 118 },
    !narrow && { id: "touched", header: say.touched, value: (t) => t.touched, cell: (t) => format.date(t.touched), width: 118 },
    { id: "state", header: say.state, value: (t) => stateOf(t).label, cell: (t) => <Status tone={stateOf(t).tone}>{stateOf(t).label}</Status>, width: 170 },
  ];
  return all.filter((c) => !!c).map((c) => ({ ...c, sortable: false, filterable: false }));
}
