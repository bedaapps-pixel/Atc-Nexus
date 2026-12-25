import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import type { Thing } from "../addresses";
import type { ApiError } from "../api/call";
import { monthsIn } from "../range";
import { NO_DATE } from "../words/periods";
import { HEAD, PERIOD, SAID, from, type Meant } from "../words/tells";
import { named, nameOf } from "../ring/things";
import { Card } from "./Card";
import { ThingCard } from "./things";
import { askList, askMarked, isThing, type Told } from "./told";
import "./tells.css";

/** A hand that rests so long wants to know. Where a card was open a moment ago the next one comes sooner; a head is passed more often than asked. */
const [REST, NEXT, LEAVE, MOVED] = [420, 130, 180, 5];
/** What has a card or a hint of its own, and what stands over the page: there it stays closed. */
const OWN = "[data-state]:not(tr, table, [role=tab]), .nx-plot-frame, .hd-grip, [role=separator], input, select, textarea, [data-tells-off]";
const OVER = "[role=dialog], [role=alertdialog], [role=menu], [role=listbox], .nx-ring-over, .nx-tour";
/** What a press does something with. */
const PRESSED = "a, button, input, label, summary, [role=button], [role=tab], [role=slider], [data-opens]";
const GAP = 8;

interface Subject {
  /** The same one is not opened twice. */
  el: HTMLElement | SVGElement;
  /** What must stay in sight: the row, or the thing itself. */
  row: HTMLElement | SVGElement;
  what: Told | Thing;
}

const textOf = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
/** “Demand Dec 2026” is under Demand, and “1–15 Jan 2027” is a balance. */
const headOf = (words: string): Meant | undefined =>
  HEAD[words] ?? HEAD[words.replace(/\s(\d{1,2}(–\d{1,2})? )?[A-Z][a-z]{2}\s\d{4}$/, "")] ?? (/^\d{1,2}–\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(words) ? PERIOD : words.startsWith(`${NO_DATE},`) ? HEAD[NO_DATE] : undefined);
