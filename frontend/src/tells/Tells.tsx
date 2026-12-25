import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import type { Thing } from "../addresses";
import type { ApiError } from "../api/call";
import { monthsIn } from "../range";
import { HEAD, SAID, from } from "../words/tells";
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
const GAP = 8;

interface Subject {
  /** The same one is not opened twice. */
  el: HTMLElement | SVGElement;
  /** What must stay in sight: the row, or the thing itself. */
  row: HTMLElement | SVGElement;
  what: Told | Thing;
}

const textOf = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
/** “Demand Dec 2026” is under Demand. */
const headOf = (words: string) => HEAD[words] ?? HEAD[words.replace(/\s(\d{1,2}(–\d{1,2})? )?[A-Z][a-z]{2}\s\d{4}$/, "")];
const meant = (words: string): Told | null => {
  const m = headOf(words);
  return m ? { title: words, ...m } : null;
};

/** From the inside out: a name, what the page marked, a cell with its column, a state. */
export function subjectOf(el: Element | null, pathname: string): Subject | null {
  let state: Subject | null = null;
  if (!el?.closest("#hd-main")) return null;
  for (let e: Element | null = el; e && e.id !== "hd-main"; e = e.parentElement) {
    if (!(e instanceof HTMLElement || e instanceof SVGElement)) continue;
    if (e.matches(OWN)) return null;
    const row = e.closest<HTMLElement>("tr, li") ?? e;
    const own = askMarked(e);
    if (own) return { el: e, row, what: own };
    if (e.matches("a[href], [data-opens]") && !e.matches("tr")) {
      const thing = named(e, pathname);
      if (thing && textOf(e).includes(nameOf(thing))) return { el: e, row, what: thing };
    }
    if (!state && e.matches(".hd-status, .hd-badge")) {
      const said = SAID[textOf(e)];
      if (said) state = { el: e, row, what: { title: textOf(e), tone: said.tone, counts: said.means, source: from("plan") } };
    }
    if (e instanceof HTMLTableCellElement) return ofCell(e, row, pathname) ?? state ?? plain(e, row);
  }
  return state;
}
/** The words over a cell. Looked up when somebody rests on it, so columns may move and hide as they like. */
function over(e: HTMLTableCellElement): string {
  const head = e.closest("table")?.tHead?.rows;
  const cell = head?.[head.length - 1]?.cells[e.cellIndex];
  return cell ? textOf(cell.querySelector(".hd-th-sort") ?? cell) : "";
}
/** A cell of which the page says nothing more: its figure, and what its column means. */
function plain(e: HTMLTableCellElement, row: Subject["row"]): Subject | null {
  const what = e.colSpan === 1 && meant(over(e));
  if (!what || !e.dataset.kind) return null;
  const [text = "", unit] = e.innerText.split("\n").map((s) => s.trim()).filter(Boolean);
  const name = textOf(row.querySelector("th strong, th .hd-link, th .hd-open, th") ?? row);
  return { el: e, row, what: { ...what, of: name, value: text && text.length < 16 ? { text, unit: unit && unit.length < 16 ? unit : undefined } : undefined } };
}
function ofCell(e: HTMLTableCellElement, row: Subject["row"], pathname: string): Subject | null {
  const words = over(e);
  if (e.closest("thead")) {
    const what = meant(words);
    return what && { el: e, row: e, what };
  }
  const first = row.querySelector<HTMLElement>("[data-row]:not(tr)");
  const key = first?.dataset.row;
  const own = key !== undefined && askList(e, key, words);
  if (own) return { el: e, row, what: own };
  if (first && e.contains(first)) {
    const thing = named(first, pathname);
    if (thing) return { el: e, row, what: thing };
  }
  return null;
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
    const down = (e: PointerEvent) => { if (!inCard(e.target)) close(); };
    /** A finger on what does nothing else. */
    const tap = (e: MouseEvent) => {
      if (!(e instanceof PointerEvent) || e.pointerType !== "touch" || !(e.target instanceof Element) || inCard(e.target)) return;
      if (e.target.closest("a, button, input, label, summary, [role=button], [data-opens]") || e.defaultPrevented) return;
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
    addEventListener("click", tap);
    addEventListener("keydown", key, how);
    addEventListener("scroll", close, how);
    document.documentElement.addEventListener("pointerleave", out);
    return () => {
      clearTimeout(rest);
      clearTimeout(shut);
      removeEventListener("pointermove", move, how);
      removeEventListener("pointerdown", down, how);
      removeEventListener("click", tap);
      removeEventListener("keydown", key, how);
      removeEventListener("scroll", close, how);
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
