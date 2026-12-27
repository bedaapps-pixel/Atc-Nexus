/** The one list to choose from, in place of the one each device draws in its own way. */
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Button, Popover, fold, useHadi, useMedia, type Option } from "hadi-ui";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { joined, lengthOf, partsOf, ROOM } from "./several";
import type { Tone } from "./words";
import { CHOOSER } from "./words/chooser";
import "./chooser.css";

export interface Choice extends Omit<Option, "count"> {
  /** How many rows it leaves. As a question it is asked only when the list opens: a page has hundreds of choices, and is drawn at every letter of a search. */
  count?: number | (() => number);
  /** The colour this has on the page, as a dot before its name. */
  tone?: Tone;
}
export interface ChooserProps {
  /** What is chosen here: “Product group”. */
  label: string;
  /** With `several` one text for all that is chosen: `partsOf` and `among` in several.ts read it. */
  value: string;
  onChange: (value: string) => void;
  options: Choice[];
  /** More than one can be chosen, and this is what they are: “categories”. The list then stays open, and each tick counts at once. */
  several?: string;
  /** The first choice, which stands for none: “All product groups”. Its value is empty. */
  all?: string;
  /** Said while nothing is chosen, and no choice itself: “Choose a material”. */
  says?: string;
  /** In a form: as wide as its room, and what is chosen is an answer and not a filter that is on. */
  form?: boolean;
  disabled?: boolean;
  title?: string;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
  /** From the `Field` around it. */
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}
const countOf = ({ count }: Choice) => (typeof count === "function" ? count() : count);
/** From here on a choice is found faster by typing than by reading. */
const MANY = 8;

