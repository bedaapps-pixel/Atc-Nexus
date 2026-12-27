import { Button, DateInput, Field, Fold, Notice, Textarea, TextInput, useToast } from "hadi-ui";
import { useState, type ReactNode } from "react";
import { people } from "../api/accounts";
import { helped, type ApiError } from "../api/call";
import { person } from "../api/session";
import { changeTask, giveTask, handOver, taskThere, type AboutKey, type TaskDetail, type TaskForm } from "../api/tasks";
import { Chooser } from "../Chooser";
import { Dialog } from "../Dialog";
import { useAct, useLoad } from "../hooks";
import { usePress } from "../press";
import { FORM, KIND, LETTERS, PANEL, TASKS } from "../words/tasks";

/** Whoever can be given a task: all who can sign in. */
export const usePeople = (onStop: (e: ApiError) => void) => useLoad("people", people, onStop);

interface FormProps {
  title: string;
  /** What the button at the end says. */
  save: string;
  dirty?: boolean;
  busy: boolean;
  /** There is nothing to save. */
  idle?: boolean;
  fault: string;
  onSave: () => void;
  onClose: () => void;
  children: ReactNode;
}
export const Form = ({ title, save, dirty, busy, idle, fault, onSave, onClose, children }: FormProps) => (
  <Dialog
    open
    onClose={onClose}
    title={title}
    dirty={dirty}
    actions={
      <>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="main" busy={busy} disabled={idle} onClick={onSave}>{save}</Button>
      </>
    }
  >
    <div className="nx-gap">
      {children}
      {fault && <Notice tone="danger">{fault}</Notice>}
    </div>
  </Dialog>
);

/** One person out of all who can sign in. `without`: whoever has it already. */
interface WhoProps {
  label: string;
  hideLabel?: boolean;
  value: string;
  error?: string;
  without?: number;
  onChange: (who: string) => void;
}
export function Who({ onStop, ...rest }: WhoProps & { onStop: (e: ApiError) => void }) {
  const people = usePeople(onStop);
  return <WhoOf of={people} {...rest} />;
}

/** The same, for a form that reads the people itself. */
export function WhoOf({ of: { data, error: fault, busy }, label, hideLabel, value, error, without, onChange }: WhoProps & { of: ReturnType<typeof usePeople> }) {
  const options = (data ?? []).filter((p) => p.id !== without).map((p) => ({ value: String(p.id), label: p.id === person() ? FORM.you(p.fullName) : [p.fullName, p.position].filter(Boolean).join(", ") }));
  return (
    <Field label={label} hideLabel={hideLabel} error={error ?? (busy ? undefined : fault?.message)}>
      <Chooser form label={label} all={FORM.one} value={value} onChange={onChange} options={options} />
    </Field>
  );
}

