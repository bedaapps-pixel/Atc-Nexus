import { Button, Facts, Field, Fold, Notice, Section, TextInput, useConfirm, useHadi, useToast } from "hadi-ui";
import { useEffect, useRef, useState } from "react";
import { formOf, givenIn, holds, inWords, meanwhile } from "../account";
import { accountThere, changeAccount, closeAccount, givePassword, makeAccount, openAccount, people, type Account, type AccountForm, type RightRow } from "../api/accounts";
import type { ApiError } from "../api/call";
import { to } from "../addresses";
import { Chooser } from "../Chooser";
import { useLoad } from "../hooks";
import { moment } from "../moment";
import { SidePanel } from "../Panel";
import { CopyText, To } from "../parts";
import { ACCOUNTS, CLOSE, MAKE, ME, OPEN, PANEL, PASSWORD, ROLES, SAID } from "../words/team";
import { Fields, Rights, useForm } from "./AccountForm";

interface Props {
  table: RightRow[];
  onStop: (e: ApiError) => void;
  /** An account as the server says that it is now. */
  onTold: (now: Account) => void;
  onClose: () => void;
}

/** The temporary password: it lives in the panel that asked for it, and goes with it. */
function Temporary({ of, name, comes }: { of: string; name: string; /** In a panel that is open already: the button that asked for it is gone, so it takes the focus. */ comes?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (comes) box.current?.focus();
  }, [comes]);
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label={PASSWORD.temporary} className="nx-gap nx-temporary" data-private>
      <Notice tone="warning">{PASSWORD.once(name)}</Notice>
      <CopyText text={of} label={PASSWORD.copy} done={PASSWORD.copied} />
    </div>
  );
}

const EMPTY: AccountForm = { fullName: "", role: "viewer", given: [], position: "", department: "", email: "" };
/** Makes an account. It begins as a Viewer to whom nothing is given: whoever makes it ticks what the person needs (R057). */
export function NewAccount({ table, onStop, onTold, onClose, onOpen }: Props & { onOpen: (id: number) => void }) {
  const [name, setName] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [made, setMade] = useState<{ account: Account; password: string } | null>(null);
  const { box, busy, fault, act, wrong } = useForm(onStop);
  if (made)
    return (
      <SidePanel title={MAKE.done(made.account.fullName)} sub={made.account.name} onClose={onClose} panelKey="made">
        <Temporary of={made.password} name={made.account.fullName} />
        <p>{PANEL.may(made.account.fullName, inWords(holds(table, made.account)))}</p>
        <div className="nx-ways">
          <Button onClick={() => onOpen(made.account.id)}>{MAKE.open}</Button>
          <Button onClick={() => { setMade(null); setName(""); setForm(EMPTY); setKey(crypto.randomUUID()); }}>{MAKE.another}</Button>
        </div>
      </SidePanel>
    );
  const save = () =>
    void act(() => makeAccount(name, { ...form, given: givenIn(table, form) }, key), (answer) => {
      setMade(answer);
      onTold(answer.account);
    });
  return (
    <SidePanel title={ACCOUNTS.add} sub={MAKE.sub} onClose={onClose} panelKey="new">
      <form ref={box} noValidate className="nx-form" onSubmit={(e) => { e.preventDefault(); if (!busy) save(); }}>
        <Field label={SAID.name} hint={SAID.nameHint} error={wrong("name")}><TextInput name="name" value={name} maxLength={60} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setName(e.target.value)} /></Field>
        <Fields form={form} onChange={setForm} wrong={wrong} />
        <Rights form={form} table={table} onChange={setForm} />
        <p role="status">{PANEL.may(form.fullName.trim(), inWords(holds(table, form)))}</p>
        {fault && <Notice tone="danger">{fault}</Notice>}
        <Button variant="main" type="submit" busy={busy}>{MAKE.save}</Button>
      </form>
    </SidePanel>
  );
}

