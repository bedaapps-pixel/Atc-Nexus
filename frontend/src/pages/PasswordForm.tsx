import { Button, Field, Notice, TextInput } from "hadi-ui";
import { useState, type ReactNode } from "react";
import { newPassword, signOut, type User } from "../api/session";
import { Dialog } from "../Dialog";
import { useAct } from "../hooks";

interface Props {
  /** The temporary password of a new account: nothing else opens before it is changed. */
  first?: boolean;
  /** The mark of the program, on the page that has no menu yet. */
  brand?: ReactNode;
  onDone: (user: User | null) => void;
  onClose?: () => void;
}
export function PasswordForm({ first, brand, onDone, onClose }: Props) {
  const [old, setOld] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const { busy, fault, setFault, act } = useAct();
  const save = () => {
    if (next !== again) return setFault("The two new passwords are not the same.");
    void act(() => newPassword(old, next), onDone);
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
    <main className="hd-signin">
      <div className="hd-signin-box">
        {brand}
        <div>
          <h1>Choose your own password</h1>
          <p className="hd-soft">Then Nexus opens.</p>
        </div>
        {form}
        <div><Button variant="quiet" onClick={() => void act(signOut, onDone)}>Sign out</Button></div>
      </div>
    </main>
  );
}
