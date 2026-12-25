/** The conversation with the assistant, for the frame: it goes on while the person opens other pages, and with its panel closed. */
import { createContext, useEffect, useEffectEvent, useRef, useState } from "react";
import type { Thing } from "./addresses";
import { isOpen } from "./ai";
import { ask, carryOut, opening, rate, stop, talk as read, type Closed, type Place, type Talked } from "./api/ai";
import { ApiError } from "./api/call";
import { useWhileSeen } from "./hooks";

const EVERY = 1200;
/** After these the box is closed, and says why. */
const CLOSES: Closed[] = ["off", "month", "day", "no_plan"];

/** Opens the panel from inside a page, and asks the question that comes along. Null: this person may not ask. */
export const OpenAsk = createContext<((question?: string) => void) | null>(null);

/** A question that the server has not taken yet, or did not take. */
export interface Sending {
  key: string;
  question: string;
  place: Place | null;
  /** Empty: it is on its way. */
  fault: string;
}
/** What the person pointed at on a page: `at` is the address of that page, and `press` tells two presses apart. */
export interface Pointed {
  of: Thing;
  at: string;
  press: number;
}
export interface Asking {
  open: boolean;
  onOpen: (open: boolean) => void;
  pointed: Pointed | null;
  /** Opens the panel, about this one. Null: about the page. */
  about: (of: Thing | null, at: string) => void;
  talk: Talked | null;
  sending: Sending | null;
  busy: boolean;
  /** Questions can be spoken. */
  voice: boolean;
  /** Why nobody can ask, in words. */
  closed: string;
  send: (question: string, place: Place | null) => void;
  again: (key: string, place: Place | null) => void;
  stop: () => void;
  begin: () => void;
  rate: (key: string, good: boolean) => void;
  /** The press under a proposal. It fails with what the server said. */
  press: (key: string, symbol: string, yes: boolean) => Promise<void>;
}

export function useAsk(may: boolean, onStop: (e: ApiError) => void): Asking {
  const [open, setOpen] = useState(false);
  const [pointed, setPointed] = useState<Pointed | null>(null);
  const [talk, setTalk] = useState<Talked | null>(null);
  const [closed, setClosed] = useState("");
  const [voice, setVoice] = useState(false);
  const [sending, setSending] = useState<Sending | null>(null);
  const shown = may && open;
  const last = talk?.asks.at(-1);
  const answering = isOpen(last);

  const stopped = (e: unknown) => {
    if (!(e instanceof ApiError)) throw e;
    if (CLOSES.includes(e.code as Closed)) setClosed(e.message);
    else onStop(e);
    return e;
  };
  /** Each time the panel is opened: the limit of the month may be another one by now. The conversation of this window stays. */
  const begins = () => {
    opening().then((now) => {
      setClosed(now.words);
      setVoice(now.voice);
      setTalk((before) => before ?? now.talk);
    }, stopped);
  };
  const first = useEffectEvent(begins);
  useEffect(() => { if (shown) first(); }, [shown]);

  /** The same as before stays the same object, so that nothing is drawn anew for it. */
  const isNow = (now: Talked) => setTalk((before) => (before?.key === now.key && JSON.stringify(before) !== JSON.stringify(now) ? now : before));
  const looking = useRef(false);
  const look = () => {
    if (!talk || looking.current) return; // a slow line is not asked twice at once
    looking.current = true;
    read(talk.key).then(
      (now) => {
        isNow(now);
        // What it cost can have closed it for the next question.
        if (!isOpen(now.asks.at(-1))) begins();
      },
      (e: unknown) => { if (stopped(e).code === "gone") setTalk(null); },
    ).finally(() => { looking.current = false; });
  };
  useWhileSeen(look, may && answering ? EVERY : null);

  const carry = (one: Sending, of?: string) => {
    setSending({ ...one, fault: "" });
    ask(one.key, one.question, one.place, of).then(
      (now) => { setTalk(now); setSending(null); },
      (e: unknown) => {
        const said = stopped(e);
        // A conversation of thirty days ago is gone: the question begins a new one.
        if (said.code === "gone" && of) { setTalk(null); return carry(one); }
        setSending({ ...one, fault: said.message });
      },
    );
  };
  const send = (question: string, place: Place | null) => carry({ key: crypto.randomUUID(), question, place, fault: "" }, talk?.key);
  return {
    open: shown,
    onOpen: setOpen,
    pointed,
    about: (of, at) => {
      setPointed((before) => of && { of, at, press: (before?.press ?? 0) + 1 });
      setOpen(true);
    },
    talk,
    sending,
    busy: answering || (!!sending && !sending.fault),
    voice,
    closed,
    send,
    // The same press once more when the server did not hear it, else the same question anew.
    again: (key, place) => {
      if (sending?.key === key) return carry(sending, talk?.key);
      const of = talk?.asks.find((x) => x.key === key);
      if (of) send(of.question, place);
    },
    stop: () => { if (last && answering) stop(last.key).then(setTalk, stopped); },
    // What is still being answered would hold the next question back, with no button left to stop it.
    begin: () => {
      if (last && answering) stop(last.key).catch(stopped);
      setTalk(null);
      setSending(null);
    },
    rate: (key, good) => void rate(key, good).then(isNow, stopped),
    press: (key, symbol, yes) => carryOut(key, symbol, yes).then(isNow, (e: unknown) => { throw stopped(e); }),
  };
}