const LOWER = Object.keys(ROLES);
/** One account: who it is, the role, a tick for each right, a new password, closing and opening again. */
export function AccountPanel({ account: now, self, table, onStop, onTold, onClose }: Props & { account: Account; /** It is the account of whoever looks. */ self: boolean }) {
  const { format } = useHadi();
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  /** What was changed and not saved, and the account it was changed from: it is sent with that version, also when a newer one was read meanwhile. */
  const [draft, setDraft] = useState<{ of: Account; form: AccountForm } | null>(null);
  const [password, setPassword] = useState("");
  const [others, setOthers] = useState<string[] | null>(null);
  const [taker, setTaker] = useState("");
  const [missing, setMissing] = useState(false);
  const who = useRef<HTMLButtonElement>(null);
  const account = draft?.of ?? now;
  const { box, busy, fault, act: send, wrong } = useForm((e) => {
    const there = accountThere(e);
    if (e.code === "changed" && there) {
      setOthers(meanwhile(account, there));
      setDraft(null);
    }
    if (there) onTold(there);
    onStop(e);
  });
  const act = <T,>(what: () => Promise<T>, done: (answer: T) => void) => {
    setOthers(null);
    void send(what, done);
  };
  const told = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (fault) told.current?.focus();
  }, [fault]);
  const takers = useLoad(now.openTasks && now.state !== "closed" ? "people" : null, people, onStop);

  const { fullName: name } = account;
  const form = draft?.form ?? formOf(account);
  const edit = (next: AccountForm) => setDraft({ of: account, form: next });
  const next = { ...form, given: givenIn(table, form) };
  const changed = JSON.stringify(next) !== JSON.stringify({ ...formOf(account), given: givenIn(table, account) });
  const [had, has] = [holds(table, account), holds(table, next)];
  const [gets, loses] = [has.filter((r) => !had.includes(r)), had.filter((r) => !has.includes(r))];
  const says = !changed ? [] : [
    ...(gets.length ? [PANEL.gets(name, inWords(gets))] : []),
    ...(loses.length ? [PANEL.loses(name, inWords(loses))] : []),
    ...(!gets.length && !loses.length ? [PANEL.same(name)] : []),
    ...(LOWER.indexOf(next.role) > LOWER.indexOf(account.role) ? [PANEL.signedOut(name)] : []),
    ...(self ? [PANEL.self] : []),
  ];

  const save = () => act(() => changeAccount(account, next), (answer) => {
    setDraft(null);
    onTold(answer.account);
    toast(PANEL.saved(answer.account.fullName));
  });
  const [key, setKey] = useState(() => crypto.randomUUID());
  const anew = async () => {
    if (!(await confirm({ title: PASSWORD.asks(name), body: PASSWORD.body(name), confirm: PASSWORD.confirm }))) return;
    act(() => givePassword(now, key), (answer) => {
      setPassword(answer.password);
      setKey(crypto.randomUUID());
      setDraft((d) => d && d.of.version === now.version ? { ...d, of: answer.account } : d); // what is not saved yet stays
      onTold(answer.account);
    });
  };
  const person = takers.data?.find((p) => String(p.id) === taker);
  const shut = async () => {
    if (now.openTasks && !person) {
      setMissing(true);
      return who.current?.focus();
    }
    if (!(await confirm({ title: CLOSE.asks(name), body: CLOSE.body(name, now.openTasks, person?.fullName ?? "") + (self ? CLOSE.self : ""), confirm: CLOSE.title, danger: true }))) return;
    act(() => closeAccount(now, now.openTasks ? person?.id : undefined), (answer) => {
      setDraft(null);
      setPassword("");
      onTold(answer.account);
      toast(CLOSE.done(name));
    });
  };
  const reopen = () => act(() => openAccount(now), (answer) => {
    onTold(answer.account);
    toast(OPEN.done(name));
  });

  const closed = now.state === "closed";
  // A password stands here once and is nowhere else.
  const unsaved = changed || !!password || busy; // also while a password is made: it is shown once
  return (
    <SidePanel title={name} sub={account.name} onClose={onClose} panelKey={`${now.id} ${closed}`}>
      {dialog}
      <i hidden data-unsaved={unsaved || undefined} />
      {fault && (
        <div ref={told} tabIndex={-1} className="nx-told">
          <Notice tone="danger">
            {fault}
            {others && (others.length ? <ul className="nx-problems">{others.map((o) => <li key={o}>{o}</li>)}</ul> : ` ${PANEL.sameNow}`)}
          </Notice>
        </div>
      )}
      <Facts
        items={[
          { label: SAID.position, value: account.position || ACCOUNTS.none },
          { label: SAID.department, value: account.department || ACCOUNTS.none },
          { label: ACCOUNTS.columns.lastSignIn, value: account.lastSignIn ? moment(format, account.lastSignIn) : ACCOUNTS.never },
          { label: SAID.since, value: format.date(account.since) },
          { label: SAID.email, value: <span className="nx-words">{account.email || ACCOUNTS.none}</span> },
          { label: ACCOUNTS.columns.tasks, value: format.number(now.openTasks) },
        ]}
      />
      {closed ? (
        <Section title={OPEN.title} level={3}>
          <div className="nx-gap">
            <p>{PANEL.closed} {OPEN.means([ROLES[now.role], ...(now.given.length ? [inWords(now.given)] : [])].join(", "))}</p>
            <div><Button variant="main" busy={busy} onClick={reopen}>{OPEN.title}</Button></div>
          </div>
        </Section>
      ) : (
        <>
          <form ref={box} noValidate className="nx-form" onSubmit={(e) => { e.preventDefault(); if (changed && !busy) save(); }}>
            <Rights form={form} table={table} last={now.last} onChange={edit} />
            <Fold title={PANEL.person}><div className="nx-gap"><Fields form={form} onChange={edit} wrong={wrong} /></div></Fold>
            <div className="nx-save" data-on={changed || undefined}>
              <div role="status">{says.map((s) => <p key={s}>{s}</p>)}</div>
              {changed && <div className="nx-ways"><Button variant="main" type="submit" busy={busy}>{PANEL.save}</Button><Button onClick={() => setDraft(null)}>{PANEL.back}</Button></div>}
            </div>
          </form>
          <Section title={PASSWORD.title} level={3}>
            {password ? <Temporary of={password} name={name} comes /> : self ? <p>{PASSWORD.own} <To href={to.me()}>{ME.title}</To></p> : <Button busy={busy} onClick={() => void anew()}>{PASSWORD.button}</Button>}
          </Section>
          <Section title={CLOSE.title} level={3}>
            {now.last ? <p>{PANEL.last}</p> : (
              <div className="nx-gap">
                <p>{CLOSE.means(name)}</p>
                {now.openTasks > 0 && (
                  <Field label={CLOSE.to(now.openTasks)} error={missing && !person ? CLOSE.missing(now.openTasks) : takers.error && !takers.busy ? takers.error.message : undefined}>
                    <Chooser form label={CLOSE.to(now.openTasks)} ref={who} value={taker} all={CLOSE.choose} onChange={setTaker} options={(takers.data ?? []).filter((p) => p.id !== now.id).map((p) => ({ value: String(p.id), label: p.fullName }))} />
                  </Field>
                )}
                <div><Button busy={busy} onClick={() => void shut()}>{CLOSE.title}</Button></div>
              </div>
            )}
          </Section>
        </>
      )}
    </SidePanel>
  );
}
