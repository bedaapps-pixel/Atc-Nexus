/** The plans, the upload that waits, and what was found in the files. */
import { ApiError, read, send } from "./call";
import type { Condition } from "./materials";

export type Conditions = Record<Exclude<Condition, "excluded">, number>;
export interface Summary {
  orders: number;
  materials: number;
  conditions: Conditions;
  /** How many materials are excluded. Left out: none. */
  excluded?: number;
  findings: Record<string, number>;
  against: {
    cutoff: string;
    conditions: Conditions;
    newlyShort: number;
    noLongerShort: number;
    /** The month that both plans are read up to for these two, where the files are of a later month. */
    upTo?: string | null;
  } | null;
}
export interface Batch {
  id: number;
  state: "waiting" | "working" | "refused" | "failed" | "ready" | "published";
  cutoff: string;
  uploadedBy: string;
  uploadedAt: string;
  publishedBy: string | null;
  publishedAt: string | null;
  /** Until when a preview waits to be published. */
  until: string | null;
  inUse: boolean;
  problems: string[];
  summary: Summary;
  /**
   * Of the upload that waits: whether the person uploaded it. A preview belongs to them (p5): the others hear whose files
   * wait and until when, `summary` is empty then, and they cannot publish or drop it. Left out: the version before this
   * one answered, and it knew no such thing.
   */
  mine?: boolean;
  /** Only of the upload that waits. */
  files?: { role: string; name: string; rows: number | null; kept: boolean }[];
  /** Its day is earlier than that of the plan in use: why it cannot be published, and what to do. */
  tooOld?: string | null;
}
export interface Data {
  revision: number;
  today: string;
  /** Days after which the files are old. */
  staleAfter: number;
  defaultMonths: number;
  upload: Batch | null;
  /** The day of the plan that was left for an earlier one, when its classification is another than the one in use. */
  otherClassification?: string | null;
  published: Batch[];
  working: boolean;
  /** Which writing of the plan in use the pages read: it grows when the plan is judged again, and the revision stays. */
  written: number;
  /**
   * Whether it was judged with the list of excluded materials as it is now. `never`: that could not be done.
   * `due`: it is worked out again, after something written twice was taken off or given back.
   */
  judging: "ready" | "pending" | "never" | "due";
  /** The state of that list with which it was judged. Left out: the version before this one answered. */
  judgedWith?: number;
  /** How many materials of the plan in use are excluded. */
  excluded: number;
  /** How many deductions are in its figures: needs that were written twice (R046). Left out: none. */
  takenOff?: number;
}
export interface Finding {
  n: number;
  role: string;
  row: number | null;
  ref: string;
  code: string;
  detail: string;
  /** It is about an excluded material: it stands there, and nobody has to do anything. */
  excluded: boolean;
}

/** A browser does not send a file that was saved again after it was chosen, and says no more than that it failed. */
export const canBeRead = (f: File) => f.slice(0, 1).arrayBuffer().then(() => true, () => false);

/** `instead`: the upload that the page shows, whose place these files take. */
export async function upload(files: File[], cutoff: string, instead?: number): Promise<void> {
  for (const f of files) {
    if (!(await canBeRead(f))) throw new ApiError("changed", `${f.name} was saved again after you chose it. Choose it once more.`);
  }
  const form = new FormData();
  form.set("cutoff", cutoff);
  form.set("instead", String(instead ?? ""));
  for (const f of files) form.append("files", f);
  await send("/api/uploads", form);
}
const changed = async (url: string, revision: number) => (await read<{ revision: number }>(await send(url, { revision }))).revision;
export const publish = (id: number, revision: number) => changed(`/api/uploads/${id}/publish`, revision);
export const withdraw = (id: number) => send(`/api/uploads/${id}/withdraw`, {});
export const publishAgain = (id: number, revision: number) => changed(`/api/plans/${id}/use`, revision);
