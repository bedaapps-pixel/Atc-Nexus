import { Button, Field, Notice, RadioGroup, Textarea, useHadi, useToast } from "hadi-ui";
import { useState } from "react";
import { helped, type ApiError } from "../api/call";
import { notesThere, versionOf, writeReason, type Note, type Reason, type There } from "../api/orders";
import { Dialog } from "../Dialog";
import { useAct } from "../hooks";
import { ORDERS } from "../words";
import { NOT_STARTED, REASON_FORM as SAY } from "../words/orders";

/** An order that a reason is written to, with the note that was read of it. */
export interface Asked {
  ref: string;
  note: Note | null;
}
/** Whether a reason stands there. One that was taken back does not. */
export const stands = (note: Pick<Note, "choice"> | null): boolean => !!note?.choice && note.choice !== "back";

interface Props {
  orders: Asked[];
  /** Filled in by Ask AI: only the press is left to the person. */
  filled?: { choice: Reason; words: string };
  onStop: (e: ApiError) => void;
  onClose: () => void;
  onWritten: () => void;
}
/** Why an order did not start, or why many did not (R032). It says how many before it writes, and writes to all of them or to none. */
export function ReasonDialog({ orders, filled, onStop, onClose, onWritten }: Props) {
  const { format } = useHadi();
  const toast = useToast();
  const only = orders.length === 1 ? orders[0]! : null;
  const before = only && stands(only.note) ? only.note : null;
  const [choice, setChoice] = useState<Reason | "">(filled ? filled.choice : before ? (before.choice as Reason) : "");
  const [words, setWords] = useState(filled?.words ?? before?.words ?? "");
  const [first] = useState(words);
  const [missing, setMissing] = useState("");
  /** What somebody else wrote meanwhile. It is shown, and only then can be written over. */
  const [there, setThere] = useState<There[]>([]);
  const { busy, fault, act } = useAct((e) => {
    if (e.code === "changed") setThere((old) => [...old.filter((o) => !notesThere(e).some((n) => n.about === o.about)), ...notesThere(e)]);
    onStop(e);
  });
  const many = only ? only.ref : format.count(orders.length, ORDERS);
  const have = orders.filter((o) => stands(o.note)).length;
  const tooMany = orders.length > SAY.most;

  const write = () => {
    if (!choice) return setMissing("Choose one of them.");
    if (choice === "other" && !words.trim()) return setMissing("Write the reason in your own words.");
    setMissing("");
    const version = (o: Asked) => there.find((t) => t.about === o.ref)?.version ?? versionOf(o.note);
    void act(
      () => helped(!!filled, () => writeReason(orders.map((o) => ({ ref: o.ref, version: version(o) })), choice, choice === "back" ? "" : words.trim())),
      () => {
        toast(choice === "back" ? SAY.back(many) : SAY.done(many));
        onWritten();
      },
    );
  };
  const choices = (Object.entries(NOT_STARTED) as [Reason, string][]).filter(([value]) => value !== "back" || have > 0 || there.some(stands));
  return (
    <Dialog
      open
      onClose={onClose}
      title={SAY.title(many)}
      dirty={words.trim() !== first.trim()}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="main" busy={busy} disabled={tooMany} onClick={write}>{there.length ? SAY.over(many) : SAY.write(many)}</Button>
        </>
      }
    >
      <div className="nx-gap">
        {tooMany && <Notice tone="warning">{SAY.tooMany(format.count(orders.length, ORDERS))}</Notice>}
        {!only && have > 0 && !there.length && <Notice>{SAY.replaces(have)}</Notice>}
        {filled && before && !there.length && <Notice tone="warning">{SAY.stands(NOT_STARTED[before.choice as Reason], before.words, before.by, format.date(before.at))}</Notice>}
        <RadioGroup label="The reason" value={choice} onChange={(v) => { setChoice(v as Reason); setMissing(""); }} options={choices.map(([value, label]) => ({ value, label }))} />
        {choice !== "back" && (
          <Field label="In your own words" optional={choice !== "other"}>
            <Textarea rows={2} maxLength={SAY.letters} value={words} onChange={(e) => setWords(e.target.value)} />
          </Field>
        )}
        {(missing || fault) && (
          <Notice tone="danger">
            {missing || fault}
            {!missing && there.length > 0 && (
              <ul className="nx-problems">
                {there.map((t) => (
                  <li key={t.about}>
                    <b>{t.about}</b>: {stands(t) ? NOT_STARTED[t.choice as Reason] : "no reason stands there now"}
                    {t.words && `, “${t.words}”`}
                    {t.by && `, ${t.by}`}
                    {t.at && `, ${format.date(t.at)}`}
                  </li>
                ))}
              </ul>
            )}
          </Notice>
        )}
      </div>
    </Dialog>
  );
}
