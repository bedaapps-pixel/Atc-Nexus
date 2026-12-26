/** The bar at the foot of the page: while a macro runs, and while one is made. The page stays free under the hand. */
import { Button, IconButton, TextInput } from "hadi-ui";
import { Undo2 } from "lucide-react";
import { useState } from "react";
import { MOST, type Step } from "../api/ring";
import { MACROS } from "../words/ring";

export interface Running {
  label: string;
  /** None yet: they are being looked up. */
  steps: Step[] | null;
  at: number;
  /** The file of this step is taken as soon as its page is there. */
  takes?: boolean;
}
export function RunBar({ run: { label, steps, at }, onStep, onStop }: { run: Running; /** To the step with this number; one past the last ends it. */ onStep: (at: number) => void; onStop: () => void }) {
  const last = at + 1 === steps?.length;
  return (
    <div className="nx-macro" role="region" aria-label={MACROS.bar(label)}>
      <span className="nx-macro-steps" aria-hidden>{steps?.map((_, i) => <i key={i} data-done={i <= at || undefined} />)}</span>
      <span role="status"><b>{label}</b> · {steps ? `${MACROS.at(at + 1, steps.length)} · ${steps[at]!.label}` : MACROS.round.reads}</span>
      <span className="nx-macro-ways">
        {at > 0 && <Button onClick={() => onStep(at - 1)}>{MACROS.back}</Button>}
        {steps && <Button variant="main" onClick={() => onStep(at + 1)}>{last ? MACROS.done : MACROS.next}</Button>}
        {!last && <Button variant="quiet" onClick={onStop}>{MACROS.stop}</Button>}
      </span>
    </div>
  );
}

interface MakeProps {
  /** The page as it is set up now. */
  page: () => Step;
  busy: boolean;
  fault: string;
  onKeep: (label: string, steps: Step[]) => void;
  onClose: () => void;
}
export function MakeBar({ page, busy, fault, onKeep, onClose }: MakeProps) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [name, setName] = useState("");
  return (
    <form
      className="nx-macro"
      aria-label={MACROS.making}
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && steps.length && name.trim()) onKeep(name.trim().replace(/\s+/g, " "), steps);
      }}
    >
      <span role="status"><b>{MACROS.making}</b> · {steps.length ? steps.map((s, i) => `${i + 1}. ${s.label}`).join("  ") : MACROS.begin}</span>
      {steps.length > 0 && <TextInput aria-label={MACROS.name} placeholder={MACROS.its} maxLength={MOST.label} value={name} onChange={(e) => setName(e.target.value)} />}
      <span className="nx-macro-ways">
        <Button disabled={steps.length >= MOST.steps} onClick={() => setSteps([...steps, page()])}>{MACROS.addPage}</Button>
        {steps.length > 0 && <IconButton variant="quiet" icon={<Undo2 />} label={MACROS.takeOff} onClick={() => setSteps(steps.slice(0, -1))} />}
        {steps.length > 0 && <Button type="submit" variant="main" busy={busy} disabled={!name.trim()}>{MACROS.keep}</Button>}
        <Button variant="quiet" onClick={onClose}>{MACROS.cancel}</Button>
      </span>
      {fault && <span role="alert" className="nx-macro-fault">{fault}</span>}
    </form>
  );
}
