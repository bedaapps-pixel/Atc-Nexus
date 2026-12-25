/** The microphone in the box of the assistant, and an answer read aloud (docs/ai.md). Both are there once a Super Admin has opened speaking. */
import { Mic, Square, Volume2, X } from "lucide-react";
import { Button, IconButton, Segmented, useStored } from "hadi-ui";
import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { recognition, spoken, useListening, useVoices, voiceFor, type Listening, type Tongue } from "./voice";
import { NOT_HEARD, VOICE } from "./words/voice";

const TONGUES: { value: Tongue; label: string }[] = [{ value: "ar-EG", label: "العربية" }, { value: "en-US", label: "English" }];

/** The box belongs to the library and has no place for a button of ours yet, so one is made for it before “Send”. */
function usePlaces(): { box: HTMLElement | null; panel: HTMLElement | null; foot: HTMLElement | null } {
  const [box, setBox] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const panel = document.querySelector(".hd-assistant");
    if (!panel) return;
    let place: HTMLElement | null = null;
    const look = () => {
      const end = panel.querySelector(".hd-askbox-end");
      if (!end || place?.parentElement === end) return;
      place = document.createElement("span");
      place.className = "nx-mic";
      end.prepend(place);
      setBox(place);
    };
    const seen = new MutationObserver(look); // the box can be drawn anew
    seen.observe(panel, { childList: true, subtree: true });
    queueMicrotask(look);
    return () => { seen.disconnect(); place?.remove(); };
  }, []);
  const panel = box?.closest<HTMLElement>(".hd-assistant") ?? null;
  return { box, panel, foot: box?.closest<HTMLElement>(".hd-assistant-foot") ?? null };
}

/** Behind what already stands there, as if it were typed. */
function into(field: HTMLTextAreaElement, words: string) {
  const before = field.value.trimEnd();
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, before ? `${before} ${words}` : words);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.focus();
}

export function Microphone() {
  const { box, panel, foot } = usePlaces();
  const [tongue, setTongue] = useStored<Tongue>("nexus.speaks", "ar-EG");
  /** The words stand in the box. The line above it goes when they are sent or taken out. */
  const [landed, setLanded] = useState(false);
  const field = () => foot?.querySelector("textarea") ?? null;
  const listening = useListening((words) => {
    const at = field();
    if (!at) return;
    into(at, words);
    setLanded(true);
  });
  const changed = useEffectEvent(() => { if (!field()?.value) setLanded(false); });
  useEffect(() => {
    if (!foot || !landed) return;
    // Sending empties the box without an event of its own.
    const seen = setInterval(changed, 400);
    return () => clearInterval(seen);
  }, [foot, landed]);

  if (!box || !panel || !foot || !recognition()) return null;
  const { on, why, begin } = listening;
  return (
    <>
      {createPortal(<IconButton label={VOICE.speak} icon={<Mic />} onClick={() => { setLanded(false); begin(tongue); }} />, box)}
      {(why || landed) && !on && createPortal(<p className="nx-heard" role="status">{why ? NOT_HEARD[why] : VOICE.check}</p>, foot)}
      {on && createPortal(<Sheet of={listening} tongue={tongue} onTongue={(to) => { setTongue(to); begin(to); }} onAway={() => { listening.drop(); field()?.focus(); }} />, panel)}
    </>
  );
}

function Sheet({ of, tongue, onTongue, onAway }: { of: Listening; tongue: Tongue; onTongue: (to: Tongue) => void; onAway: () => void }) {
  const [seconds, setSeconds] = useState(0);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    sheet.current?.querySelector<HTMLElement>(".nx-listen-stop")?.focus();
    const runs = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(runs);
  }, []);
  const key = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.stopPropagation(); // the panel stays open
    onAway();
  };
  return (
    <div ref={sheet} className="nx-listen" role="dialog" aria-label={VOICE.listening} onKeyDown={key}>
      <p dir="auto">{of.sure || of.maybe ? <>{of.sure} <span>{of.maybe}</span></> : <span>{VOICE.begin}</span>}</p>
      <div className="nx-listen-bars" data-speaking={of.speaking || undefined} aria-hidden>{BARS.map((_, i) => <i key={i} />)}</div>
      <div className="nx-listen-does">
        <button type="button" aria-label={VOICE.away} title={VOICE.away} onClick={onAway}><X /></button>
        <button type="button" className="nx-listen-stop" aria-label={VOICE.finish} title={VOICE.finish} onClick={of.finish}><Square /></button>
        <span role="timer">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>
      </div>
      <Segmented label={VOICE.language} options={TONGUES} value={tongue} onChange={(to) => onTongue(to as Tongue)} />
    </div>
  );
}
const BARS = Array.from({ length: 24 });

/** Under an answer that is there. Nothing where the device has no voice for its language. */
export function ReadAloud({ text }: { text: string }) {
  const voice = voiceFor(text, useVoices());
  const [on, setOn] = useState(false);
  const mine = useRef(false);
  const quiet = () => {
    if (mine.current) speechSynthesis.cancel();
    mine.current = false;
    setOn(false);
  };
  const leaves = useEffectEvent(quiet);
  useEffect(() => () => leaves(), []);
  if (!voice) return null;
  const read = () => {
    speechSynthesis.cancel(); // another answer that is still read
    const lines = spoken(text);
    mine.current = true;
    setOn(true);
    lines.forEach((line, i) => {
      const says = new SpeechSynthesisUtterance(line);
      says.voice = voice;
      says.lang = voice.lang;
      const ends = () => { mine.current = false; setOn(false); };
      if (i === lines.length - 1) says.onend = ends;
      says.onerror = ends;
      speechSynthesis.speak(says);
    });
  };
  return <Button className="nx-aloud" icon={on ? <Square /> : <Volume2 />} aria-pressed={on} onClick={on ? quiet : read}>{on ? VOICE.quiet : VOICE.read}</Button>;
}
