/** What Ask AI sees of the page that is open, and how long it waits for it. */
import { opened, to } from "../addresses";
import type { RunStep } from "../api/ai";
import { fileOf } from "../api/call";
import { offered } from "../ring/offers";
import { RUN } from "../words/run";

export const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** How long the hand is on its way, presses, and rests, so that eyes can follow. A test has less patience. */
export const PACE = { way: 600, press: 170, rest: 450 };
const LOOK = 60;
/** A page that takes longer is not waited for. */
export const PATIENCE = 20_000;

/** False: nobody wanted it any more, or it took too long. */
export async function until(what: () => boolean, alive: () => boolean, most = PATIENCE): Promise<boolean> {
  for (const end = performance.now() + most; performance.now() < end; await wait(LOOK)) {
    if (!alive()) return false;
    if (what()) return true;
  }
  return false;
}
/** In another tab the browser slows everything down, and nobody would see it. */
export const inSight = (alive: () => boolean) => until(() => document.visibilityState === "visible", alive, Infinity);

/** A page without a list of its own says by what it draws how far it is (hadi-ui: `Loading` and `Failed`). */
function state(): "ready" | "reading" | "fault" {
  const main = document.querySelector("#hd-main");
  if (!main?.childElementCount || main.querySelector(".hd-loading, .nx-scroll[aria-busy=true]")) return "reading";
  return main.querySelector(".hd-empty[role=alert]") ? "fault" : "ready";
}
/** Until the page shows what this address asks for. Empty: it does. Else why not. */
export async function drawn(here: () => string, alive: () => boolean): Promise<string> {
  let twice = false;
  let fault = false;
  const there = await until(() => {
    const list = offered("list");
    const now = !list ? state() : list.at === here() ? list.state : "reading";
    fault = now === "fault";
    if (fault) return true;
    // Seen twice: what comes after it, such as a view that is put on, has begun by then.
    const was = twice;
    twice = now === "ready";
    return twice && was;
  }, alive);
  return fault ? RUN.why.fault : there || !alive() ? "" : RUN.why.late;
}

const parts = (href: string) => {
  const { pathname, searchParams } = new URL(href, "http://nexus");
  searchParams.sort();
  return `${pathname}?${searchParams}`;
};
/** Whichever was chosen first. */
export const sameAddress = (a: string, b: string) => parts(a) === parts(b);
/** The address of a step. `here`: the page as it is, over which the choices come of a run that began on it. */
export function addressOf({ page, at, stays }: RunStep, here: string): string {
  const now = new URL(here, "http://nexus");
  const of = new URLSearchParams(stays && now.pathname === page ? now.search : "");
  if (!("open" in at)) for (const name of ["open", "part"]) of.delete(name);
  for (const [name, value] of Object.entries(at)) if (value) of.set(name, value); else of.delete(name);
  return of.size ? `${page}?${of}` : page;
}

/** Presses the green button of the page, and waits for the file. Empty: the person has it. Null: nobody wanted it any more. Else why not. */
export async function takeExcel(alive: () => boolean, press = (what: () => void) => fileOf(what)): Promise<string | null> {
  // Another file of this page is still being written, and its button does nothing meanwhile.
  if (!(await until(() => !document.querySelector(".nx-excel[aria-busy=true]"), alive))) return alive() ? RUN.why.late : null;
  const button = offered("excel");
  if (!button) return RUN.why.excel;
  if (offered("list")?.count() === 0) return RUN.why.empty;
  const file = press(button);
  if (!file) return RUN.why.empty;
  return file.then(() => "", (e: Error) => RUN.why.file(e.message));
}

// ------------------------------------------------------------------ what a person would press

const MAIN = "#hd-main";
const seen = (e: Element) => e.getClientRects().length > 0;
const all = (css: string) => [...document.querySelectorAll<HTMLElement>(css)].filter(seen);
const says = (css: string, words: string) => all(css).find((e) => (e.textContent ?? "").trim().toLowerCase().startsWith(words.toLowerCase()));
const quoted = (words: string) => `"${words.replace(/["\\]/g, "\\$&")}"`;

function filterOf(label: string, chosen: string): HTMLElement | undefined {
  const named = `[aria-label=${quoted(label)}]`;
  return all(`${MAIN} [role=combobox]${named}`)[0]
    ?? (chosen ? (says(`${MAIN} [role=tab]`, chosen) ?? says(`${MAIN} ${named} :is(button, label, [role=radio])`, chosen)) : undefined)
    ?? (label === "Search" ? all(`${MAIN} input[type=search]`)[0] : undefined)
    ?? says(`${MAIN} .hd-toolbar button, ${MAIN} .hd-pagebar button`, label) // one that is on or off
    // On a small screen, and those that a page has many of, wait behind their button.
    ?? says(`${MAIN} button`, "Filters");
}
/** What the hand points at. Nothing where it is not in sight, such as a row far down: the page goes there all the same. */
export function controlOf({ do: what, page, at, control = "", chosen = "", form, why, report }: RunStep): HTMLElement | undefined {
  switch (what) {
    case "open":
      return all(`.hd-side a[href^=${quoted(`/${page.split("/")[1]}`)}]`)[0];
    case "panel": {
      const key = at.open ?? "";
      const row = all(`${MAIN} [data-opens=${quoted(key)}]`).at(-1);
      return row ?? [...document.querySelectorAll<HTMLElement>(`${MAIN} [data-leads]`)].find((e) => opened(e.dataset.leads!)?.key === key)?.closest<HTMLElement>("tr, li") ?? undefined;
    }
    case "filter":
      return filterOf(control, chosen);
    case "sort":
      return says(`${MAIN} .hd-th-sort`, control);
    case "excel":
      return all(`${MAIN} .nx-excel`)[0];
    case "full":
      return all(`${MAIN} .nx-full`)[0];
    case "form":
      return control ? says(`${MAIN} button`, control) : undefined;
    case "fill":
      return all(why ? `${MAIN} aside form input` : `${MAIN} aside input`)[0];
    // Before it is done: the report itself in the list of them, or nothing.
    case "remove":
      return report ? rowOf(report) : undefined;
    case "bring_back":
      return says(`${MAIN} .nx-mystrip button, ${MAIN} .nx-off-line button`, "Removed");
    case "build":
      return all(`${MAIN} .nx-build`)[0];
    case "look":
      return undefined;
    case "wait":
      return form === "exclude" ? all(`${MAIN} aside form button[type=submit]`)[0] : undefined;
  }
}
const rowOf = (report: string) => all(`${MAIN} a[href=${quoted(to.report(report))}]`)[0]?.closest<HTMLElement>("tr, li") ?? undefined;
/** What a step put on a report, or changed of it (`shows`), or the report itself in the list once it is built. */
export function changedAt(shows: string, report = ""): HTMLElement | undefined {
  if (shows === "new") return rowOf(report);
  if (shows === "name") return all(".hd-topbar h1, .hd-topbar .nx-title, .hd-pagebar .nx-report")[0];
  if (shows === "line") return all(`${MAIN} .nx-foot-says`)[0];
  if (shows === "rows") return all(`${MAIN} .hd-table .hd-group, ${MAIN} .hd-table tbody tr`)[0];
  const mark = document.querySelector<HTMLElement>(`${MAIN} [data-shows=${quoted(shows)}]`) ?? undefined;
  const cell = mark?.closest<HTMLTableCellElement>("td, th");
  return cell ? (cell.closest("table")?.tHead?.rows[0]?.cells[cell.cellIndex] ?? cell) : mark;
}
