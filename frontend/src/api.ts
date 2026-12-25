/** Everything that is asked of the server, in one place. */

export type Condition = "short" | "risk" | "wait" | "check" | "enough";
export type ActionKind = "check" | "confirm" | "advance" | "buy" | "hold";
export interface Action {
  kind: ActionKind;
  qty: number | null;
}
export interface User {
  fullName: string;
  mustChange: boolean;
  mayPublish: boolean;
}
export interface Me {
  csrf: string;
  user: User | null;
}
/** What the list and the details both say of a material. */
export interface MaterialHead {
  n: number;
  code: string;
  uom: string;
  name: string;
  conditions: Condition[];
  actions: Action[];
  shortFrom: string | null;
  /** None: no line that asks for it can be read. */
  waiting: number | null;
  opening: number | null;
}
export interface MaterialRow extends MaterialHead {
  category: string;
  balances: (number | null)[];
  /** Month by month: not below zero, but only if a late delivery without a new date still comes. */
  hangs: boolean[];
}
/** What a material is called from one plan to the next. Its number `n` holds only inside one revision (p23). */
export const keyOf = (m: { code: string; uom: string }) => `${m.code}|${m.uom}`;
export interface Materials {
  revision: number;
  months: string[];
  rows: MaterialRow[];
}
export interface MonthLine {
  first: string;
  opening: number | null;
  demand: number | null;
  backlog: number;
  incoming: number | null;
  dated: number | null;
  credit: number | null;
  nextMonth: number | null;
  /** What its own orders still miss at the end of the month. */
  gap: number | null;
  closing: number | null;
  hangs: boolean;
}
export type LineStatus = "data" | "short" | "late" | "covered" | "ready";
export interface NeedLine {
  n: number;
  order: string;
  start: string;
  sec: string;
  product: string;
  qty: number;
  /** None: the material has a fault, so nothing was given out. */
  fromStock: number | null;
  fromOverdue: number | null;
  fromDated: number | null;
  uncovered: number | null;
  /** What is missing on the day it starts. None: also when that day was before the files. */
  gapAtStart: number | null;
  status: LineStatus;
  reason: string;
  lastUsable: string | null;
}
export interface ReceiptLine {
  n: number;
  ref: string;
  po: string;
  supplier: string;
  scheduled: string | null;
  usable: string | null;
  overdue: boolean;
  daysOverdue: number | null;
  counted: boolean;
  whyNot: string;
  qty: number | null;
  uom: string;
  spare: number | null;
  serves: number;
  used: number;
  late: number;
  /** The start of the first order it comes too late for. */
  lateFor: string | null;
  /** The day to ask the supplier for. None: that day has passed. */
  askFor: string | null;
}
export interface MaterialDetail extends MaterialHead {
  fault: string;
  onHand: number | null;
  held: number | null;
  unread: number;
  control: number | null;
  received: number;
  lowest: number | null;
  disputed: boolean;
  months: MonthLine[];
  needs: NeedLine[];
  laterNeeds: number;
  receipts: ReceiptLine[];
}
export type Conditions = Record<Condition, number>;
export interface Summary {
  orders: number;
  materials: number;
  conditions: Conditions;
  findings: Record<string, number>;
  against: {
    cutoff: string;
    conditions: Conditions;
    newlyShort: number;
    noLongerShort: number;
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
}
export interface Finding {
  n: number;
  role: string;
  row: number | null;
  ref: string;
  code: string;
  detail: string;
}

/** An answer that is not the one that was asked for. `code` decides what the page does, `message` is for the person. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

let csrf = "";
const NO_ANSWER = "Nexus does not answer. Check the connection, then try again.";
const TOO_OFTEN = "Too many requests came from your network at once. Wait a minute, then try again.";

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(url, { credentials: "same-origin", ...init });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError("offline", NO_ANSWER);
  }
  if (r.ok) return r;
  // The proxy in front says this without words of its own (compose.traefik.yaml).
  if (r.status === 429 && !r.headers.get("Content-Type")?.startsWith("application/json")) throw new ApiError("busy", TOO_OFTEN);
  const body: { code?: string; message?: string } = await r.json().catch(() => ({}));
  throw new ApiError(body.code ?? "offline", body.message ?? NO_ANSWER);
}

/** Something between here and Nexus can answer in its place, with a page of its own. */
const read = <T>(r: Response): Promise<T> => r.json().catch(() => Promise.reject(new ApiError("offline", NO_ANSWER)));

export async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  return read(await call(url, { signal }));
}

async function send(url: string, body: FormData | object): Promise<Response> {
  const form = body instanceof FormData;
  return call(url, {
    method: "POST",
    headers: { "X-CSRFToken": csrf, ...(form ? {} : { "Content-Type": "application/json" }) },
    body: form ? body : JSON.stringify(body),
  });
}

let kept = new Map<string, Promise<Materials>>();
/** The materials of one plan and period never change, so they are fetched once. A new plan takes the place of the old. */
export function materials(revision: number, months: number): Promise<Materials> {
  const url = `/api/materials?months=${months}&revision=${revision}`;
  const found = kept.get(url) ?? get<Materials>(url);
  if (!kept.has(url)) {
    kept = new Map([...kept].filter(([k]) => k.endsWith(`&revision=${revision}`)));
    kept.set(url, found);
    found.catch(() => kept.delete(url));
  }
  return found;
}

/** Nothing of the plan stays in this window after a sign-out. */
export const forget = () => kept.clear();
const keep = (me: Me) => {
  if (!me.user) forget();
  csrf = me.csrf;
  return me.user;
};
export const me = async () => keep(await get<Me>("/api/me"));
export const signIn = async (name: string, password: string) =>
  keep(await read<Me>(await send("/api/sign-in", { name, password })));
export const signOut = async () => keep(await read<Me>(await send("/api/sign-out", {})));
export const newPassword = async (old: string, next: string) =>
  keep(await read<Me>(await send("/api/password", { old, new: next })));

/** A browser does not send a file that was saved again after it was chosen, and says no more than that it failed. */
export const canBeRead = (f: File) => f.slice(0, 1).arrayBuffer().then(() => true, () => false);

export async function upload(files: File[], cutoff: string): Promise<void> {
  for (const f of files) {
    if (!(await canBeRead(f))) throw new ApiError("changed", `${f.name} was saved again after you chose it. Choose it once more.`);
  }
  const form = new FormData();
  form.set("cutoff", cutoff);
  for (const f of files) form.append("files", f);
  await send("/api/uploads", form);
}
const changed = async (url: string, revision: number) => (await read<{ revision: number }>(await send(url, { revision }))).revision;
export const publish = (id: number, revision: number) => changed(`/api/uploads/${id}/publish`, revision);
export const withdraw = (id: number) => send(`/api/uploads/${id}/withdraw`, {});
export const publishAgain = (id: number, revision: number) => changed(`/api/plans/${id}/use`, revision);

export async function materialsExcel(revision: number, months: number, rows: number[], shown: string): Promise<void> {
  const r = await send("/api/materials.xlsx", { revision, months, rows, shown });
  const name = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "Nexus materials.xlsx";
  const url = URL.createObjectURL(await r.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
