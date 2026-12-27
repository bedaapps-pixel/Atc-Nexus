/** Which actions stand in the ring of a page, and which macros a person has. Saved on their account, for every computer. */
import { Button, Field, IconButton, Notice, Section, useToast } from "hadi-ui";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import type { ApiError } from "../api/call";
import { keepRing, ringThere, type Ring } from "../api/ring";
import { Chooser } from "../Chooser";
import { Dialog } from "../Dialog";
import { useAct } from "../hooks";
import { CHOOSE, MACROS } from "../words/ring";
import type { RingItem } from "./ActionRing";
import { placed, START } from "./pieces";

interface Props {
  ring: Ring;
  /** All that can stand in it, those macros too. */
  all: Record<string, RingItem>;
  onRing: (now: Ring) => void;
  onStop: (e: ApiError) => void;
  onClose: () => void;
}
export function ChooseRing({ ring, all, onRing, onStop, onClose }: Props) {
  const toast = useToast();
  const [macros, setMacros] = useState(ring.macros);
  /** A macro that is deleted here leaves its place at once. */
  const there = (own: Ring["macros"]) => (id: string) => Object.hasOwn(all, id) && (own.some((m) => m.id === id) || !ring.macros.some((m) => m.id === id));
  const of = (now: Ring) => placed(now.places, (id) => Object.hasOwn(all, id) || now.macros.some((m) => m.id === id));
  const [places, setPlaces] = useState(of(ring));
  const { busy, fault, act } = useAct((e) => {
    // Another window was faster: what stands there now is seen, and the person decides again.
    const now = ringThere(e);
    if (now) {
      onRing(now);
      setMacros(now.macros);
      setPlaces(of(now));
    }
    onStop(e);
  });
  const known = Object.values(all).filter((i) => there(macros)(i.id));
  /** One that stands somewhere already changes places with what stands here. */
  const put = (at: number, id: string) => setPlaces(places.map((now, i) => (i === at ? id : now === id ? places[at]! : now)));
  const remove = (id: string) => {
    const left = macros.filter((m) => m.id !== id);
    setMacros(left);
    setPlaces(placed(places, there(left)));
  };
  const first = places.join() === START.join();
  const dirty = places.join() !== of(ring).join() || macros.length !== ring.macros.length;
  const save = () =>
    void act(
      () => keepRing({ places: first ? [] : places, macros, version: ring.version }),
      (now) => {
        onRing(now);
        toast(CHOOSE.saved);
        onClose();
      },
    );
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={CHOOSE.title}
      dirty={dirty}
      actions={
        <>
          <Button disabled={first} onClick={() => setPlaces(START)}>{CHOOSE.first}</Button>
          <Button onClick={onClose}>{CHOOSE.cancel}</Button>
          <Button variant="main" busy={busy} onClick={save}>{CHOOSE.save}</Button>
        </>
      }
    >
      <div className="nx-gap">
        <p className="hd-note">{CHOOSE.means}</p>
        <div className="nx-ring-places">
          {places.map((id, i) => (
            <Field key={i} label={CHOOSE.place(i + 1)}>
              <Chooser form label={CHOOSE.place(i + 1)} value={id} options={known.map((c) => ({ value: c.id, label: c.label }))} onChange={(now) => put(i, now)} />
            </Field>
          ))}
        </div>
        <Section title={CHOOSE.own} level={3}>
          {macros.length ? (
            <ul className="nx-ring-own">
              {macros.map((m) => (
                <li key={m.id}>
                  <span className="nx-two hd-grow"><strong>{m.label}</strong><small className="hd-note">{MACROS.steps(m.steps.map((s) => s.label))}</small></span>
                  <IconButton variant="quiet" icon={<Trash2 />} label={CHOOSE.delete(m.label)} onClick={() => remove(m.id)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="hd-note">{CHOOSE.none}</p>
          )}
        </Section>
        {fault && <Notice tone="danger">{fault}</Notice>}
      </div>
    </Dialog>
  );
}
