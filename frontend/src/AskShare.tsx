/** Who else sees an answer: colleagues who may ask the assistant too. The server says who that is, and opens nothing besides. */
import { Checkbox, Failed, Loading, Person, useToast } from "hadi-ui";
import { useState } from "react";
import { photoOf } from "./api/accounts";
import { colleagues, shareAnswer, type Colleague } from "./api/ai";
import type { ApiError } from "./api/call";
import { useAct, useLoad } from "./hooks";
import { Form } from "./pages/GiveTask";
import { SHARE } from "./words/ai";

export function AskShare({ answer, says, onClose, onStop }: { /** Its key. */ answer: string; /** Its first line. */ says: string; onClose: () => void; onStop: (e: ApiError) => void }) {
  const { data, error, busy: reads } = useLoad(`people ${answer}`, () => colleagues(answer), onStop);
  const toast = useToast();
  const { busy, fault, act } = useAct(onStop);
  /** Null: nobody was pressed yet, so it is as the server says. */
  const [chosen, setChosen] = useState<number[] | null>(null);
  const people = data?.people ?? [];
  const has = people.filter((p) => p.has).map((p) => p.id);
  const to = chosen ?? has;
  const same = to.length === has.length && to.every((id) => has.includes(id));
  const save = () => {
    if (!data || same) return onClose();
    void act(() => shareAnswer(answer, to), () => { toast(SHARE.done(to.length)); onClose(); });
  };
  return (
    <Form title={SHARE.title} save={has.length && !to.length ? SHARE.stop : SHARE.save(to.length)} idle={!to.length && !has.length} dirty={!same} busy={busy} fault={fault} onSave={save} onClose={onClose}>
      <p className="nx-shared-says" dir="auto">{says}</p>
      {!data ? error && !reads ? <Failed title={SHARE.failed}>{error.message}</Failed> : <Loading rows={3} />
      : !people.length ? <p>{SHARE.nobody}</p>
      : (
        <fieldset className="nx-shared-who">
          <legend>{SHARE.who}</legend>
          {people.map((p: Colleague) => (
            <Checkbox key={p.id} label={<Person name={p.fullName} picture={photoOf(p)} />} checked={to.includes(p.id)} onChange={(e) => setChosen(e.target.checked ? [...to, p.id] : to.filter((id) => id !== p.id))} />
          ))}
        </fieldset>
      )}
      <p className="hd-note">{SHARE.means}</p>
    </Form>
  );
}
