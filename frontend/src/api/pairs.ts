/** Written twice? (T085 to T087; R045, R046): the open MO and the open PCON of one sales line and one product, and what a person decided about each. */
import { ApiError, download, get, read, send } from "./call";
import type { Change } from "./hands";

/** The rows of the two orders in the file: they hold inside one revision only. The order first, then the reservation. */
export type Two = [order: number, reservation: number];
export interface PairRow {
  pair: Two;
  soLine: string;
  product: string;
  /** Their numbers. */
  order: string;
  reservation: string;
  /** How many materials stand in both. 0: they take nothing from each other. */
  same: number;
  /** The Start of whichever starts first. */
  start: string | null;
  decision: "look" | "both" | "off";
  /** `due`: decided, and the figures follow when the plan is worked out again. `fail`: that did not work, so nothing was taken off. */
  work: "" | "due" | "fail";
  /** It was taken off in the plan before. In this one it counts until somebody confirms it (D020). Also when the pair is decided: of a material that was excluded then and is back. */
  again: boolean;
  /** Somebody still has to look at it. */
  look: boolean;
  /** How many lines were reduced. */
  lines: number;
  by: string;
  at: string | null;
  /** Every change is sent with the one that was read. 0: nobody decided yet. */
  version: number;
}
export interface Pairs {
  revision: number;
  toLook: number;
  /** What has to be looked at stands first, and of that what starts first. */
  rows: PairRow[];
}
/** One line of each order, with the same material in the same unit. `keep` and `reduce` are rows of the file. */
export interface Couple {
  code: string;
  uom: string;
  name: string;
  keep: number;
  reduce: number;
  /** What the one that stays asks for, and the one that is reduced. */
  keeps: number;
  has: number;
  /** As much as can still be taken off. */
  most: number;
}
export type Side = "order" | "reservation";
/** So much is needed once and written twice: it is taken off the line `reduce`, and the line `keep` still asks for it. */
export interface Off {
  keep: number;
  reduce: number;
  qty: number;
}
interface Proven {
  proof: string;
  by: string;
  at: string;
}
interface Taken {
  qty: number;
  /** The order it was taken off, and the one that still asks for it. */
  order: string;
  keep: string;
}
/** What was taken off. */
export type TakenOff = Taken & Proven;
interface OfMaterial {
  code: string;
  uom: string;
  name: string;
}
export interface PairDetail extends PairRow {
  starts: Record<Side, string | null>;
  /** The SEC item of each. Empty: it has none. */
  secs: Record<Side, string>;
  /** What could be taken off, by which of the two is reduced. */
  reduces: Record<Side, Couple[]>;
  off: (TakenOff & OfMaterial)[];
  /** Once something is taken off: of each material that both still ask for, how much counts in both all the same. */
  still: (OfMaterial & { qty: number })[];
  /** With `again`: what was approved for the plan before. `put`: what to put in for the same. None: so much of it cannot be taken off any more. */
  before: (Proven & { off: (Taken & OfMaterial)[]; put: { side: Side; off: Off[] } | null }) | null;
}
/** Over the months of the look. None: not known. */
export interface Figures {
  need: number | null;
  buy: number | null;
  advance: number | null;
  /** Of late deliveries without a new date. */
  late: number | null;
  /** At the end of the last month. */
  balance: number | null;
}
export interface PairLook {
  months: number;
  materials: { code: string; uom: string; name: string; before: Figures; after: Figures }[];
  /** Each order for which something changes. */
  orders: Change[];
  /** How many other orders wait now and are ready then, and how many could start later than now or on no day that is known. */
  ready: number;
  worse: number;
}
export const PROOF_MOST = 300;

/** Its addresses all speak of one plan (`ofThePlan` in call.ts). */
const PAIRS = "/api/pairs";
export const pairs = (revision: number) => get<Pairs>(`${PAIRS}?revision=${revision}`);
export const pair = ([order, reservation]: Two, revision: number) => get<PairDetail>(`${PAIRS}/${order}/${reservation}?revision=${revision}`);
const post = async <T>(what: string, body: object) => read<T>(await send(`${PAIRS}/${what}`, body));
export const look = (revision: number, two: Two, off: Off[]) => post<PairLook>("look", { revision, pair: two, off });
interface Decided {
  revision: number;
  pair: Two;
  version: number;
}
/** Each answers with the pair as it stands then. */
export const approve = (of: Decided, off: Off[], proof: string) => post<PairDetail>("approve", { ...of, off, proof });
export const both = (of: Decided) => post<PairDetail>("both", of);
export const undo = (of: Decided) => post<PairDetail>("undo", of);
/** After a refusal with `changed`: the pair as it is now. */
export const pairThere = (e: ApiError): PairDetail | undefined => (e.code === "changed" ? (e.body as { pair?: PairDetail }).pair : undefined);
/** `text`: only those that say it in their sales line, product or one of their numbers. */
export const pairsExcel = (revision: number, text: string) => download(`${PAIRS}.xlsx`, { revision, text }, "Nexus Written Twice.xlsx");
