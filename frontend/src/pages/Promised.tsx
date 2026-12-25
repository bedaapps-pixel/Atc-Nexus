import { Button, Notice, Section, Status, useConfirm, useHadi, useToast } from "hadi-ui";
import { MailOpen, Undo2 } from "lucide-react";
import { useNavigate } from "react-router";
import { to } from "../addresses";
import type { ApiError } from "../api/call";
import { takeBack, type PromisedDay, type Promises } from "../api/reply";
import { useAct } from "../hooks";
import { To } from "../parts";
import { PROMISED, REPLY } from "../words/reply";

export interface PromisedProps {
  of: PromisedDay[];
  /** Whoever may write reasons may take a promise back. */
  mayMark: boolean;
  onBack: () => void;
  onStop: (e: ApiError) => void;
}
/** Under a delivery: what the supplier promised for it, in their own words. The plan goes on with the day of the files. */
export function Promised({ of, mayMark, onBack, onStop }: PromisedProps) {
  const { format } = useHadi();
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  const { busy, fault, act } = useAct(onStop);
  if (!of.length) return null;
  const back = async (p: PromisedDay) => {
    if (await confirm({ title: PROMISED.backAsks, body: PROMISED.backMeans(format.date, p.day, p.again), confirm: PROMISED.back, danger: true })) void act(() => takeBack(p.id), () => { toast(PROMISED.backDone); onBack(); });
  };
  return (
    <ul className="nx-promised">
      {of.map((p) => (
        <li key={p.id}>
          <Status tone={p.passed ? "warning" : "success"}>{PROMISED.says(p.qty, p.uom, format.date(p.day))}</Status>
          {p.passed && <span>{PROMISED.passed}</span>}
          <q dir="auto">{p.words}</q>
          <span className="hd-note">{PROMISED.by(p.by, format.dateShort(p.at))}</span>
          {mayMark && <Button variant="quiet" icon={<Undo2 />} disabled={busy} onClick={() => void back(p)}>{PROMISED.back}</Button>}
        </li>
      ))}
      {fault && <li><Notice tone="warning">{fault}</Notice></li>}
      {dialog}
    </ul>
  );
}

/** In the panel of a supplier: the way to have their reply read, and the last ones. */
export function TheirReplies({ supplier, replies }: { supplier: string; replies: Promises["replies"] }) {
  const { format } = useHadi();
  const go = useNavigate();
  return (
    <Section title={REPLY.part} level={3}>
      <div className="nx-replies">
        <Button icon={<MailOpen />} onClick={() => void go(to.reply({ supplier }))}>{REPLY.open}</Button>
        {replies.length > 0 && (
          <ul aria-label={REPLY.before}>
            {replies.map((r) => (
              <li key={r.key}><To href={to.reply({ key: r.key })}>{format.time(r.at)}</To> <span className="hd-note">{r.by}. {r.kept ? REPLY.kept : REPLY.state[r.state]}</span></li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}
