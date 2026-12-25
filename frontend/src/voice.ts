/** Speech into words and back. Nexus itself hears nothing and keeps nothing: the browser turns the sound into words, at
 *  its maker, and the words land in the box, where the person reads them before they are sent. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { NOT_HEARD } from "./words/voice";

export type Tongue = "ar-EG" | "en-US";
export type NotHeard = keyof typeof NOT_HEARD;

interface Heard {
  isFinal: boolean;
  0: { transcript: string };
}
/** What of the browser's own recognition is used here. TypeScript does not know it. */
export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<Heard> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
interface Browser {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
}
interface Brands {
  userAgentData?: { brands: { brand: string }[] };
}

/** Only where it is known that the sound goes to Google (Chrome) or to Apple (Safari, and every browser on an iPhone):
 *  those are the two that the owner agreed to. Others send it somewhere else, or do not say where. */
export function recognition(): (new () => Recognition) | null {
  const { SpeechRecognition, webkitSpeechRecognition } = window as unknown as Browser;
  const brands = (navigator as unknown as Brands).userAgentData?.brands.map((x) => x.brand) ?? [];
  const known = navigator.vendor.startsWith("Apple") || brands.includes("Google Chrome");
  return (known && (SpeechRecognition ?? webkitSpeechRecognition)) || null;
}

const tidy = (said: string) => said.replace(/\s+/g, " ").trim();

/** `sure`: what stays. `maybe`: what may still become another word. Chrome on Android says each piece again with all
 *  that was before it, so a piece that begins with the last one takes its place. */
export function wordsOf(results: ArrayLike<Heard>): { sure: string; maybe: string } {
  const pieces: string[] = [];
  let maybe = "";
  for (const x of Array.from(results)) {
    const said = tidy(x[0].transcript);
    if (!x.isFinal) maybe = tidy(`${maybe} ${said}`);
    else if (said) {
      const last = pieces.at(-1);
      if (last !== undefined && `${said} `.startsWith(`${last} `)) pieces.pop();
      pieces.push(said);
    }
  }
  return { sure: pieces.join(" "), maybe };
}

const WHY: Record<string, NotHeard> = {
  "not-allowed": "allowed",
  "service-not-allowed": "allowed",
  "no-speech": "nothing",
  "audio-capture": "microphone",
  network: "away",
};

export interface Listening {
  on: boolean;
  /** Somebody speaks at this moment. */
  speaking: boolean;
  sure: string;
  maybe: string;
  why: NotHeard | null;
  /** `goesOn`: what was heard so far stays, as when only the language changes. */
  begin: (tongue: Tongue, goesOn?: boolean) => void;
  /** No more is heard, and what was heard is handed over. */
  finish: () => void;
  /** Nothing of it stays. */
  drop: () => void;
}

export function useListening(onWords: (words: string) => void): Listening {
  const [on, setOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [heard, setHeard] = useState({ sure: "", maybe: "" });
  const [why, setWhy] = useState<NotHeard | null>(null);
  const running = useRef<Recognition | null>(null);

  const drop = useCallback(() => {
    const it = running.current;
    running.current = null; // so that nothing it still says is taken
    it?.abort();
    setOn(false);
    setSpeaking(false);
  }, []);
  // The microphone never stays open behind a panel that was closed, or a page that nobody sees.
  useEffect(() => {
    const hidden = () => { if (document.hidden) drop(); };
    document.addEventListener("visibilitychange", hidden);
    return () => { document.removeEventListener("visibilitychange", hidden); drop(); };
  }, [drop]);

  const begin = (tongue: Tongue, goesOn = false) => {
    const Made = recognition();
    if (!Made) return;
    drop();
    const it = new Made();
    const before = goesOn ? tidy(`${heard.sure} ${heard.maybe}`) : "";
    let last = { sure: before, maybe: "" };
    let failed: NotHeard | null = null;
    const mine = () => running.current === it;
    Object.assign(it, { lang: tongue, continuous: true, interimResults: true });
    it.onresult = (e) => {
      if (!mine()) return;
      const { sure, maybe } = wordsOf(e.results);
      setHeard((last = { sure: tidy(`${before} ${sure}`), maybe }));
    };
    it.onspeechstart = () => { if (mine()) setSpeaking(true); };
    it.onspeechend = () => { if (mine()) setSpeaking(false); };
    it.onerror = (e) => { failed = WHY[e.error] ?? "other"; };
    it.onend = () => {
      if (!mine()) return;
      running.current = null;
      setOn(false);
      setSpeaking(false);
      const words = tidy(`${last.sure} ${last.maybe}`);
      if (words) onWords(words);
      else setWhy(failed ?? "nothing");
    };
    running.current = it;
    setHeard(last);
    setWhy(null);
    try {
      it.start();
      setOn(true);
    } catch {
      running.current = null;
      setWhy("other");
    }
  };
  return { on, speaking, ...heard, why, begin, drop, finish: () => running.current?.stop() };
}

// ------------------------------------------------------------------ an answer aloud

const ARABIC = /[\u0600-\u06ff]/;
/** An answer without the signs of its text: a name without its address, no stars, no dashes before a line. */
export const spoken = (markdown: string): string[] =>
  markdown
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1")
    .replace(/[\u2066-\u2069*`]/g, "")
    .split("\n")
    .map((line) => tidy(line.replace(/^\s*(?:[-•]|#+)\s+/, "")))
    .filter(Boolean);

/** Only a voice that is on the device: one of the browser's maker would send the answer away, with its names. */
export function voiceFor(text: string, voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const tongue = ARABIC.test(text) ? "ar" : "en";
  const fits = voices.filter((v) => v.localService && v.lang.toLowerCase().startsWith(tongue));
  return fits.find((v) => /^(ar.eg|en.us)$/i.test(v.lang)) ?? fits[0] ?? null;
}

/** The voices of the device. Some browsers name them only a moment later. */
export function useVoices(): SpeechSynthesisVoice[] {
  const there = "speechSynthesis" in window;
  const [voices, setVoices] = useState(() => (there ? speechSynthesis.getVoices() : []));
  useEffect(() => {
    if (!there) return;
    const now = () => setVoices(speechSynthesis.getVoices());
    now();
    speechSynthesis.addEventListener("voiceschanged", now);
    return () => speechSynthesis.removeEventListener("voiceschanged", now);
  }, [there]);
  return voices;
}
