/** From what the server keeps of a conversation to what is drawn of it: every figure and every name is put in here. */
import type { Format } from "hadi-ui";
import { isOpen as isReleased, opened, to, type Thing } from "./addresses";
import type { Answered, Asked, Drawn, From, Place, Put, Shown } from "./api/ai";
import { quantity } from "./quantity";
import { rangeOf } from "./range";
import { nameOf } from "./ring/things";
import { AI } from "./words/ask";

const SYMBOL = /\[\[\s*([a-zA-Z]{1,2}\d+)(\.name)?\s*\]\]/g;
const ARABIC = /[\u0600-\u06ff]/;
/** A piece that reads from left to right, inside words that go the other way. */
const apart = (said: string) => `\u2066${said}\u2069`;
/** Nothing in a name is read as a sign of the text around it. */
const asWords = (said: string) => said.replace(/\[/g, "(").replace(/\]/g, ")").replace(/\|/g, "/").replace(/[*`]/g, "");

const isDrawn = (x: Put): x is Drawn => "series" in x;
const isShown = (x: Put): x is Shown => "what" in x;

/** The page on which a name is opened. A person and what has no page of its own have none. */
function pageOf(x: Extract<Put, { label: string }>): string | null {
  switch (x.kind) {
    case "order":
      return to.order(x.label);
    case "material":
      return x.uom ? to.material({ code: x.label, uom: x.uom }) : to.materials({ q: x.label });
    case "supplier":
      return to.supplier(`supplier:${x.label}`);
    case "po":
    case "transfer":
      return to.procurement({ q: x.label });
    case "sec":
      return to.orders({ view: "all", q: x.label });
    case "report":
      return to.mine();
    case "page":
      return isReleased(x.href) ? x.href : null;
    case "person":
      return null;
  }
}

/** “Before Dec 2026” and “Not known” stand where a day or a month could: a browser would read a day out of the first. */
export const isWords = (value: number | string, kind: string) => (kind === "date" || kind === "month") && !/^\d/.test(String(value));
/** `without`: so many rows are not in a total, since nobody knows their figure. */
export function figure({ value, kind, unit, without }: { value: number | string | null; kind: string; unit: string; without?: number }, format: Format): string {
  if (without) return `${figure({ value, kind, unit }, format)} ${AI.without(without, format)}`;
  if (value === null) return AI.notKnown;
  if (isWords(value, kind)) return String(value);
  if (kind === "date") return format.date(String(value));
  if (kind === "month") return format.month(String(value));
  const said = typeof value === "number" ? quantity(value) : value;
  return unit === "%" ? `${said}%` : unit ? `${said} ${unit}` : said;
}

/** The library reads no link inside bold words, so they are bold before it and after it. */
const boldBesideLinks = (inner: string) => inner.split(/(\[[^\]]+\]\([^)\s]+\))/).map((part, i) => (i % 2 ? part : part.trim() ? `**${part}**` : part)).join("");

/** The answer in Markdown, with the figures of Nexus and a link on every name. What is drawn stands below the words. */
export function filled({ text, places }: Pick<Answered, "text" | "places">, format: Format): string {
  const turns = ARABIC.test(text) ? apart : (said: string) => said;
  const said = text.replace(SYMBOL, (_, symbol: string, name?: string) => {
    const x = places[symbol];
    if (!x || isDrawn(x) || isShown(x)) return "";
    if (!("label" in x)) return turns(figure(x, format));
    if (name) return turns(asWords(x.name ?? x.label));
    const href = pageOf(x);
    return href ? `[${turns(asWords(x.label))}](${href})` : turns(asWords(x.label));
  });
  return said.replace(/\*\*(.+?)\*\*/g, (_, inner: string) => boldBesideLinks(inner)).replace(/\n{3,}/g, "\n\n").trim();
}

/** What stands under the words of an answer, in its order: charts, files, proposals, pages and messages. */
export const beneath = ({ text, places }: Pick<Answered, "text" | "places">): { symbol: string; of: Drawn | Shown }[] =>
  [...new Set([...text.matchAll(SYMBOL)].map((m) => m[1]!))].flatMap((symbol) => {
    const of = places[symbol];
    return of && (isDrawn(of) || isShown(of)) ? [{ symbol, of }] : [];
  });

/** One figure of an answer, in its card. */
export interface Figure {
  label: string;
  value: string;
  note: string;
}
/** What follows the figures, in the order of the answer: words under their own head, or a table. */
export type Piece = { head: string; words: string } | { cells: { text: string; figure: boolean }[][] };
/** An answer in the order in which it is shown. The words are Markdown; of the first step `words` says it and `head` is “First step” in its language. */
export interface Parts {
  says: string;
  figures: Figure[];
  pieces: Piece[];
  step: { head: string; words: string } | null;
}
const FIGURE = /^=\s*([^|]+)\|([^|]+)(?:\|(.*))?$/;
const FIRST_STEP = /^(First step|أول خطوة)\s*:\s*(.*)$/;
const HEAD = /^[^:|[\]]{1,60}:$/;
const RULE = /^\|[\s:|-]+\|?$/;
const LIST = /^(?:[-*•]|\d{1,2}[.)])\s/;
const cellsOf = (line: string) => line.replace(/^\||\|$/g, "").split("|").map((x) => x.trim());

/** The provider writes the parts one behind the other (backend/ai/prompt.py). What it writes in no such form stays words, so nothing is lost. */
export function partsOf({ text, places }: Pick<Answered, "text" | "places">, format: Format): Parts {
  const put = (said: string) => filled({ text: said, places }, format);
  const bare = (said: string) => said.replaceAll("**", "").trim();
  const out: Parts = { says: "", figures: [], pieces: [], step: null };
  let says: string[] | null = [];
  let words: { head: string; lines: string[] } | null = null;
  let table: string[] = [];
  const ends = () => {
    const said = put(words?.lines.join("\n") ?? "");
    if (said) out.pieces.push({ head: words!.head, words: said });
    if (table.length)
      out.pieces.push({ cells: table.filter((line) => !RULE.test(line)).map((line) => cellsOf(line).map((x) => ({ text: put(x), figure: /^\[\[a\d+\]\]$/.test(x) && (places[x.slice(2, -2)] as { kind?: string } | undefined)?.kind === "number" }))) });
    words = null;
    table = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const [of, step] = [FIGURE.exec(line), FIRST_STEP.exec(bare(line))];
    const head = HEAD.test(bare(line)) && !(says && !says.length); // the first line is the answer, whatever it ends with
    const apart = of || step || line.startsWith("|") || head || LIST.test(line);
    if (says && line && !apart) { says.push(line); continue; }
    if (says && !line && !says.length) continue;
    if (says) { out.says = put(says.join("\n")); says = null; }
    if (of) { ends(); out.figures.push({ label: bare(put(of[1]!)), value: bare(put(of[2]!)), note: put(of[3] ?? "") }); }
    else if (step) { ends(); out.step = { head: step[1]!, words: put(step[2]!).replace(/^\p{Ll}/u, (x) => x.toUpperCase()) }; } // it stands as a line of its own
    else if (line.startsWith("|")) { if (words) ends(); table.push(line); }
    else if (head) { ends(); words = { head: bare(line).slice(0, -1), lines: [] }; }
    else if (line || words) {
      if (table.length) ends();
      (words ??= { head: "", lines: [] }).lines.push(raw);
    }
  }
  if (says) out.says = put(says.join("\n"));
  ends();
  return out;
}
/** The words of an answer to copy or to read aloud: whole, without the signs that only draw it. */
export function plainOf(of: Pick<Answered, "text" | "places">, format: Format): string {
  const { says, figures, pieces, step } = partsOf(of, format);
  return [
    says,
    figures.map((x) => `${x.label}: ${x.value}${x.note && ` ${x.note}`}`).join("\n"),
    ...pieces.map((x) => ("cells" in x ? x.cells.map((row) => row.map((c) => c.text).join(" | ")).join("\n") : [x.head && `${x.head}:`, x.words].filter(Boolean).join("\n"))),
    step && `${step.head}: ${step.words}`,
  ].filter(Boolean).join("\n\n").replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1").replace(/[*`\u2066\u2069]/g, "");
}
/** Whether an answer reads from right to left. */
export const isArabic = (said: string) => ARABIC.test(said);

/** The page the figures were read on, for the same months. */
export function sourceOf({ table, page, shown, months, start }: From) {
  if (table === "order") return { label: shown, note: "", href: to.order(shown) };
  if (table === "what_if") return { label: page, note: shown };
  return { label: page, note: shown, href: to.table(table, start ? rangeOf(start, months) : months) };
}

/** Behind “You: ” an Arabic question would be read from the left. */
export const question = (said: string) => (ARABIC.test(said) ? `\u2067${said}\u2069` : said);

export const isOpen = (x: Asked | undefined) => x?.state === "waiting" || x?.state === "working";

/**
 * What a question is about: the page by its address without the first stroke, and the order, material or supplier that was pointed at, else the one whose panel
 * is open. `label`: what the person knows it by.
 */
export function placeOf(pathname: string, search: string, pointed?: Thing): { place: Place; label: string | null } {
  const page = pathname.slice(1);
  const of = pointed ?? opened(pathname + search);
  const at = new URLSearchParams(search);
  const board = pathname === to.overview() && at.get("view") === "mine" && !at.has("of") ? { board: true as const } : {};
  return of ? { place: { page, kind: of.kind, id: of.key }, label: nameOf(of) } : { place: { page, ...board }, label: null };
}
