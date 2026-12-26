import { Button, Facts, Failed, Field, Loading, Notice, Person, Section, Status, Textarea, useConfirm, useHadi, useToast } from "hadi-ui";
import { useState } from "react";
import { to } from "../addresses";
import { photoOf } from "../api/accounts";
import type { ApiError } from "../api/call";
import { person } from "../api/session";
import { complete, task as read, writeOn, type TaskDetail } from "../api/tasks";
import { useAct, useLoad } from "../hooks";
import { moment } from "../moment";
import { SidePanel } from "../Panel";
import { To } from "../parts";
import { usePress } from "../press";
import { detailOf, did, LETTERS, PANEL, saysOf, stateOf, TASKS } from "../words/tasks";
import { ChangeTask, HandOver, useTaskAct } from "./GiveTask";

interface Props {
  id: number;
  /** Another one: somebody wrote about a task, or it is another day, so it is read again. */
  news: string;
  /** What was typed and not added yet. The page keeps it, so that another panel or fresh rows lose nothing. */
  draft: string;
  onDraft: (words: string) => void;
  /** Something was done to it here. */
  onDone: (now: TaskDetail) => void;
  onClose: () => void;
  onStop: (e: ApiError) => void;
}
/** Of two readings the later one. */
const later = (a: TaskDetail | null, b: TaskDetail | null) => (a && b ? (Date.parse(a.touched) >= Date.parse(b.touched) ? a : b) : (a ?? b));

/** One task (T122, p22): whose turn it is and since when, what it is about then and now, and all that was ever done to it. */
export function TaskPanel({ id, news, draft, onDraft, onDone, onClose, onStop }: Props) {
  const { data, error, busy, again } = useLoad(`${id} ${news}`, () => read(id), onStop);
  /** As it was after what was done here: the reading that follows may still be on its way. */
  const [here, setHere] = useState<TaskDetail | null>(null);
  const [why, setWhy] = useState("");
  const [form, setForm] = useState<"hand" | "change" | null>(null);
  const t = later(here, data);
  const onTask = (now: TaskDetail, quicker = "") => {
    setHere(now);
    setWhy(quicker);
    setForm(null);
    onDone(now);
  };
  if (!t)
    return (
      <SidePanel title={error?.code === "gone" ? PANEL.gone : TASKS.title} onClose={onClose} panelKey={String(id)}>
        {error && !busy ? error.code !== "gone" && <Failed title={PANEL.failed} onRetry={again}>{error.message}</Failed> : <Loading rows={8} />}
      </SidePanel>
    );
  const of = { task: t, onTask, onStop, onClose: () => setForm(null) };
  return (
    <>
      <Shown t={t} why={why} onForm={(next) => { setWhy(""); setForm(next); }} {...{ draft, onDraft, onTask, onClose, onStop }} />
      {form === "hand" && <HandOver {...of} />}
      {form === "change" && <ChangeTask {...of} />}
    </>
  );
}

