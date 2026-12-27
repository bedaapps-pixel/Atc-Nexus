import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import type { Thing } from "../addresses";
import type { ApiError } from "../api/call";
import { isLate } from "../late";
import { monthsIn } from "../range";
import { NO_DATE } from "../words/periods";
import { HEAD, PERIOD, SAID, from, type Meant } from "../words/tells";
import { OVER as RING_OVER, TYPES } from "../ring/opening";
import { addressOf, named, namedIn, nameOf } from "../ring/things";
import { Card } from "./Card";
import { ThingCard } from "./things";
import { askList, askMarked, isThing, type Told } from "./told";
import "./tells.css";

/** A hand that rests so long wants to know. Where a card was open a moment ago the next one comes sooner; a head is passed more often than asked. */
const [REST, NEXT, LEAVE, MOVED] = [420, 130, 180, 5];
/** What has a card or a hint of its own, and what stands over the page: there it stays closed. */
const OWN = `[data-state]:not(tr, table, [role=tab]), .nx-plot-frame, .hd-grip, [role=separator], ${TYPES}`;
const OVER = `${RING_OVER}, [role=listbox], .nx-tour`;
/** What a press does something with. */
const PRESSED = "a, button, input, label, summary, [role=button], [role=tab], [data-opens], .nx-week";
const GAP = 8;

interface Subject {
  /** The same one is not opened twice. */
  el: HTMLElement | SVGElement;
  /** What must stay in sight: the row, or the thing itself. */
  row: HTMLElement | SVGElement;
  what: Told | Thing;
  /** Where the name leads: its card speaks of the months of that address. */
  address?: string;
}

const textOf = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
/** “Demand Dec 2026” is under Demand, and “1–15 Jan 2027” is a balance. */
const headOf = (words: string): Meant | undefined =>
  HEAD[words] ?? HEAD[words.replace(/\s(\d{1,2}(–\d{1,2})? )?[A-Z][a-z]{2}\s\d{4}$/, "")] ?? (/^\d{1,2}–\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(words) ? PERIOD : words.startsWith(`${NO_DATE},`) ? HEAD[NO_DATE] : undefined);
const cardOf = (title: string, { counts, rule, source }: Meant): Told => ({ title, counts, rule, source });
/** The words of a name, each piece of it apart from the next: “CW-0250, Round copper wire”. What only a screen reader has is not among them. */
function piecesOf(el: Element): string[] {
  if (el.matches(".hd-sr, [hidden], [aria-hidden=true], svg")) return [];
  const own = [...el.childNodes].map((n) => (n instanceof Text ? n.data : "")).join("").replace(/\s+/g, " ").trim();
  return [own, ...[...el.children].flatMap(piecesOf)].filter(Boolean);
}
/** A hint that the page gives itself. While its card is open it is put by (`HINT`). */
const HINT = "data-hint";
const hintOf = (el: Element) => el.getAttribute("title") ?? el.getAttribute(HINT) ?? "";
const meant = (words: string): Told | null => {
  const m = headOf(words);
  return m ? cardOf(words, m) : null;
};
const said = (words: string): Told | null => {
  const s = SAID[words];
  return s ? { title: words, tone: s.tone, counts: s.means, source: from("plan") } : null;
};

/** What stands beside a name and is about it: its description, its quantities, its days. */
const ABOUT = ".nx-one, .nx-name, .nx-code, .nx-day, .nx-head, .nx-todo, .nx-few, .nx-says, .nx-over-who, .nx-over-day, td[data-kind=number], td[data-kind=date]";
/** The first name in the row around it. */
const thingBy = (el: Element, row: Element, pathname: string) => (el.closest(ABOUT) ? namedIn(row, pathname) : null);
/** A link says the name of what it opens; an order can go by its SEC item. “Open the message” is a button and not a name. */
const names = (e: Element, row: Element, thing: Thing) => textOf(e).includes(nameOf(thing)) || (thing.kind === "order" && !/ [a-z]/.test(textOf(e)) && textOf(row).includes(nameOf(thing)));