export interface GiveProps {
  /** What it is about, when it is given from there. `label`: as a person calls it. */
  about?: AboutKey & { label: string };
  /** What stands in the first box to begin with. */
  title?: string;
  /** What is said more about it to begin with: it is seen at once then. */
  words?: string;
  /** Filled in by Ask AI: only the press is left to the person. `who`: the number of an account. */
  filled?: TaskForm & { who: number };
  onGiven: (task: TaskDetail) => void;
  onClose: () => void;
  onStop: (e: ApiError) => void;
}
/** Giving a task (T122): what, who, and by when if somebody likes. More words wait behind a fold. */
export function GiveTask({ about, title: named = "", words: more = "", filled, onGiven, onClose, onStop }: GiveProps) {
  const toast = useToast();
  const press = usePress();
  const { busy, fault, act } = useAct(onStop);
  const [form, setForm] = useState<TaskForm>({ title: filled?.title ?? named, words: filled?.words ?? more, due: filled?.due ?? null });
  const [first] = useState(form);
  const [who, setWho] = useState(filled ? String(filled.who) : "");
  const [told, setTold] = useState(false);
  const save = () => {
    setTold(true);
    if (busy || !form.title.trim() || !who) return;
    const key = about ? { kind: about.kind, key: about.key } : null;
    void act(
      () => helped(!!filled, () => giveTask(form, Number(who), key, press.keyOf([form, who, key]))),
      (task) => {
        toast(FORM.given(task.person.fullName, task.person.id === person()));
        onGiven(task);
        onClose();
      },
    );
  };
  return (
    <Form title={TASKS.give} save={FORM.give} dirty={form.title !== first.title || form.words !== first.words || (!filled && !!who)} busy={busy} fault={fault} onSave={save} onClose={onClose}>
      {about && <p>{FORM.about(`${KIND[about.kind].toLowerCase()} ${about.label}`)}</p>}
      <Field label={FORM.title} error={told && !form.title.trim() ? FORM.noTitle : undefined}>
        <TextInput value={form.title} maxLength={LETTERS.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      </Field>
      <Who label={FORM.who} value={who} error={told && !who ? FORM.noWho : undefined} onChange={setWho} onStop={onStop} />
      <Field label={FORM.due} optional><DateInput label={FORM.due} value={form.due} onChange={(due) => setForm({ ...form, due })} /></Field>
      <Fold title={FORM.words} open={!!first.words}>
        <Field label={FORM.words} hideLabel>
          <Textarea rows={first.words ? 6 : 3} value={form.words} maxLength={LETTERS.words} onChange={(e) => setForm({ ...form, words: e.target.value })} />
        </Field>
      </Fold>
      <p className="hd-note">{FORM.means}</p>
    </Form>
  );
}

interface ActProps {
  task: TaskDetail;
  /** The task as it is now. `why`: it was not done, since somebody else was quicker. */
  onTask: (now: TaskDetail, why?: string) => void;
  onClose: () => void;
  onStop: (e: ApiError) => void;
}
/** For whatever is done to a task as it was read: whoever was slower sees it as it is now, with who was quicker. */
export function useTaskAct({ onTask, onStop }: Pick<ActProps, "onTask" | "onStop">) {
  return useAct((e) => {
    const now = taskThere(e);
    if (now) onTask(now, e.message);
    else onStop(e);
  });
}

export function HandOver({ task, onTask, onClose, onStop }: ActProps) {
  const toast = useToast();
  const { busy, fault, act } = useTaskAct({ onTask, onStop });
  const [who, setWho] = useState("");
  const [told, setTold] = useState(false);
  const save = () => {
    setTold(true);
    if (busy || !who) return;
    void act(
      () => handOver(task, Number(who)),
      (now) => {
        toast(FORM.given(now.person.fullName, now.person.id === person()));
        onTask(now);
      },
    );
  };
  return (
    <Form title={FORM.handTitle} save={PANEL.hand} busy={busy} fault={fault} onSave={save} onClose={onClose}>
      <p>{FORM.handMeans}</p>
      <Who label={FORM.to} value={who} without={task.person.id} error={told && !who ? FORM.noWho : undefined} onChange={setWho} onStop={onStop} />
    </Form>
  );
}

export function ChangeTask({ task, onTask, onClose, onStop }: ActProps) {
  const { busy, fault, act } = useTaskAct({ onTask, onStop });
  const first: TaskForm = { title: task.title, words: task.words, due: task.due };
  const [form, setForm] = useState(first);
  const save = () => {
    if (busy || !form.title.trim()) return;
    void act(() => changeTask(task, form), (now) => onTask(now));
  };
  return (
    <Form title={FORM.changeTitle} save={FORM.save} dirty={JSON.stringify(form) !== JSON.stringify(first)} busy={busy} fault={fault} onSave={save} onClose={onClose}>
      <Field label={FORM.title} error={form.title.trim() ? undefined : FORM.noTitle}>
        <TextInput value={form.title} maxLength={LETTERS.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      </Field>
      <Field label={FORM.due} optional><DateInput label={FORM.due} value={form.due} onChange={(due) => setForm({ ...form, due })} /></Field>
      <Field label={FORM.words} optional>
        <Textarea rows={4} value={form.words} maxLength={LETTERS.words} onChange={(e) => setForm({ ...form, words: e.target.value })} />
      </Field>
      <p className="hd-note">{FORM.changeMeans}</p>
    </Form>
  );
}
