/** The accounts, one's own profile, and the people a task can be given to. The rights are those of `backend/team/rights.py`. */
import { get, query, read, send, type ApiError } from "./call";
import type { Right } from "./session";

export type Role = "super_admin" | "engineer" | "viewer";
export interface Account {
  id: number;
  /** To sign in with. It never changes. */
  name: string;
  fullName: string;
  role: Role;
  /** What was given to this person beside the role. */
  given: Right[];
  position: string;
  department: string;
  email: string;
  /** Changes with the picture; null: none. The picture: `photoOf`. */
  photo: number | null;
  /** Sent back with every change. */
  version: number;
  /** `waits`: whoever it is has not chosen a password of their own yet. */
  state: "open" | "waits" | "closed";
  lastSignIn: string | null;
  since: string;
  /** Before it is closed somebody else has to take them. */
  openTasks: number;
  /** The last Super Admin who can sign in: neither closed nor made anything less. */
  last: boolean;
}
export type Has = "yes" | "given" | "no";
/** One line of the table “Who may do what”. `given`: only who was given it by name. */
export type RightRow = { right: Right | "rules"; words: string } & Record<Role, Has>;
export interface Accounts {
  accounts: Account[];
  rights: RightRow[];
}
export type AccountForm = Pick<Account, "fullName" | "role" | "given" | "position" | "department" | "email">;
export type Profile = Omit<Account, "state" | "lastSignIn" | "openTasks" | "last">;
export type ProfileForm = Omit<AccountForm, "role" | "given">;
/** Whoever can sign in. */
export interface Someone {
  id: number;
  fullName: string;
  position: string;
  photo: number | null;
}
/** The temporary password is said once, and again only to the same press. */
export interface WithPassword {
  account: Account;
  password: string;
}

const post = async <T>(url: string, body: object) => read<T>(await send(url, body));
export const accounts = () => get<Accounts>("/api/accounts");
/** `key`: `crypto.randomUUID()` of the form, so that a press that comes twice makes one account. */
export const makeAccount = (name: string, of: AccountForm, key: string) => post<WithPassword>("/api/accounts", { name, ...of, key });
export const changeAccount = ({ id, version }: Account, of: AccountForm) => post<{ account: Account }>(`/api/accounts/${id}`, { ...of, version });
export const givePassword = ({ id, version }: Account, key: string) => post<WithPassword>(`/api/accounts/${id}/password`, { version, key });
/** `handTo`: who takes the open tasks, in the same step. Needed when there are any, else refused with `hand_to`. */
export const closeAccount = ({ id, version }: Account, handTo?: number) => post<{ account: Account }>(`/api/accounts/${id}/close`, { version, handTo });
export const openAccount = ({ id, version }: Account) => post<{ account: Account }>(`/api/accounts/${id}/open`, { version });
/** After a refusal with `changed`: the account as it is now. */
export const accountThere = (e: ApiError): Account | undefined => (e.body as { account?: Account }).account;
export const profile = () => get<Profile>("/api/me/profile");
export const saveProfile = (of: ProfileForm, version: number) => post<Profile>("/api/me/profile", { ...of, version });
/** After a refusal with `changed`: one's own account as it is now. */
export const profileThere = (e: ApiError): Profile | undefined => (e.body as { profile?: Profile }).profile;
/** The picture itself, from `square` in photo.ts. `null` takes the one there is away. */
export const savePhoto = (picture: Blob | null) => post<{ photo: number | null }>("/api/me/photo", picture ?? new Blob([]));
export const people = async () => (await get<{ people: Someone[] }>("/api/people")).people;
export const photoOf = ({ id, photo }: { id: number | null; photo: number | null }) => (id === null || photo === null ? null : `/api/people/${id}/photo?${query({ of: photo })}`);
