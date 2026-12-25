/** Errors of Nexus itself: the list for a Super Admin, and what a page says when it broke. */
import { get, read, send } from "./call";

export interface Fault {
  id: number;
  /** What the person was told: “E-12”. */
  number: string;
  /** Where in the program. */
  place: string;
  kind: string;
  /** Of Nexus. */
  version: string;
  first: string;
  last: string;
  count: number;
  /** Nobody looked at it, or it happened again since. */
  new: boolean;
  seenAt: string | null;
  seenBy: string | null;
}
export interface Faults {
  rows: Fault[];
  new: number;
}
export const faults = () => get<Faults>("/api/faults");
export const looked = async ({ id, count }: Fault) => read<Faults>(await send(`/api/faults/${id}/seen`, { count }));

const PLACE = /([\w.-]+\.(?:js|tsx?))(?:\?[^:)\s]*)?:(\d+):(\d+)/;
/** Tells that a page broke: which one, the name of the fault, and where. Never what it says, which can hold what was typed. Null: no number, such as before anybody signed in. */
export async function broke(page: string, fault: unknown): Promise<string | null> {
  const { name, stack } = fault instanceof Error ? fault : { name: "Error", stack: "" };
  const at = PLACE.exec(stack ?? "");
  try {
    return (await read<{ number: string | null }>(await send("/api/faults", { page, kind: name, at: at ? at.slice(1).join(":") : "" }))).number;
  } catch {
    return null;
  }
}
