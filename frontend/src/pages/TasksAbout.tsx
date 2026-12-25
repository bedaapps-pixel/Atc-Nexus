import { ListPlus, ListTodo } from "lucide-react";
import { Button, Popover, Section, useHadi } from "hadi-ui";
import { createContext, use, useState, type ReactNode } from "react";
import { to } from "../addresses";
import type { ApiError } from "../api/call";
import { tasksAbout, type AboutKey } from "../api/tasks";
import { useLoad, useOpened, type Loaded } from "../hooks";
import { To } from "../parts";
import { ABOUT, days, FORM, TASKS } from "../words/tasks";
import { GiveTask } from "./GiveTask";

/** What the form of a task about several things begins with. */
interface Begun {
  title: string;
  words: string;
  onGiven: () => void;
}
interface Team {
  /** When anything about any task was last written. */
  touched: string | null;
  /** Something was given here: the frame asks at once, so the menu and the bell are right. */
  onTold: () => void;
  onStop: (e: ApiError) => void;
}
/** What the frame lends to every page about tasks. Null: the team is not released, or the person takes no part in tasks. */
export const TeamHere = createContext<(Team & { onBegin: (of: Begun) => void }) | null>(null);
/** The frame holds the form of a task about several rows, and no list does: a new plan reads the list anew, and what a person was writing stays. */
export function TeamFrame({ team, children }: { team: Team | null; children: ReactNode }) {
  const [begun, setBegun] = useState<Begun | null>(null);
  return (
    <TeamHere value={team && { ...team, onBegin: setBegun }}>
      {children}
      {team && begun && <GiveTask title={begun.title} words={begun.words} onGiven={() => { team.onTold(); begun.onGiven(); }} onClose={() => setBegun(null)} onStop={team.onStop} />}
    </TeamHere>
  );
}

type About = AboutKey & { label: string };
type Found = Awaited<ReturnType<typeof tasksAbout>>;
interface Part {
  found: Loaded<Found>;
  onGive: () => void;
}

/** What is open about one thing, read beside its panel, and the form for one more. `children`: how the place shows it. */
function Reads({ about, children }: { about: About; children: (part: Part) => ReactNode }) {
  const team = use(TeamHere)!;
  const found = useLoad(`about ${about.kind} ${about.key} ${team.touched}`, () => tasksAbout(about), team.onStop);
  const [giving, setGiving] = useState(false);
  return (
    <>
      {children({ found, onGive: () => setGiving(true) })}
      {giving && <GiveTask about={about} onGiven={() => { found.again(); team.onTold(); }} onClose={() => setGiving(false)} onStop={team.onStop} />}
    </>
  );
}

const Give = ({ onGive }: Pick<Part, "onGive">) => <Button icon={<ListPlus />} onClick={onGive}>{TASKS.give}</Button>;

/** So many stand there at once. The others come after a press. */
const FEW = 5;
/** With whom each is and for how long. When they do not come it says so in a line, and a task can be given all the same. */
function Open({ found: { data, error, busy } }: Pick<Part, "found">) {
  const { format } = useHadi();
  const [every, setEvery] = useState(false);
  if (!data) return error && !busy ? <p className="hd-note">{ABOUT.failed}</p> : null;
  const { rows, done } = data;
  return (
    <>
      {rows.length > 0 && (
        <ul className="hd-lines nx-lines">
          {(every ? rows : rows.slice(0, FEW)).map((t) => (
            <li key={t.id}>
              <span className="nx-task-name"><To href={to.tasks({ view: "team", open: t.id })}>{t.title}</To></span>
              <span className="hd-note">
                {ABOUT.with(t.person.fullName, days(format, t.pending))}
                {t.due && <>. <span className="nx-due" data-tone={t.late ? "warning" : undefined}>{FORM.due} {format.date(t.due)}</span></>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!every && rows.length > FEW && <button type="button" className="hd-link" onClick={() => setEvery(true)}>{ABOUT.others(rows.length - FEW)}</button>}
      {(!rows.length || done > 0) && <p className="hd-note">{[!rows.length && ABOUT.none, done > 0 && ABOUT.done(done)].filter(Boolean).join(" ")}</p>}
    </>
  );
}

/** In the panel of an order, a material or a supplier (T123). */
export function TasksAbout({ about }: { about: About }) {
  if (!use(TeamHere)) return null;
  return (
    <Reads key={`${about.kind} ${about.key}`} about={about}>
      {({ found, onGive }) => (
        <Section title={found.data?.rows.length ? ABOUT.open(found.data.rows.length) : TASKS.title} level={3} end={<Give onGive={onGive} />}>
          <Open found={found} />
        </Section>
      )}
    </Reads>
  );
}

/** In the line of a delivery. A panel can have hundreds of them, so each is asked about when somebody opens it. */
export function TasksOfDelivery({ transfer, code, uom }: { transfer: string; code: string; uom: string }) {
  const key = `${transfer}|${code}|${uom}`;
  const [seen, setSeen] = useOpened(`tasks of ${key}`);
  if (!use(TeamHere) || !transfer || !code) return null;
  const label = `${transfer}, ${code}`;
  return (
    <>
      <button type="button" className="hd-link nx-more-of" aria-expanded={seen} aria-label={ABOUT.of(label)} onClick={() => setSeen(!seen)}>{TASKS.title}</button>
      {seen && (
        <Reads key={key} about={{ kind: "delivery", key, label }}>
          {({ found, onGive }) => <div className="nx-gap nx-near nx-tasks-of"><Open found={found} /><div><Give onGive={onGive} /></div></div>}
        </Reads>
      )}
    </>
  );
}

/** In the bar of an opened report: how many are open, and off the button which ones. */
export function TasksOfReport({ id, name }: { id: string; name: string }) {
  if (!use(TeamHere)) return null;
  return (
    <Reads key={id} about={{ kind: "report", key: id, label: name }}>
      {({ found, onGive }) => {
        const open = found.data?.rows.length ?? 0;
        return (
          <Popover label={ABOUT.of(name)} trigger={<Button icon={<ListTodo />}>{TASKS.title}{open > 0 && <span className="hd-pagebar-on" aria-label={ABOUT.count(open)}>{open}</span>}</Button>}>
            {(close) => <div className="nx-choose"><Open found={found} /><div><Give onGive={() => { close(); onGive(); }} /></div></div>}
          </Popover>
        );
      }}
    </Reads>
  );
}
