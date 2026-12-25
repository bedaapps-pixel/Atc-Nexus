/** What would change if material changed hands (T065; C35, A43). Everything here is advice: nothing is moved. */
import { get, query } from "./call";
import type { Cause, Kind, State } from "./orders";

/** One thing an order waits for. */
export interface WaitsFor {
  kind: Kind;
  /** What is wrong in the files, with `check` and `start`. Else empty. */
  cause: Cause | "line_unread" | "";
  /** Where no material is: the order at which it stands. */
  about: string;
  material: string;
  name: string;
  uom: string;
  /** None: with `check` and `start`. */
  qty: number | null;
}
export interface Stand {
  status: State;
  /** The day it can start. None: nobody can promise one. */
  ready: string | null;
  lateDays: number | null;
  /** What holds it most first. Empty: nothing does. */
  held: WaitsFor[];
}
export interface Change {
  /** Its row: it holds inside one revision only. */
  n: number;
  ref: string;
  /** Its SEC item. Empty: it has none. */
  sec: string;
  start: string | null;
  before: Stand;
  after: Stand;
}
/** Who has a material from stock and waits for something else. */
export interface Giver {
  n: number;
  ref: string;
  sec: string;
  start: string | null;
  holds: number;
  /** As much of it as the other order lacks. */
  could: number;
}
export interface Take {
  /** The order that asks for it: this one, or one that makes a part for it. */
  n: number;
  ref: string;
  sec: string;
  code: string;
  uom: string;
  name: string;
  /** What it does not have from stock. */
  lacks: number;
  /** Who has all that is missing first, then who starts last. */
  givers: Giver[];
}
export interface LetGo {
  revision: number;
  order: Change;
  /** What it and the orders of its parts have from stock. */
  holds: { code: string; uom: string; name: string; qty: number; excluded: boolean }[];
  /** Those that could start if it let all of that go. */
  starts: Change[];
  /** Every other one that would then wait for something else than now. */
  others: Change[];
  takes: Take[];
}
export interface Move {
  revision: number;
  code: string;
  uom: string;
  name: string;
  qty: number;
  receiver: Change;
  giver: Change;
  others: Change[];
}

export const letGo = (n: number, revision: number) => get<LetGo>(`/api/orders/${n}/let-go?revision=${revision}`);
/** What becomes of everyone when order `n` gets it from `giver`. Without a quantity: as much as can change hands. */
export const move = (n: number, giver: number, of: { code: string; uom: string }, qty: string, revision: number) =>
  get<Move>(`/api/orders/${n}/from/${giver}?${query({ material: `${of.code}|${of.uom}`, qty, revision })}`);
