import { to } from "../addresses";
import { tasks, type TaskRow, type Tasks } from "../api/tasks";
import { Card } from "../Models";
import { DAYS } from "../words";
import { TASK_ROWS } from "../words/tasks";
import { TASKS_STORY as SAYS } from "../words/stories";
import { decided } from "./decided";
import { Rows, story, Strip } from "./kit";

export const ofTasks = story<[Tasks, Tasks]>({
  sign: <Card />,
  read: () => Promise.all([tasks("mine"), tasks("team")]),
  tell([mine, team], of) {
    const { format } = of;
    const { asks, now, means, decide } = SAYS;
    const open = mine.counts;
    const by = new Map<number, TaskRow[]>();
    for (const t of team.rows) by.set(t.person.id, [...(by.get(t.person.id) ?? []), t]);
    const people = [...by.values()].map((all) => ({ who: all[0]!.person, n: all.length, late: all.filter((t) => t.late).length })).sort((a, b) => b.n - a.n || a.who.fullName.localeCompare(b.who.fullName));
    const oldest = team.rows.toSorted((a, b) => b.pending - a.pending);
    const late = team.rows.filter((t) => t.late).length;
    const [busy, slow] = [people[0], oldest[0]];
    const own = mine.rows.toSorted((a, b) => Number(b.late) - Number(a.late) || b.pending - a.pending)[0];
    const others = oldest.find((t) => !mine.rows.some((m) => m.id === t.id));
    const at = (t: TaskRow) => to.tasks({ view: "team", open: t.id });
    return {
      asks: {
        lit: [".nx-views"],
        title: open.team ? asks.title(open.mine, format.number(open.mine), format.count(open.team, TASK_ROWS), open.team) : asks.none,
        text: asks.text(open.done, format.number(open.done)),
        drawn: open.team > 0 && <Strip format={format} parts={[{ id: "mine", part: "ready", n: open.mine, label: asks.yours }, { id: "others", part: "covered", n: open.team - open.mine, label: asks.others }]} />,
      },
      now: {
        title: busy ? now.title(busy.who.fullName, format.count(busy.n, TASK_ROWS)) : now.none,
        text: busy ? `${now.text}${team.next ? ` ${now.part(format.number(team.rows.length))}` : ""}` : now.noneText,
        drawn: busy && <Rows format={format} rows={people.slice(0, 5).map((p) => ({ id: String(p.who.id), part: p.late ? "late" : "covered", n: p.n, label: p.who.fullName, why: p.late ? now.late(p.late) : undefined }))} />,
      },
      means: {
        title: late ? means.late(late, format.count(late, TASK_ROWS)) : slow ? means.oldest(format.count(slow.pending, DAYS), slow.person.fullName) : means.none,
        text: slow ? means.text : means.noneText,
        drawn: slow && <Rows format={format} rows={oldest.slice(0, 5).map((t) => ({ id: String(t.id), part: t.late ? "late" : "covered", n: t.pending, figure: format.count(t.pending, DAYS), label: t.title, why: t.person.fullName }))} />,
      },
      decide: decided(of, SAYS.next, [
        ...(own ? [{ id: "own", part: own.late ? "late" as const : "ready" as const, n: 1, figure: String(own.pending), ...decide.own(own.title, own.pending), href: to.tasks({ open: own.id }) }] : []),
        ...(others ? [{ id: "others", part: others.late ? "late" as const : "covered" as const, n: 1, figure: String(others.pending), ...decide.ask(others.person.fullName, others.title, others.pending), href: at(others) }] : []),
      ]),
    };
  },
});
