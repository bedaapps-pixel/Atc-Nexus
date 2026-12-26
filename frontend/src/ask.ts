/** The conversations with the assistant, for the frame: they go on while the person opens other pages, and with the panel closed. */
import { useStored } from "hadi-ui";
import { createContext, useEffect, useEffectEvent, useRef, useState } from "react";
import type { Thing } from "./addresses";
import { ask, carryOut, opening, rate, sharedAnswer, stop, talk as read, tellRan, type Closed, type Place, type Ran, type SharedAnswer, type Talked } from "./api/ai";
import { ApiError } from "./api/call";
import { useWhileSeen } from "./hooks";
import { isOpen } from "./place";

const EVERY = 1200;
/** After these the box is closed, and says why. */
const CLOSES: Closed[] = ["off", "month", "day", "no_plan"];

/** What a page can do with the assistant. */
export interface FromPage {
  /** Opens the panel, and asks the question that comes along. */
  ask: (question?: string) => void;
  /** Opens the panel with these words in its box, to be gone on with. What the person has typed there stays. */
  begin: (words: string) => void;
  /** Opens the panel with this conversation, or with an answer that somebody shared. */
  show: (what: { talk: string } | { answer: string }) => void;
  /** It answers. What it changes on a page is read when it is done. */
  busy: boolean;
  /** Changes when an answer comes to a conversation that is not open any more. */
  ended: number;
  /** Changes with every answer, so a list of conversations knows that it is old. */
  turn: string;
  onStop: (e: ApiError) => void;
}
/** Null: this person may not ask. */
export const OpenAsk = createContext<FromPage | null>(null);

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
  /** Over the whole window, with the list of conversations at its side. */
  full: boolean;
  onFull: (full: boolean) => void;
  pointed: Pointed | null;
  /** Opens the panel, about this one. Null: about the page. */
  about: (of: Thing | null, at: string) => void;
  /** Words that a page put in the box. Empty: none, or they are there. */
  begun: string;
  begins: (words: string) => void;
  talk: Talked | null;
  /** Another conversation, or an answer that somebody shared, is on its way. */
  coming: boolean;
  /** In place of a conversation: an answer that somebody shared with this person. */
  shared: SharedAnswer | null;
  show: (what: { talk: string } | { answer: string }) => void;
  /** The name of the conversation that is open was changed. */
  named: (key: string, title: string) => void;
  /** This conversation was removed. */
  gone: (key: string) => void;
  /** Changes with every answer. */
  turn: string;
  /** So many answers came to conversations that were not open any more. */
  ended: number;
  sending: Sending | null;
  busy: boolean;
  /** Answers with more in them. It hangs on the account (own.ts). */
  detailed: boolean;
  onDetailed: (detailed: boolean) => void;
  /** Questions can be spoken. */
  voice: boolean;
  /** Why nobody can ask, in words. */
  closed: string;
  send: (question: string, place: Place | null) => void;
  again: (key: string, place: Place | null) => void;
  stop: () => void;
  /** A new conversation. What is still being answered in the other one goes on. */
  begin: () => void;
  rate: (key: string, good: boolean) => void;
  /** The press under a proposal. It fails with what the server said. */
  press: (key: string, symbol: string, yes: boolean) => Promise<void>;
  /** Asked in this window: what an answer carries out begins by itself only there, and only once: a second time it says no. */
  takeMine: (key: string) => boolean;
  /** The steps of an answer begin on the page, or how far they came. It fails with what the server said. */
  ran: (key: string, symbol: string, how: Ran, steps: number, again: boolean) => Promise<void>;
}