const cardOf = (title: string, { counts, rule, source }: Meant): Told => ({ title, counts, rule, source });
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
function thingBy(el: Element, row: Element, pathname: string): Thing | null {
  if (!el.closest(ABOUT)) return null;
  for (const inside of row.querySelectorAll("a[href^='/'], [data-opens], [data-leads]")) {
    const thing = named(inside, pathname);
    if (thing) return thing;
  }
  return null;
}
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
      if (thing && names(e, row, thing)) return { el: e, row, what: thing };
    }
    if (!state && e.matches(".hd-status, .hd-badge")) {
      const what = said(textOf(e));
      if (what) state = { el: e, row, what };
    }
    if (e.matches("[role=tab], .hd-segmented button, .hd-segmented label")) return state ?? ofTab(e);
    if (e.matches(".hd-legend li, .nx-key li")) return ofTab(e);
    if (e.matches("dt, dd")) return state ?? ofFact(e);
    if (e instanceof HTMLTableCellElement) {
      const what = ofCell(e, el, row, pathname) ?? state;
      if (what) return what;
    } else if (e.matches("li")) {
      const thing = state ? null : thingBy(el, e, pathname);
      if (thing) return { el: inner instanceof HTMLElement ? inner : e, row, what: thing };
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
/** The words over a cell. Looked up when somebody rests on it, so columns may move and hide as they like. */
function over(e: HTMLTableCellElement): string {
  const head = e.closest("table")?.tHead?.rows;
  const cell = head?.[head.length - 1]?.cells[e.cellIndex];
  return cell ? textOf(cell.querySelector(".hd-th-sort, .hd-clip") ?? cell) : "";
}
/** What the page says of the cell; where it is about a name, that name; else what its column means. */
function ofCell(e: HTMLTableCellElement, el: Element, row: Subject["row"], pathname: string): Subject | null {
  const words = over(e);
  if (e.closest("thead")) {
    const what = askList(e, null, words) || meant(words);
    return what && { el: e, row: e, what };
  }
  const first = row.querySelector<HTMLElement>("[data-row]:not(tr)");
  const key = first?.dataset.row;
  // Beside its figure a cell is empty, and there it is the same figure.
  const inside = [...e.querySelectorAll("span")].find((x) => askMarked(x));
  const own = (key !== undefined && askList(e, key, words)) || (inside && askMarked(inside)) || askMarked(row) || (row.parentElement && askMarked(row.parentElement));
  if (own) return { el: e, row, what: own };
  const thing = (first && e.contains(first) && named(first, pathname)) || thingBy(el, row, pathname);
  const head = e.colSpan === 1 ? headOf(words) : undefined;
  if (thing && (!head || head.named || (first && e.contains(first)))) return { el: e, row, what: thing };
  if (!head) return null;
  const [text = "", unit] = (e.innerText ?? e.textContent).split("\n").map((s) => s.trim()).filter(Boolean);
  const name = textOf(row.querySelector("th strong, th .hd-link, th .hd-open, th") ?? row.firstElementChild ?? row);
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
  const reach = monthsIn((name) => new URLSearchParams(search).get(name) ?? "", months);

  const find = useEffectEvent((el: Element | null) => (document.querySelector(OVER) ? null : subjectOf(el, pathname)));
  const show = useEffectEvent((next: Subject | null, keys = false) => {
    setOn((was) => (next && was?.el === next.el && was.here === here ? was : next && { ...next, keys, here }));
  });
  const open = useEffectEvent(() => !!on);
  const byKeys = useEffectEvent(() => !!on?.keys);
  const inCard = (el: EventTarget | null) => el instanceof Node && !!card.current?.contains(el);

  useEffect(() => {
    let rest: ReturnType<typeof setTimeout> | undefined;
    let shut: ReturnType<typeof setTimeout> | undefined;
    let last = { x: 0, y: 0 };
    let was = 0;
    const later = (el: Element | null) => {
      clearTimeout(rest);
      const found = find(el);
      if (!found) return leave();
      const soon = open() || Date.now() - was < 300;
      rest = setTimeout(() => { clearTimeout(shut); show(found); }, soon ? NEXT : el?.closest("thead") ? REST * 1.6 : REST);
    };
    const leave = () => {
      clearTimeout(rest);
      clearTimeout(shut);
      if (open()) shut = setTimeout(() => { was = Date.now(); show(null); }, LEAVE);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons) return;
      if (inCard(e.target)) { clearTimeout(rest); clearTimeout(shut); return; }
      if (Math.hypot(e.clientX - last.x, e.clientY - last.y) < MOVED) return;
      last = { x: e.clientX, y: e.clientY };
      later(e.target instanceof Element ? e.target : null);
    };
    const close = () => { clearTimeout(rest); clearTimeout(shut); show(null); };
    /** The touch that shuts the card does nothing else: what lies there was covered, or not meant. */
    let shuts = false;
    const down = (e: PointerEvent) => {
      shuts = e.pointerType === "touch" && open() && !inCard(e.target);
      if (!inCard(e.target)) close();
    };
    const through = (e: MouseEvent) => {
      if (!shuts || !(e.target instanceof Element) || !e.target.closest(PRESSED)) return;
      shuts = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    /** The card that a key opened goes along with the focus. */
    const along = (e: FocusEvent) => { if (byKeys() && e.target instanceof Element && !inCard(e.target)) show(find(e.target), true); };
    /** A finger on what does nothing else. */
    const tap = (e: MouseEvent) => {
      if (!(e instanceof PointerEvent) || e.pointerType !== "touch" || !(e.target instanceof Element) || inCard(e.target)) return;
      if (e.target.closest(PRESSED) || e.defaultPrevented) return;
      show(find(e.target));
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open()) {
        // Only the card shuts, and not the panel under it too.
        e.preventDefault();
        e.stopImmediatePropagation();
        return close();
      }
      const at = document.activeElement;
      if (!["?", "؟"].includes(e.key) || e.ctrlKey || e.altKey || e.metaKey || at?.matches("input, select, textarea, [contenteditable]")) return;
      const found = find(at);
      if (!found) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      show(found, true);
    };
    const how = { capture: true };
    const out = () => leave();
    addEventListener("pointermove", move, how);
    addEventListener("pointerdown", down, how);
    addEventListener("click", through, how);
    addEventListener("click", tap);
    addEventListener("focusin", along);
    addEventListener("keydown", key, how);
    // Also where the wheel moves nothing, as in a chart that it opens further: what lies under the card is another thing then.
    addEventListener("scroll", close, how);
    addEventListener("wheel", close, { ...how, passive: true });
    document.documentElement.addEventListener("pointerleave", out);
    return () => {
      clearTimeout(rest);
      clearTimeout(shut);
      removeEventListener("pointermove", move, how);
      removeEventListener("pointerdown", down, how);
      removeEventListener("click", through, how);
      removeEventListener("click", tap);
      removeEventListener("focusin", along);
      removeEventListener("keydown", key, how);
      removeEventListener("scroll", close, how);
      removeEventListener("wheel", close, how);
      document.documentElement.removeEventListener("pointerleave", out);
    };
  }, []);

  // Under the row or over it, and never on it: what is read stays in sight.
  useLayoutEffect(() => {
    const box = card.current;
    if (!on || !box) return;
    const place = () => {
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
      Object.assign(box.style, { top: `${top}px`, left: `${left}px` });
      box.dataset.side = side;
      box.style.setProperty("--at", `${Math.min(own.width - 18, Math.max(18, middle - left))}px`);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(box);
    // The browser's own hint of the same thing would come over the card.
    const hints: [Element, string][] = [];
    for (let e: Element | null = on.el; e && e !== on.row.parentElement; e = e.parentElement) if (e.hasAttribute("title")) hints.push([e, e.getAttribute("title")!]);
    for (const e of on.el.querySelectorAll("[title]")) hints.push([e, e.getAttribute("title")!]);
    for (const [e] of hints) e.removeAttribute("title");
    mark(on.el, true);
    return () => {
      watch.disconnect();
      for (const [e, title] of hints) if (!e.hasAttribute("title")) e.setAttribute("title", title);
      mark(on.el, false);
    };
  }, [on]);

  return (
    <div className="nx-tell" ref={card} role={on?.keys ? "status" : "tooltip"} hidden={!on}>
      {on && (isThing(on.what) ? <ThingCard key={on.what.key} thing={on.what} revision={revision} months={typeof reach === "number" ? reach : months} cutoff={cutoff} onStop={onStop} /> : <Card told={on.what} />)}
    </div>
  );
}