/** From the inside out: a name, what the page marked, a cell with its column, a state. */
export function subjectOf(el: Element | null, pathname: string): Subject | null {
  let state: Subject | null = null;
  if (!el?.closest("#hd-main")) return null;
  for (let e: Element | null = el, inner = el; e && e.id !== "hd-main"; inner = e, e = e.parentElement) {
    if (!(e instanceof HTMLElement || e instanceof SVGElement)) continue;
    if (e.matches(OWN)) return null;
    const row = e.closest<HTMLElement>("tr, li") ?? e;
    const own = askMarked(e);
    // Of a high entry the line under the pointer is marked, and not all of it.
    if (own) return e.matches("li") && e.clientHeight > 120 && inner instanceof HTMLElement ? { el: inner, row: inner, what: own } : { el: e, row, what: own };
    if (e.matches("a[href], [data-opens]") && !e.matches("tr")) {
      const thing = named(e, pathname);
      if (thing && names(e, row, thing)) return { el: e, row, what: thing, address: e instanceof HTMLElement ? addressOf(e) : undefined };
    }
    if (!state && e.matches(".hd-status, .hd-badge")) {
      const what = said(textOf(e));
      if (what) state = { el: e, row, what };
    }
    if (e.matches("[role=tab], .hd-segmented button, .hd-segmented label")) return state ?? ofTab(e);
    if (e.matches(".hd-legend li, .nx-key li")) return ofTab(e);
    if (e.matches("dt, dd")) return state ?? ofFact(e);
    if (e instanceof HTMLTableCellElement) {
      const what = ofCell(e, el, row, pathname, state);
      if (what) return what;
    } else if (e.matches("li")) {
      const of = state ? null : thingBy(el, e, pathname);
      if (of) return { el: inner instanceof HTMLElement ? inner : e, row, what: of.thing, address: of.address };
    }
  }
  return state;
}
/** “Runs short 21”: how many there are, and what puts one there. */
function ofTab(e: HTMLElement | SVGElement): Subject | null {
  const [, words = "", count] = /^(.*?)\s*([\d,]+)?$/.exec(textOf(e)) ?? [];
  const what = said(words) ?? meant(words);
  return what && { el: e, row: e, what: { ...what, value: count ? { text: count } : undefined } };
}
/** A name and its value beside it, as in “More about it”. */
function ofFact(e: HTMLElement | SVGElement): Subject | null {
  const pair = e.parentElement?.matches("dl") ? null : e.parentElement;
  const name = e.matches("dt") ? e : (pair ?? e).querySelector("dt") ?? e.previousElementSibling;
  const what = name && meant(textOf(name));
  return what && { el: pair ?? e, row: pair ?? e, what };
}
/** The head over a cell. Looked up when somebody rests on it, so columns may move and hide as they like, and one cell may stand under several. */
function headOver(e: HTMLTableCellElement): { words: string; means: Meant | undefined } {
  const heads = e.closest("table")?.tHead?.rows;
  let place = 0;
  for (let before = e.previousElementSibling; before instanceof HTMLTableCellElement; before = before.previousElementSibling) place += before.colSpan;
  const cell = heads?.[heads.length - 1]?.cells[place];
  if (!cell) return { words: "", means: undefined };
  const words = piecesOf(cell.querySelector(".hd-th-sort, .hd-clip") ?? cell).join(", ");
  // The page knows best what its own column means: by its list, then by the hint on the head.
  const own = askList(cell, null, words);
  if (own && !isThing(own)) return { words, means: { source: "", ...own } };
  const known = headOf(words);
  const hint = hintOf(cell);
  return { words, means: hint && hint !== words ? { source: known?.source ?? from("plan"), named: known?.named, counts: /[.!?]$/.test(hint) ? hint : `${hint}.` } : known };
}
/** What the page says of the cell; then the sign in it, the name that it is about, and what its column means. */
function ofCell(e: HTMLTableCellElement, el: Element, row: Subject["row"], pathname: string, state: Subject | null): Subject | null {
  const { words, means } = headOver(e);
  if (e.closest("thead")) return means ? { el: e, row: e, what: cardOf(words, means) } : null;
  const first = row.querySelector<HTMLElement>("[data-row]:not(tr)");
  const key = first?.dataset.row;
  // Beside its figure a cell is empty, and there it is the same figure.
  const inside = [...e.querySelectorAll("span")].find((x) => askMarked(x));
  const own = (key !== undefined && askList(e, key, words)) || (inside && askMarked(inside)) || askMarked(row) || (row.parentElement && askMarked(row.parentElement));
  if (own) return { el: e, row, what: own };
  if (state) return state;
  const isFirst = !!first && e.contains(first);
  const leads = isFirst && named(first, pathname);
  const of = leads ? { thing: leads, address: addressOf(first) } : thingBy(el, row, pathname);
  const head = e.colSpan === 1 ? means : undefined;
  if (of && (!head || head.named || isFirst)) return { el: e, row, what: of.thing, address: of.address };
  if (!head) return null;
  const [text = "", unit] = (e.innerText ?? e.textContent).split("\n").map((s) => s.trim()).filter(Boolean);
  const name = piecesOf(row.querySelector("th strong, th .hd-link, th .hd-open, th") ?? row.firstElementChild ?? row).join(", ");
  return { el: e, row, what: { ...cardOf(words, head), of: name, value: e.dataset.kind && text && text.length < 16 ? { text, unit: unit && unit.length < 16 ? unit : undefined } : undefined } };
}

