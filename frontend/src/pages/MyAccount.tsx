import { Button, Facts, Failed, Loading, Notice, Person, Section, Status, useHadi, useToast } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { useRef, useState } from "react";
import { photoOf, profile, profileThere, savePhoto, saveProfile, type Profile, type ProfileForm } from "../api/accounts";
import type { ApiError } from "../api/call";
import type { User } from "../api/session";
import { useAct, useLoad } from "../hooks";
import { square } from "../photo";
import { ME, PANEL, RIGHTS, ROLES, SAID } from "../words/team";
import { Fields, useForm } from "./AccountForm";
import { PasswordForm } from "./PasswordForm";

interface Props {
  user: User;
  onStop: (e: ApiError) => void;
  /** The password was changed: who is signed in, as the server says it now. */
  onUser: (user: User | null) => void;
  /** The name was changed: the frame asks again who is signed in. */
  onSelf: () => void;
}
/** What a person says of themselves, their photo, their password, and what they may do. Role and rights only a Super Admin changes, on the page Accounts. */
export function MyAccount({ user, onStop, onUser, onSelf }: Props) {
  const { data, error, busy, again } = useLoad("me", profile, onStop);
  return (
    <DataPage
      title={ME.title}
      table={
        <div className="nx-scroll nx-me" role="region" aria-label={ME.title} tabIndex={0}>
          {error && !busy ? <Failed title={ME.failed} onRetry={again}>{error.message}</Failed> : data ? <Mine read={data} {...{ user, onStop, onUser, onSelf }} /> : <Loading rows={8} />}
        </div>
      }
    />
  );
}

const formOf = ({ fullName, position, department, email }: Profile): ProfileForm => ({ fullName, position, department, email });

function Mine({ read, user, onStop, onUser, onSelf }: Props & { read: Profile }) {
  const { format } = useHadi();
  const toast = useToast();
  /** As the server said it last. */
  const [now, setNow] = useState(read);
  const [form, setForm] = useState(formOf(read));
  const [others, setOthers] = useState(false);
  const [password, setPassword] = useState(false);
  const take = (next: Profile) => {
    setNow(next);
    setForm(formOf(next));
  };
  const { box, busy, fault, act, wrong } = useForm((e) => {
    const there = profileThere(e);
    if (there) take(there);
    setOthers(!!there);
    onStop(e);
  });
  const save = () =>
    void act(() => saveProfile(form, now.version), (next) => {
      take(next);
      setOthers(false);
      toast(ME.saved);
      onSelf();
    });
  return (
    <>
      <div className="nx-pairs">
        <Section title={ME.about} note={ME.aboutNote}>
          <div className="nx-gap">
            <Photo now={now} onStop={onStop} onDone={(photo) => setNow({ ...now, photo })} />
            <form ref={box} noValidate className="nx-form nx-form-page" onSubmit={(e) => { e.preventDefault(); if (!busy) save(); }}>
              {fault && <Notice tone="danger">{others ? ME.meanwhile : fault}</Notice>}
              <Fields form={form} onChange={setForm} wrong={wrong} />
              <Button variant="main" type="submit" busy={busy} disabled={JSON.stringify(form) === JSON.stringify(formOf(now))}>{ME.save}</Button>
            </form>
          </div>
        </Section>
        <div className="nx-me">
          <Section title={ME.may} note={ME.mayNote}>
            <div className="nx-gap">
              <Facts items={[{ label: SAID.name, value: now.name }, { label: PANEL.role, value: ROLES[now.role] }, { label: SAID.since, value: format.date(now.since) }]} />
              <ul className="nx-may">{(user.rights ?? []).map((r) => <li key={r}><Status tone="success">{RIGHTS[r].label}</Status></li>)}</ul>
            </div>
          </Section>
          <Section title={ME.password} note={ME.passwordNote}>
            <div><Button onClick={() => setPassword(true)}>{ME.change}</Button></div>
          </Section>
        </div>
      </div>
      {password && <PasswordForm onClose={() => setPassword(false)} onDone={(u) => { onUser(u); setPassword(false); toast("Your password is changed."); }} />}
    </>
  );
}

function Photo({ now, onStop, onDone }: { now: Profile; onStop: (e: ApiError) => void; onDone: (photo: number | null) => void }) {
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const { busy, fault, setFault, act } = useAct(onStop);
  const send = (picture: Blob | null) =>
    void act(() => savePhoto(picture), ({ photo }) => {
      onDone(photo);
      toast(picture ? ME.photoDone : ME.photoGone);
    });
  const pick = async (chosen: File) => {
    const picture = await square(chosen);
    if (picture) send(picture);
    else setFault(ME.noPhoto);
  };
  return (
    <div className="nx-photo">
      <Person name={now.fullName} picture={photoOf(now)} small />
      <div className="nx-gap">
        <div className="nx-ways">
          {/* The box of the browser stays out of sight: the button opens it, and says what it is for. */}
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden aria-label={ME.photo} onChange={(e) => { const [chosen] = e.target.files ?? []; e.target.value = ""; if (chosen) void pick(chosen); }} />
          <Button busy={busy} onClick={() => file.current?.click()}>{now.photo === null ? ME.pick : ME.another}</Button>
          {now.photo !== null && <Button variant="quiet" busy={busy} onClick={() => send(null)}>{ME.takeAway}</Button>}
        </div>
        <p className="hd-note">{ME.photoHint}</p>
        {fault && <Notice tone="danger">{fault}</Notice>}
      </div>
    </div>
  );
}
