/** Who is signed in. */
import { forget, get, read, send, token } from "./call";

export interface User {
  /** Not said by the version before, which may answer for a moment at a release. */
  id?: number;
  fullName: string;
  mustChange: boolean;
  mayPublish: boolean;
}
export interface Me {
  csrf: string;
  user: User | null;
}
let who: number | undefined;
/** Who is signed in here, by number. */
export const person = () => who;
const keep = (me: Me) => {
  who = me.user?.id;
  if (!me.user) forget();
  token(me.csrf);
  return me.user;
};
export const me = async () => keep(await get<Me>("/api/me"));
export const signIn = async (name: string, password: string) =>
  keep(await read<Me>(await send("/api/sign-in", { name, password })));
export const signOut = async () => keep(await read<Me>(await send("/api/sign-out", {})));
export const newPassword = async (old: string, next: string) =>
  keep(await read<Me>(await send("/api/password", { old, new: next })));