interface ShownProps extends Pick<Props, "draft" | "onDraft" | "onClose" | "onStop"> {
  t: TaskDetail;
  /** What was not done here, and who was quicker. */
  why: string;
  onForm: (form: "hand" | "change") => void;
  onTask: (now: TaskDetail, why?: string) => void;
}
function Shown({ t, why, draft, onDraft, onForm, onTask, onClose, onStop }: ShownProps) {
  const { format } = useHadi();
  const toast = useToast();
  const [confirm, sure] = useConfirm();
  const { busy, fault, act } = useTaskAct({ onTask, onStop });
  const say = t.done ? TASKS.done : TASKS.open;
  const state = stateOf(t);
  const finish = async () => {
    const { title, ...rest } = PANEL.sure;
    if (!(await confirm({ title: title(t.title), ...rest }))) return;
    void act(
      () => complete(t),
      (now) => {
        toast(PANEL.done(now.title));
        onTask(now);
      },
    );
  };
  return (
    <SidePanel title={t.title} sub={PANEL.given(t.by.fullName, format.date(t.at))} onClose={onClose} panelKey={String(t.id)}>
      <div className="nx-gap nx-task">
        {(why || (fault && !why)) && <Notice tone="warning">{why || fault}</Notice>}
        {t.words && <p className="nx-said">{t.words}</p>}
        <Facts
          items={[
            { label: say.person, value: <Person name={t.person.fullName} picture={photoOf(t.person)} /> },
            { label: say.state, value: <Status tone={state.tone}>{state.label}</Status> },
            { label: say.pending, value: format.number(t.pending) },
            { label: say.days, value: format.number(t.days) },
            { label: TASKS.open.due, value: <span className="nx-due" data-tone={t.late ? "warning" : undefined}>{format.date(t.due)}</span> },
            ...(t.done ? [{ label: say.due, value: format.date(t.done.at) }] : []),
          ]}
        />
        {t.mayDo ? (
          <>
            <div className="hd-row nx-acts">
              <Button variant="main" busy={busy} onClick={() => void finish()}>{PANEL.complete}</Button>
              <Button onClick={() => onForm("hand")}>{PANEL.hand}</Button>
              <Button variant="quiet" onClick={() => onForm("change")}>{PANEL.change}</Button>
            </div>
            {t.person.id !== person() && <p className="hd-note">{PANEL.another(t.person.fullName)}</p>}
          </>
        ) : (
          !t.done && <p className="hd-note">{PANEL.notYours(t.person.fullName)}</p>
        )}
        {t.about && <About t={t} />}
        <Section title={PANEL.history} level={3}>
          <ol className="hd-lines nx-lines">
            {t.history.map((line) => (
              <li key={line.id}>
                <span className="hd-row">
                  <span><b>{line.by.fullName}</b> {did(line)}</span>
                  <time className="hd-end hd-note" dateTime={line.at}>{moment(format, line.at)}</time>
                </span>
                {line.words && <span className="nx-said">{line.words}</span>}
                {detailOf(line, format).map((x) => <span key={x} className="hd-note nx-said">{x}</span>)}
              </li>
            ))}
          </ol>
        </Section>
        <Write id={t.id} {...{ draft, onDraft, onTask, onStop }} />
      </div>
      {sure}
    </SidePanel>
  );
}

function About({ t: { about, then, now, done } }: { t: TaskDetail }) {
  const { format } = useHadi();
  if (!about) return null;
  const [before, today] = [then, now].map((says) => (says ? saysOf(about.kind, says, format) : ""));
  return (
    <Section title={PANEL.about} level={3}>
      <p><To href={to.about(about)} or={about.label}>{about.label}</To></p>
      {before && (
        <dl className="nx-then">
          <div><dt>{PANEL.then}</dt><dd>{before}</dd></div>
          {today && <div><dt>{PANEL.now}</dt><dd>{today}</dd></div>}
        </dl>
      )}
      {!done && before && today && before !== today && <p className="hd-note">{PANEL.other}</p>}
    </Section>
  );
}

/** Everybody may, also on a completed task (R058, R064). */
function Write({ id, draft, onDraft, onTask, onStop }: Pick<ShownProps, "draft" | "onDraft" | "onTask" | "onStop"> & { id: number }) {
  const toast = useToast();
  const press = usePress();
  const { busy, fault, act } = useAct(onStop);
  const add = () => {
    const words = draft.trim();
    if (busy || !words) return;
    void act(
      () => writeOn(id, words, press.keyOf(words)),
      (now) => {
        press.wrote();
        onDraft("");
        toast(PANEL.added);
        onTask(now);
      },
    );
  };
  return (
    <>
      <Field label={PANEL.write} hint={PANEL.writeMeans} error={fault || undefined}>
        <Textarea rows={3} value={draft} maxLength={LETTERS.words} onChange={(e) => onDraft(e.target.value)} />
      </Field>
      <div><Button busy={busy} disabled={!draft.trim()} onClick={add}>{PANEL.add}</Button></div>
    </>
  );
}