/** One choice out of a list, or several of them. The button is as wide as its longest choice, so nothing beside it moves when another is taken. */
export function Chooser({ label, value, onChange, options, several, all, says, form, disabled, title, className = "", ref, id, ...aria }: ChooserProps) {
  const { format } = useHadi();
  const choices: Choice[] = all === undefined ? options : [{ value: "", label: all }, ...options];
  const values = several && value ? partsOf(value) : [value];
  const names = values.map((v) => choices.find((o) => o.value === v)?.label ?? v);
  const chosen = choices.find((o) => o.value === value);
  const count = (n: number) => `${format.number(n)} ${several}`;
  const on = !form && all !== undefined && value !== "";
  // The widest is among the longest: letters are not equally wide.
  const longest = form ? undefined : [...choices.map((o) => o.label), ...(several ? [count(99)] : [])].sort((a, b) => b.length - a.length).slice(0, 8).join("\n");
  const button = useRef<HTMLButtonElement | null>(null);
  /** The letter that opened it, typed on the button as on that of any list. */
  const [first, setFirst] = useState("");
  return (
    <span className={`nx-pick ${className}`} data-on={on || undefined} data-form={form || undefined}>
      <Popover
        label={label}
        className="nx-pick-list"
        trigger={
          <button
            ref={(b) => {
              button.current = b;
              if (typeof ref === "function") ref(b);
              else if (ref) ref.current = b;
            }}
            type="button"
            role="combobox"
            id={id}
            aria-label={id ? undefined : label}
            className="hd-input nx-pick-face"
            disabled={disabled}
            title={title ?? (value ? names.join(", ") : undefined)}
            value={value}
            onPointerDown={() => setFirst("")}
            onKeyDown={(e) => {
              const types = e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey;
              if (!types && e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
              e.preventDefault();
              if (e.currentTarget.dataset.state === "open") return;
              setFirst(types ? e.key : "");
              e.currentTarget.click();
            }}
            {...aria}
          >
            <span className="nx-pick-says" data-wide={longest}>
              <span className={form && !value ? "hd-muted" : undefined}>{values.length > 1 ? count(values.length) : names[0] || says}</span>
            </span>
            {all === undefined && chosen?.count !== undefined && <b>{format.number(countOf(chosen))}</b>}
            <ChevronDown aria-hidden />
          </button>
        }
      >
        {(close) => (
          <Choices
            label={label}
            choices={choices}
            value={value}
            several={!!several}
            first={first}
            apart={all !== undefined}
            onPick={(v) => {
              if (!several) close();
              if (v !== value) onChange(v);
            }}
            onClose={close}
          />
        )}
      </Popover>
      {on && !disabled && (
        <button type="button" className="nx-pick-off" aria-label={CHOOSER.clear(label)} title={CHOOSER.clear(label)} onClick={() => { onChange(""); button.current?.focus(); }}>
          <X aria-hidden />
        </button>
      )}
    </span>
  );
}

/** Read by a press, never while drawing. */
const clock = () => Date.now();

/** With this one ticked, or no longer. In the order of the list, so that the same choices are the same text whichever came first. */
function ticked(choices: Choice[], values: string[], one: string): string {
  if (!one) return "";
  const next = new Set(values.includes(one) ? values.filter((v) => v !== one) : [...values, one]);
  const there = choices.flatMap((o) => (next.delete(o.value) ? [o.value] : []));
  return joined([...there, ...next].filter(Boolean));
}

interface ChoicesProps {
  label: string;
  choices: Choice[];
  value: string;
  several: boolean;
  first: string;
  /** The first one stands for none, with a line under it. */
  apart: boolean;
  /** Of several with all that is chosen now. */
  onPick: (value: string) => void;
  onClose: () => void;
}
function Choices({ label, choices: given, value, several, first, apart, onPick: onTake, onClose }: ChoicesProps) {
  const { format } = useHadi();
  const finger = useMedia("(pointer: coarse)");
  const many = given.length > MANY;
  // Each tick counts from the one before it, also while the page is still drawing that one. What came from elsewhere, such as Back, stands.
  const [mine, setMine] = useState({ now: value, sent: [value] });
  // What the page has drawn is done with: the same text later is Back, and not a tick that is still on its way.
  const come = mine.sent.indexOf(value);
  if (come < 0 || (value === mine.now && mine.sent.length > 1)) setMine({ now: value, sent: [value] });
  else if (come > 0) setMine({ ...mine, sent: mine.sent.slice(come) });
  const values = several ? partsOf(mine.now) : [value];
  const onPick = (one: string) => {
    const next = several ? ticked(given, values, one) : one;
    if (several) setMine({ now: next, sent: [...mine.sent, next] });
    if (!several || next !== mine.now) onTake(next);
  };
  // What is on stands first in a long list, as it was when the list opened: nothing moves under the pointer.
  const [on] = useState(() => new Set(several && many ? values : []));
  const choices = on.size ? [...given.filter((o) => !o.value), ...given.filter((o) => o.value && on.has(o.value)), ...given.filter((o) => o.value && !on.has(o.value))] : given;
  const has = (o: Choice) => (o.value || !several ? values.includes(o.value) : !values.length);
  const left = ROOM - window.location.search.length;
  const full = (o: Choice) => several && !!o.value && !has(o) && lengthOf(o.value) > left;
  const shut = (o: Choice) => o.disabled || full(o);
  const [text, setText] = useState(many ? first : "");
  const wanted = fold(text.trim());
  const found = wanted ? choices.filter((o) => fold(o.label).includes(wanted)) : choices;
  const [at, setAt] = useState(() => {
    if (first && many) return 0;
    const begins = first ? choices.findIndex((o) => fold(o.label).startsWith(fold(first))) : -1;
    return Math.max(0, begins >= 0 ? begins : choices.findIndex(has));
  });
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ word: first, until: 0 });
  const name = useId();
  /** By their values, once for each drawing of the page: moving through the list counts nothing. */
  const counts = useMemo(() => new Map(given.map((o) => [o.value, countOf(o)])), [given]);
  const counted = given.some((o) => o.count !== undefined);

  // A finger wants to see the choices first, and not the keyboard over them.
  useLayoutEffect(() => {
    (many && !finger ? box.current!.querySelector("input") : list.current)?.focus({ preventScroll: true });
    // The letter that opened it is the first of the word that is being typed.
    if (first) typed.current.until = clock() + 700;
    // Once, as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    list.current?.querySelector("[data-at]")?.scrollIntoView?.({ block: "nearest" });
  }, [at, text]);
  // On a phone the sheet stands on the keyboard, and not behind it.
  useEffect(() => {
    const seen = window.visualViewport;
    if (!seen) return;
    const place = () => document.documentElement.style.setProperty("--nx-keys", `${Math.max(0, Math.round(window.innerHeight - seen.height - seen.offsetTop))}px`);
    place();
    seen.addEventListener("resize", place);
    seen.addEventListener("scroll", place);
    return () => {
      seen.removeEventListener("resize", place);
      seen.removeEventListener("scroll", place);
      document.documentElement.style.removeProperty("--nx-keys");
    };
  }, []);

  /** Without a search box a letter leads to the next choice that begins with it. */
  const letter = (key: string, now: number) => {
    const { word, until } = typed.current;
    const next = now < until && word !== key ? word + key : key;
    typed.current = { word: next, until: now + 700 };
    const from = next.length === 1 ? at + 1 : at;
    const there = found.findIndex((_, i) => fold(found[(from + i) % found.length]!.label).startsWith(fold(next)));
    if (there >= 0) setAt((from + there) % found.length);
  };
  const press = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === "BUTTON" && e.key !== "Tab") return; // “Done” is pressed as every button
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, PageDown: at + 8, PageUp: at - 8, Home: 0, End: found.length - 1 }[e.key];
    const typing = (e.target as HTMLElement).tagName === "INPUT";
    // In the middle of a word it is a space of the name: “Raw Material / Steel”.
    const goesOn = e.key === " " && !typing && typed.current.word !== "" && clock() < typed.current.until;
    if (to !== undefined) setAt(Math.max(0, Math.min(found.length - 1, to)));
    else if (e.key === "Enter" || (e.key === " " && !typing && !goesOn)) {
      const o = found[at];
      if (o && !shut(o)) onPick(o.value);
    } else if (e.key === "Tab") onClose();
    else if (!typing && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) letter(e.key, clock());
    else return;
    e.preventDefault();
  };
  const now = found[at] && `${name}-${at}`;
  return (
    <>
      {/* Under the sheet of a phone: a tap beside it closes it, and does not reach the page. */}
      <div className="nx-pick-shade" aria-hidden onClick={onClose} />
      <div ref={box} className="nx-pick-sheet" onKeyDown={press}>
        <p className="nx-pick-name" aria-hidden>{label}</p>
        {many && (
          <div className="nx-pick-find">
            <Search aria-hidden />
            <input type="text" role="combobox" aria-expanded aria-controls={name} aria-activedescendant={now} aria-label={CHOOSER.search(label)} placeholder={CHOOSER.find} autoComplete="off" spellCheck={false} value={text} onChange={(e) => { setText(e.target.value); setAt(0); }} />
          </div>
        )}
        <ul ref={list} id={name} role="listbox" aria-label={label} aria-multiselectable={several || undefined} aria-activedescendant={now} tabIndex={many ? -1 : 0} onMouseDown={several ? (e) => e.preventDefault() : undefined /* the list stays open, and the focus where one types */}>
          {found.map((o, i) => (
            <li
              key={o.value}
              id={`${name}-${i}`}
              role="option"
              data-value={o.value}
              aria-selected={has(o)}
              aria-disabled={shut(o) || undefined}
              title={full(o) ? CHOOSER.full : undefined}
              data-at={i === at || undefined}
              data-apart={(apart && o.value === "" && found.length > 1) || undefined}
              onPointerMove={() => i !== at && setAt(i)}
              onClick={() => !shut(o) && onPick(o.value)}
            >
              {several && o.value && <i className="nx-pick-box" aria-hidden><Check /></i>}
              {o.tone && <i data-tone={o.tone} aria-hidden />}
              <span>{lit(o.label, text.trim())}</span>
              {counted && <b>{o.count === undefined ? "" : format.number(counts.get(o.value))}</b>}
              {!(several && o.value) && <Check aria-hidden />}
            </li>
          ))}
          {!found.length && <li role="presentation" className="nx-pick-none">{CHOOSER.nothing}</li>}
        </ul>
        {/* Said to a finger too, which sees no title. */}
        {found.some(full) && <p className="nx-pick-full" role="status">{CHOOSER.full}</p>}
        {several && <div className="nx-pick-done"><Button variant="main" onClick={onClose}>{CHOOSER.done}</Button></div>}
      </div>
    </>
  );
}

/** What was typed, marked in the name where it stands in it letter for letter. */
function lit(name: string, text: string): ReactNode {
  const from = text ? name.toLowerCase().indexOf(text.toLowerCase()) : -1;
  return from < 0 ? name : <>{name.slice(0, from)}<mark>{name.slice(from, from + text.length)}</mark>{name.slice(from + text.length)}</>;
}
