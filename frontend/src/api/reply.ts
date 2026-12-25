/** The reply of a supplier: sent in, read by the AI, held against its own words by Nexus, and kept by a person. */
import { get, query, read, send } from "./call";

export interface FoundLine {
  /** Its place among all that was read: some can be left out here, because their material is excluded by now. */
  n: number;
  /** `PO|material|unit`. */
  delivery: string;
  po: string;
  transfer: string;
  code: string;
  uom: string;
  name: string;
  /** All that is open of it, and the day in the files. */
  open: number;
  due: string;
  /** Which of the `pieces` say it, counted from 1. */
  sentences: number[];
  says: "arrives" | "leaves" | "later" | "never";
  /** Null: the words do not hold it, so a person fills it in. */
  qty: number | null;
  day: string | null;
  /** The two days that figures such as 3/2 can mean. Then `day` is null, and a person says which. Else empty. */
  either: string[];
  doubt: "" | "day" | "two" | "quantity" | "delivery";
  /** As it was kept. Left out: it was not. */
  kept?: { qty: number; day: string };
}
export interface Reply {
  key: string;
  /** The key of a supplier, as in Procurement. */
  supplier: string;
  by: string;
  at: string;
  /** The name of the file. Empty: it was pasted. */
  source: string;
  /** What of the file could not be read, such as an attachment. */
  leftOut: string[];
  /** Older mails under the reply were left out. */
  older: boolean;
  /** What they wrote, sentence by sentence. */
  pieces: string[];
  state: "waiting" | "working" | "done" | "failed";
  why: string;
  found: FoundLine[];
  kept: { by: string; at: string } | null;
}
/** A line as the person has it now: `n` is that of `found`. */
export interface Row {
  n: number;
  qty: number;
  day: string;
}
export interface Effect {
  revision: number;
  /** So many lines were counted. Of a kept reply only those that still stand: not taken back, and not in the files yet. */
  rows: number;
  /** The orders that have no day to start now and would get one. */
  gets: { n: number; ref: string; sec: string; product: string; start: string; ready: string; onTime: boolean; waited: string[] }[];
  /** Those that would still wait, and those whose day would be another one. */
  still: number;
  earlier: number;
  later: number;
}
export interface PromisedDay {
  id: number;
  delivery: string;
  uom: string;
  qty: number;
  day: string;
  words: string;
  by: string;
  at: string;
  /** Its day has come, and the files do not have it. */
  passed: boolean;
  /** The days of an earlier promise that stand again when this one is taken back. */
  again: string[];
}
export interface Promises {
  promises: PromisedDay[];
  replies: { key: string; by: string; at: string; state: Reply["state"]; kept: boolean }[];
}

export function sendReply(key: string, supplier: string, of: string | File): Promise<Reply> {
  const form = new FormData();
  form.set("key", key);
  form.set("supplier", supplier);
  form.set(typeof of === "string" ? "text" : "file", of);
  return send("/api/replies", form).then(read<Reply>);
}
export const reply = (key: string) => get<Reply>(`/api/replies/${encodeURIComponent(key)}`);
export const effectOf = (key: string, revision: number, rows: Row[]) => send(`/api/replies/${encodeURIComponent(key)}/effect`, { revision, rows }).then(read<Effect>);
export const keepRows = (key: string, revision: number, rows: Row[]) => send(`/api/replies/${encodeURIComponent(key)}/keep`, { revision, rows }).then(read<Reply>);
export const promises = (supplier: string) => get<Promises>(`/api/promises?${query({ supplier })}`);
export const takeBack = (id: number) => send("/api/promises/back", { id }).then(read<{ id: number }>);
