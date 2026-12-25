/** What follows from an account and the table of rights, for the pages that show or change one. What counts is decided at the server (R053). */
import type { Account, AccountForm, Accounts, RightRow } from "./api/accounts";
import type { Right } from "./api/session";
import { ACCOUNTS, PANEL, RIGHTS, ROLES, SAID, STATE } from "./words/team";

type Holds = Pick<AccountForm, "role" | "given">;
/** Only what can be given with that role, in the order of the table: a tick from another role is not sent. */
export const givenIn = (table: RightRow[], { role, given }: Holds): Right[] => table.flatMap((r) => (r.right !== "rules" && r[role] === "given" && given.includes(r.right) ? [r.right] : []));
/** All that a person may do with a role and what was given. */
export const holds = (table: RightRow[], of: Holds): Right[] => {
  const given = givenIn(table, of);
  return table.flatMap((r) => (r.right !== "rules" && (r[of.role] === "yes" || given.includes(r.right)) ? [r.right] : []));
};
export const inWords = (rights: Right[]) => rights.map((r) => RIGHTS[r].label).join(", ");
export const formOf = ({ fullName, role, given, position, department, email }: Account): AccountForm => ({ fullName, role, given, position, department, email });

/** As the tab of Accounts counts them. */
export const notClosed = (of?: Accounts | null) => of?.accounts.filter((a) => a.state !== "closed").length;

/** What another person did to it, line by line. */
export function meanwhile(was: Account, now: Account): string[] {
  const said = (a: Account): Record<string, string> => ({
    [PANEL.role]: ROLES[a.role],
    [ACCOUNTS.columns.given]: inWords(a.given),
    [SAID.fullName]: a.fullName,
    [SAID.position]: a.position,
    [SAID.department]: a.department,
    [SAID.email]: a.email,
    [ACCOUNTS.columns.state]: STATE[a.state].label,
  });
  const [before, after] = [said(was), said(now)];
  return Object.keys(after).flatMap((k) => (before[k] === after[k] ? [] : [PANEL.now(k, before[k] || ACCOUNTS.none, after[k] || ACCOUNTS.none)]));
}
