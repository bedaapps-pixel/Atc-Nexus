import { Checkbox, Field, Section, TextInput } from "hadi-ui";
import { useEffect, useRef, useState } from "react";
import { givenIn } from "../account";
import type { AccountForm, ProfileForm, RightRow, Role } from "../api/accounts";
import type { ApiError } from "../api/call";
import type { Right } from "../api/session";
import { Chooser } from "../Chooser";
import { useAct } from "../hooks";
import { PANEL, RIGHTS, ROLES, SAID } from "../words/team";

/** The codes of the server that speak of one box (`Stop(400, "email", …)`). */
const BOXES = ["name", "fullName", "position", "department", "email"];

/** `useAct` for a form: what the server does not take stands at the box it speaks of, and the focus goes there. */
export function useForm(onStop: (e: ApiError) => void) {
  const box = useRef<HTMLFormElement>(null);
  const [code, setCode] = useState("");
  const { busy, fault, act } = useAct((e) => {
    setCode(e.code);
    onStop(e);
  });
  const at = fault && BOXES.includes(code) ? code : "";
  useEffect(() => {
    if (at) box.current?.querySelector<HTMLElement>(`[name="${at}"]`)?.focus();
  }, [at]);
  return { box, busy, act, wrong: (name: string) => (at === name ? fault : undefined), fault: at ? "" : fault };
}

/** What is said of a person. All but the name may stay empty. */
export function Fields<T extends ProfileForm>({ form, onChange, wrong }: { form: T; onChange: (next: T) => void; wrong: (name: string) => string | undefined }) {
  const box = (name: keyof ProfileForm, most: number, more = {}) => <TextInput name={name} value={form[name]} maxLength={most} autoComplete="off" onChange={(e) => onChange({ ...form, [name]: e.target.value })} {...more} />;
  return (
    <>
      <Field label={SAID.fullName} error={wrong("fullName")}>{box("fullName", 100)}</Field>
      <Field label={SAID.position} optional error={wrong("position")}>{box("position", 100)}</Field>
      <Field label={SAID.department} optional error={wrong("department")}>{box("department", 100)}</Field>
      <Field label={SAID.email} optional hint={SAID.emailHint} error={wrong("email")}>{box("email", 254, { type: "email" })}</Field>
    </>
  );
}

/** The role, and each right with its tick: what comes with the role stands there ticked, what it can never have cannot be ticked, and the others are given here (R053). */
export function Rights({ form, table, last, onChange }: { form: AccountForm; table: RightRow[]; /** Of the last Super Admin the role stays. */ last?: boolean; onChange: (next: AccountForm) => void }) {
  const given = givenIn(table, form);
  // Ticks of another role are kept while the panel is open, so that a role chosen by mistake costs nothing.
  const tick = (right: Right, on: boolean) => onChange({ ...form, given: on ? [...form.given, right] : form.given.filter((r) => r !== right) });
  return (
    <>
      <Field label={PANEL.role} hint={last && PANEL.last}>
        <Chooser form label={PANEL.role} value={form.role} disabled={last} onChange={(v) => onChange({ ...form, role: v as Role })} options={Object.entries(ROLES).map(([value, label]) => ({ value, label }))} />
      </Field>
      <Section title={PANEL.rights} level={3}>
        <div className="nx-ticks" role="group" aria-label={PANEL.rights}>
          {table.map(({ right, [form.role]: has }) => right !== "rules" && (
            <Checkbox
              key={right}
              label={RIGHTS[right].label}
              hint={has === "yes" ? PANEL.withRole : has === "no" ? PANEL.notWithRole : RIGHTS[right].means}
              disabled={has !== "given"}
              checked={has === "yes" || given.includes(right)}
              onChange={(e) => tick(right, e.target.checked)}
            />
          ))}
        </div>
      </Section>
    </>
  );
}
