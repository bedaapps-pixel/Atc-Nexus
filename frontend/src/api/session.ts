/** Who is signed in. */
import type { Own } from "../own";
import { forget, get, read, send, token } from "./call";
import { forgetViews } from "./views";

/** What a person may do: the names of `RIGHTS` in `backend/team/rights.py`. The server asks again at each address, so the pages only leave out what it would refuse. */
export type Right = "read" | "tasks" | "export" | "assistant" | "reasons" | "publish" | "leave_out" | "deduct" | "tasks_all" | "restore" | "accounts" | "activity";
export interface User {
  /** Not said by the version before, which may answer for a moment at a release. */
  id?: number;
  fullName: string;
  mustChange: boolean;
  mayPublish: boolean;
  /** Not said by the version before. */
  rights?: Right[];
  /** What they set for themselves (own.ts). Not said by the version before. */
  own?: Own;
}
export interface Me {
  csrf: string;
  rights?: Right[];
  own?: Own | null;
  user: User | null;
}
let who: number | undefined;
/** Who is signed in here, by number. */
export const person = () => who;
/** What an answer says of who is there, for everything that is asked after it. */
export const keep = (me: Me) => {
  if (!me.user || me.user.id !== who) {
    forget();
    forgetViews(); // nothing of the one before stays in this window
  }
  who = me.user?.id;
  token(me.csrf);
  return me.user && { ...me.user, rights: me.rights, own: me.own ?? undefined };
};
const FOR_ALL: Right[] = ["read", "tasks", "export"];
/** Without `rights` the version before answered: whoever publishes may do all, and everyone takes the files. */
export const may = (user: User, right: Right) => (user.rights ? user.rights.includes(right) : user.mayPublish || FOR_ALL.includes(right));
export const me = async () => keep(await get<Me>("/api/me"));
export const signIn = async (name: string, password: string) =>
  keep(await read<Me>(await send("/api/sign-in", { name, password })));
export const signOut = async () => keep(await read<Me>(await send("/api/sign-out", {})));
export const newPassword = async (old: string, next: string) =>
  keep(await read<Me>(await send("/api/password", { old, new: next })));
