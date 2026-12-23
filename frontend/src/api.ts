/** Everything that is asked of the server, in one place. */

export type Condition = "short" | "risk" | "check" | "enough";
export type ActionKind = "check" | "confirm" | "advance" | "buy" | "hold";
export interface Action {
  kind: ActionKind;
  qty: number | null;
}
export interface User {
  name: string;
  fullName: string;
  mustChange: boolean;
  mayPublish: boolean;
}
export interface Me {
  csrf: string;
  user: User | null;
}
export interface MaterialRow {
  n: number;
  code: string;
  uom: string;
  name: string;
  category: string;
  fault: string;
  conditions: Condition[];
  actions: Action[];
  shortFrom: string | null;
  waiting: number;
  onHand: number | null;
  held: number | null;
  opening: number | null;
  balances: (number | null)[];
}
export interface Materials {
  revision: number;
  cutoff: string;
  publishedAt: string;
  months: string[];
  rows: MaterialRow[];
}
export interface MonthLine {
  first: string;
  opening: number | null;
  demand: number;
  backlog: number;
  dated: number;
  credit: number;
  closing: number | null;
  gap: number | null;
  next_month: number;
}
export type LineStatus = "data" | "short" | "late" | "covered" | "ready";
export interface NeedLine {
  n: number;
  order: string;
  state: string;
  start: string;
  sec: string;
  secFrom: "direct" | "sales_line" | "ambiguous" | "unassigned";
  group: string;
  product: string;
  qty: number;
  fromStock: number;
  fromOverdue: number;
  fromDated: number;
  late: number;
  uncovered: number;
  status: LineStatus;
  reason: string;
  lastUsable: string | null;
}
export interface ReceiptLine {
  n: number;
  ref: string;
  po: string;
  supplier: string;
  origin: "local" | "import" | "unknown";
  scheduled: string | null;
  usable: string | null;
  overdue: boolean;
  daysOverdue: number | null;
  counted: boolean;
  whyNot: string;
  status: string;
  qty: number | null;
  spare: number | null;
  serves: number;
  used: number;
  late: number;
  askFor: string | null;
}
export interface MaterialDetail extends Omit<MaterialRow, "balances"> {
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
  receipts: number;
  overdue: number;
  conditions: Conditions;
  findings: Record<string, number>;
  against: {
    cutoff: string;
    conditions: Conditions;
    newlyShort: number;
    noLongerShort: number;
    newMaterials: number;
    goneMaterials: number;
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
  inUse: boolean;
  problems: string[];
  summary: Summary;
  files: { role: string; name: string; rows: number | null; kept: boolean }[];
}
export interface Data {
  revision: number;
  today: string;
  upload: Batch | null;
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
    readonly status: number,
  ) {
    super(message);
  }
}

let csrf = "";
const NO_ANSWER = "Nexus does not answer. Check the connection, then try again.";

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(url, { credentials: "same-origin", ...init });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError("offline", NO_ANSWER, 0);
  }
  if (r.ok) return r;
  const body: { code?: string; message?: string } = await r.json().catch(() => ({}));
  throw new ApiError(body.code ?? "offline", body.message ?? NO_ANSWER, r.status);
}

export async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  return (await call(url, { signal })).json();
}

async function send(url: string, body: FormData | object): Promise<Response> {
  const form = body instanceof FormData;
  return call(url, {
    method: "POST",
    headers: { "X-CSRFToken": csrf, ...(form ? {} : { "Content-Type": "application/json" }) },
    body: form ? body : JSON.stringify(body),
  });
}

const keep = (me: Me) => {
  csrf = me.csrf;
  return me.user;
};
export const me = async () => keep(await get<Me>("/api/me"));
export const signIn = async (name: string, password: string) =>
  keep(await (await send("/api/sign-in", { name, password })).json());
export const signOut = async () => keep(await (await send("/api/sign-out", {})).json());
export const newPassword = async (old: string, next: string) =>
  keep(await (await send("/api/password", { old, new: next })).json());

export async function upload(files: File[], cutoff: string): Promise<void> {
  const form = new FormData();
  form.set("cutoff", cutoff);
  for (const f of files) form.append("files", f);
  await send("/api/uploads", form);
}
export const publish = (id: number, revision: number) => send(`/api/uploads/${id}/publish`, { revision });
export const withdraw = (id: number) => send(`/api/uploads/${id}/withdraw`, {});
export const publishAgain = (id: number, revision: number) => send(`/api/plans/${id}/use`, { revision });

export async function materialsExcel(revision: number, months: number, rows: number[], shown: string): Promise<void> {
  const r = await send("/api/materials.xlsx", { revision, months, rows, shown });
  const name = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "Nexus materials.xlsx";
  const url = URL.createObjectURL(await r.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
