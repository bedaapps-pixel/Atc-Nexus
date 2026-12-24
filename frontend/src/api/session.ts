/** Who is signed in. */
import { forget, get, read, send, token } from "./call";

export interface User {
  fullName: string;
  mustChange: boolean;
  mayPublish: boolean;
}
export interface Me {
  csrf: string;
  user: User | null;
}
const keep = (me: Me) => {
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