export function useAsk(may: boolean, onStop: (e: ApiError) => void): Asking {
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  const [pointed, setPointed] = useState<Pointed | null>(null);
  const [begun, setBegun] = useState("");
  const [talk, setTalk] = useState<Talked | null>(null);
  const [shared, setShared] = useState<SharedAnswer | null>(null);
  const [coming, setComing] = useState(false);
  const [closed, setClosed] = useState("");
  const [voice, setVoice] = useState(false);
  const [sending, setSending] = useState<Sending | null>(null);
  const [detailed, setDetailed] = useStored("ask.detailed", false);
  /** Goes up when the person turns to another conversation: what was on its way for the one before is not shown over it. */
  const view = useRef(0);
  const shown = may && open;
  const last = talk?.asks.at(-1);
  const answering = isOpen(last);

  const stopped = (e: unknown) => {
    if (!(e instanceof ApiError)) throw e;
    if (CLOSES.includes(e.code as Closed)) setClosed(e.message);
    else onStop(e);
    return e;
  };
  /** Each time the panel is opened: the limit of the month may be another one by now. The conversation of this window stays, and so does an empty one that the person began. */
  const begins = () => {
    opening().then((now) => {
      setClosed(now.words);
      setVoice(now.voice);
      if (view.current === 0) setTalk((before) => before ?? now.talk);
    }, stopped);
  };
  const first = useEffectEvent(begins);
  useEffect(() => { if (shown) first(); }, [shown]);

  /** The same as before stays the same object, so that nothing is drawn anew for it. */
  const isNow = (now: Talked) => setTalk((before) => (before?.key === now.key && JSON.stringify(before) !== JSON.stringify(now) ? now : before));
  const looking = useRef("");
  const look = () => {
    if (!talk || looking.current === talk.key) return; // a slow line is not asked twice at once
    const { key } = talk;
    looking.current = key;
    read(key).then(
      (now) => {
        isNow(now);
        // What it cost can have closed it for the next question.
        if (!isOpen(now.asks.at(-1))) begins();
      },
      (e: unknown) => { if (stopped(e).code === "gone") setTalk((before) => (before?.key === key ? null : before)); },
    ).finally(() => { if (looking.current === key) looking.current = ""; });
  };
  useWhileSeen(look, may && answering ? EVERY : null);

  /** Conversations that the person turned away from while they were answered: what the answer changes, such as My dashboard, is read again when it is there. */
  const [left, setLeft] = useState<string[]>([]);
  const [ended, setEnded] = useState(0);
  const leaves = (key: string) => setLeft((all) => [...all.filter((x) => x !== key), key]);
  const asking = useRef(false);
  useWhileSeen(() => {
    if (asking.current) return;
    asking.current = true;
    const over = (key: string) => { setLeft((all) => all.filter((x) => x !== key)); setEnded((n) => n + 1); };
    void Promise.all(left.map((key) => read(key).then((now) => { if (!isOpen(now.asks.at(-1))) over(key); }, (e: unknown) => { if (stopped(e).code === "gone") over(key); }))).finally(() => { asking.current = false; });
  }, may && left.length ? EVERY : null);

  /** The questions of this window that nobody has turned away from since. */
  const mine = useRef(new Set<string>());
  const turns = () => {
    view.current += 1;
    if (talk && answering) leaves(talk.key);
    mine.current.clear();
    setSending(null);
    setShared(null);
    setComing(false);
    return view.current;
  };
  const carry = (one: Sending, of?: string) => {
    const at = view.current;
    mine.current.add(one.key);
    setSending({ ...one, fault: "" });
    ask(one.key, one.question, one.place, detailed, of).then(
      (now) => { if (at === view.current) { setTalk(now); setSending(null); } else leaves(now.key); },
      (e: unknown) => {
        const said = stopped(e);
        if (at !== view.current) return;
        // A conversation of thirty days ago is gone: the question begins a new one.
        if (said.code === "gone" && of) { setTalk(null); return carry(one); }
        setSending({ ...one, fault: said.message });
      },
    );
  };
  const send = (question: string, place: Place | null) => carry({ key: crypto.randomUUID(), question, place, fault: "" }, talk?.key);
  const show = (what: { talk: string } | { answer: string }) => {
    const key = "talk" in what ? what.talk : what.answer;
    setOpen(true);
    if (talk?.key === key) return; // it stands there already, perhaps with a question on its way
    const at = turns();
    setTalk(null);
    setComing(true);
    const shows = <T,>(coming: Promise<T>, then: (now: T) => void) =>
      coming.then((now) => { if (at === view.current) { then(now); setComing(false); } }, (e: unknown) => {
        const { message } = stopped(e);
        if (at !== view.current) return;
        setComing(false);
        setSending({ key, question: "", place: null, fault: message });
      });
    if ("talk" in what) void shows(read(key), setTalk);
    else void shows(sharedAnswer(key), setShared);
  };
  return {
    open: shown,
    onOpen: (to) => { setOpen(to); if (!to) setFull(false); },
    full: shown && full,
    onFull: setFull,
    pointed,
    about: (of, at) => {
      setPointed((before) => of && { of, at, press: (before?.press ?? 0) + 1 });
      setOpen(true);
    },
    begun,
    begins: (words) => {
      setBegun(words);
      if (!words) return;
      setOpen(true);
      if (shared) { turns(); setTalk(null); } // an answer that a colleague shared has no box under it
    },
    talk,
    coming,
    shared,
    show,
    named: (key, title) => setTalk((before) => (before?.key === key ? { ...before, title } : before)),
    gone: (key) => { if (talk?.key === key) { turns(); setTalk(null); } },
    turn: `${talk?.key} ${talk?.asks.length} ${last?.state} ${ended}`,
    ended,
    sending,
    busy: answering || (!!sending && !sending.fault),
    detailed: detailed === true,
    onDetailed: setDetailed,
    voice,
    closed,
    send,
    // The same press once more when the server did not hear it, else the same question anew.
    again: (key, place) => {
      if (sending?.key === key) return carry(sending, talk?.key);
      const of = talk?.asks.find((x) => x.key === key);
      if (of) send(of.question, place);
    },
    stop: () => { if (last && answering) stop(last.key).then(isNow, stopped); },
    begin: () => { turns(); setTalk(null); },
    rate: (key, good) => void rate(key, good).then(isNow, stopped),
    press: (key, symbol, yes) => carryOut(key, symbol, yes).then(isNow, (e: unknown) => { throw stopped(e); }),
    takeMine: (key) => mine.current.delete(key),
    ran: (key, symbol, how, steps, again) => tellRan(key, symbol, how, steps, again).then(isNow, (e: unknown) => { throw stopped(e); }),
  };
}