/** A ring around what the card speaks of. */
const mark = (el: Element, on: boolean) => void el.toggleAttribute("data-told", on);

interface Props {
  revision: number;
  /** The months a plan opens with. */
  months: number;
  /** The day of the files. */
  cutoff: string;
  onStop: (e: ApiError) => void;
}
/** One layer for all pages: it listens to where the hand rests, and draws the card of what is there. The pages draw nothing more for it. */
export function Tells({ revision, months, cutoff, onStop }: Props) {
  const { pathname, search } = useLocation();
  const here = pathname + search;
  const [last, setOn] = useState<(Subject & { keys: boolean; here: string }) | null>(null);
  // Another page or another choice in it: what the card spoke of is gone.
  const on = last?.here === here ? last : null;
  const card = useRef<HTMLDivElement>(null);
  /** The period of the page; of a name the one of its link, since a page can look further for some of its rows. */
  const reach = (address?: string) => {
    const asked = new URLSearchParams(address?.includes("?") ? address.slice(address.indexOf("?")) : search);
    return monthsIn((name) => asked.get(name) ?? "", months);
  };
  /** Puts the card where it belongs again. False: what it speaks of is no longer in sight. */
  const placed = useRef<(() => boolean) | null>(null);

  const find = useEffectEvent((el: Element | null) => (document.querySelector(OVER) ? null : subjectOf(el, pathname)));
  const show = useEffectEvent((next: Subject | null, keys = false) => {
    setOn((was) => (next && was?.el === next.el && was.here === here && (was.keys || !keys) ? was : next && { ...next, keys, here }));
  });
  const open = useEffectEvent(() => !!on);
  const byKeys = useEffectEvent(() => !!on?.keys);

  useEffect(() => {
    let rest: ReturnType<typeof setTimeout> | undefined;
    let shut: ReturnType<typeof setTimeout> | undefined;
    let last = { x: 0, y: 0 };
    let was = 0;
    const still = () => { clearTimeout(rest); clearTimeout(shut); };
    /** What lies there is looked up when the hand rests, and not at every step on the way. */
    const later = (el: Element | null) => {
      const soon = open() || Date.now() - was < 300;
      leave();
      rest = setTimeout(() => {
        const found = find(el);
        if (!found) return;
        clearTimeout(shut);
        show(found);
      }, soon ? NEXT : el?.closest("thead") ? REST * 1.6 : REST);
    };
    const leave = () => {
      still();
      if (open()) shut = setTimeout(() => { was = Date.now(); show(null); }, LEAVE);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons) return;
      if (Math.hypot(e.clientX - last.x, e.clientY - last.y) < MOVED) return;
      last = { x: e.clientX, y: e.clientY };
      later(e.target instanceof Element ? e.target : null);
    };
    const close = () => { still(); show(null); };
    /** The touch that shuts the card does nothing else: what lies there was covered, or not meant. */
    let shuts = false;
    const down = (e: PointerEvent) => {
      shuts = e.pointerType === "touch" && open();
      close();
    };
    const through = (e: MouseEvent) => {
      if (!shuts || !(e.target instanceof Element) || !e.target.closest(PRESSED)) return;
      shuts = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    /** The card that a key opened goes along with the focus. */
    const along = (e: FocusEvent) => { if (byKeys() && e.target instanceof Element) show(find(e.target), true); };
    /** A finger on what does nothing else. */
    const tap = (e: MouseEvent) => {
      if (!(e instanceof PointerEvent) || e.pointerType !== "touch" || !(e.target instanceof Element)) return;
      if (e.target.closest(PRESSED) || e.defaultPrevented) return;
      show(find(e.target));
    };
    const key = (e: KeyboardEvent) => {
      shuts = false;
      const at = document.activeElement;
      if (["?", "؟"].includes(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey && !at?.matches(TYPES)) {
        const found = find(at);
        if (!found) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        return show(found, true);
      }
      if (!open() || ["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;
      // Something came over the page meanwhile, and Escape is for that.
      if (e.key === "Escape" && !document.querySelector(OVER)) {
        // Only the card shuts, and not the panel under it too.
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      // Whoever goes on by keys takes the card along (`along`); any other key begins something else.
      if (!byKeys() || !/^(Arrow|Page|Home|End|Tab)/.test(e.key)) close();
    };
    /** Under the card lies another thing then. Only where the keys moved the list it goes along. */
    const scrolled = (e: Event) => {
      if (isLate(e) && !open()) return; // one is about to open, and nothing moved
      if (!isLate(e) && !byKeys() || !placed.current?.()) close();
    };
    const gone = new AbortController();
    const { signal } = gone;
    const how = { capture: true, signal };
    addEventListener("pointermove", move, how);
    addEventListener("pointerdown", down, how);
    addEventListener("click", through, how);
    addEventListener("click", tap, { signal });
    addEventListener("focusin", along, { signal });
    addEventListener("keydown", key, how);
    addEventListener("scroll", scrolled, how);
    // Also where the wheel moves nothing, as in a chart that it opens further.
    addEventListener("wheel", close, { ...how, passive: true });
    document.documentElement.addEventListener("pointerleave", leave, { signal });
    return () => { still(); gone.abort(); };
  }, []);

  // Under the row or over it, and never on it: what is read stays in sight.
  useLayoutEffect(() => {
    const box = card.current;
    if (!on || !box) return;
    /** Whether the keys left it in its list: not moved out of sight, nor taken away. */
    const inSight = () => {
      const of = on.el.getBoundingClientRect();
      const [x, y] = [of.left + Math.min(of.width, 40) / 2, of.top + of.height / 2];
      const frame = on.el.closest(".hd-table-scroll, .hd-scroll, #hd-main")?.getBoundingClientRect();
      return on.el.isConnected && !!frame && x >= frame.left && x <= frame.right && y >= Math.max(0, frame.top) && y <= Math.min(innerHeight, frame.bottom);
    };
    const place = () => {
      if (!on.el.isConnected) return; // read again meanwhile: the card stays where it is
      const [of, row, own] = [on.el.getBoundingClientRect(), on.row.getBoundingClientRect(), box.getBoundingClientRect()];
      const line = row.height > 120 ? of : row; // a high block is not a row
      const need = own.height + 2 * GAP;
      const side = innerHeight - line.bottom >= need ? "under" : line.top >= need ? "over" : "beside";
      const top = side === "under" ? line.bottom + GAP : side === "over" ? line.top - GAP - own.height : Math.max(GAP, Math.min(of.top - 40, innerHeight - own.height - GAP));
      const middle = of.left + Math.min(of.width, 160) / 2;
      // Beside the menu, and not on it.
      const edge = Math.max(0, document.getElementById("hd-main")?.getBoundingClientRect().left ?? 0) + GAP;
      const most = innerWidth - own.width - GAP;
      // As high as the window leaves neither: then it stands beside the figure, on the side that has room.
      const wanted = side !== "beside" ? middle - own.width / 2 : of.right + GAP <= most ? of.right + GAP : of.left - GAP - own.width;
      const left = Math.max(Math.min(edge, most), Math.min(most, wanted));
      Object.assign(box.style, { top: `${Math.max(GAP, Math.min(top, innerHeight - own.height - GAP))}px`, left: `${left}px` });
      box.dataset.side = side;
      box.style.setProperty("--at", `${Math.min(own.width - 18, Math.max(18, middle - left))}px`);
    };
    // Also of a row that is half cut off: a pointer is on it.
    place();
    placed.current = () => {
      const stays = inSight();
      if (stays) place();
      return stays;
    };
    const watch = new ResizeObserver(place);
    watch.observe(box);
    // The browser's own hint of the same thing would come over the card: that of an element, and in a drawing its <title>.
    const put = (from: string, by: string) => (e: Element) => { const says = e.getAttribute(from); if (says === null) return; e.removeAttribute(from); if (!e.hasAttribute(by)) e.setAttribute(by, says); };
    const hinted = [...on.el.querySelectorAll("[title]")];
    for (let e: Element | null = on.el; e && e !== on.row.parentElement; e = e.parentElement) hinted.push(e);
    hinted.forEach(put("title", HINT));
    const drawn = [...on.el.querySelectorAll("title")].map((e) => [e, e.textContent] as const);
    for (const [e] of drawn) e.textContent = "";
    mark(on.el, true);
    return () => {
      watch.disconnect();
      placed.current = null;
      hinted.forEach(put(HINT, "title"));
      for (const [e, says] of drawn) if (!e.textContent) e.textContent = says;
      mark(on.el, false);
    };
  }, [on]);

  const drawn = on && (
    <div className="nx-tell" ref={card} role={on.keys ? undefined : "tooltip"}>
      {isThing(on.what) ? <ThingCard key={on.what.key} thing={on.what} revision={revision} months={reach(on.address)} cutoff={cutoff} onStop={onStop} /> : <Card told={on.what} />}
    </div>
  );
  // Whoever asks by the keyboard hears it: the region is there before the words come.
  return <><div role="status">{on?.keys && drawn}</div>{!on?.keys && drawn}</>;
}
