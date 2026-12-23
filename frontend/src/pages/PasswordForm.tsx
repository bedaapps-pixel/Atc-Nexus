import { Button, Dialog, Field, Notice, TextInput } from "hadi-ui";
import { Page } from "hadi-ui/templates";
import { useState } from "react";
import { newPassword, type User } from "../api";

interface Props {
  /** The temporary password of a new account: nothing else opens before it is changed. */
  first?: boolean;
  onDone: (user: User | null) => void;
  onClose?: () => void;
}
export function PasswordForm({ first, onDone, onClose }: Props) {
  const [old, setOld] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [fault, setFault] = useState("");
  const [busy, setBusy] = useState(false);
  const save = () => {
    if (next !== again) return setFault("The two new passwords are not the same.");
    setBusy(true);
    setFault("");
    newPassword(old, next).then(onDone, (e: Error) => setFault(e.message)).finally(() => setBusy(false));
  };
  const form = (
    <form className="nx-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
      {fault && <Notice tone="danger">{fault}</Notice>}
      <Field label={first ? "The password you were given" : "Present password"}>
        <TextInput type="password" autoComplete="current-password" required value={old} onChange={(e) => setOld(e.target.value)} />
      </Field>
      <Field label="New password" hint="At least 10 characters.">
        <TextInput type="password" autoComplete="new-password" required minLength={10} value={next} onChange={(e) => setNext(e.target.value)} />
      </Field>
      <Field label="New password again">
        <TextInput type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
      </Field>
      <Button variant="main" type="submit" busy={busy}>Save the password</Button>
    </form>
  );
  if (!first)
    return (
      <Dialog open title="Change my password" onClose={onClose ?? (() => undefined)} dirty={!!(old || next || again)}>
        {form}
      </Dialog>
    );
  return (
    <Page>
      <div className="nx-page">
        <h1 className="hd-title-2">Choose your own password</h1>
        {form}
      </div>
    </Page>
  );
}
