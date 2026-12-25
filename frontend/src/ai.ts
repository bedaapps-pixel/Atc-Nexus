/** From what the server keeps of a conversation to what is drawn of it: every figure and every name is put in here. */
import type { Format } from "hadi-ui";
import { to } from "./addresses";
import type { Answered, Asked, Drawn, From, Place, Put, Shown } from "./api/ai";
import { quantity } from "./quantity";
import { rangeOf } from "./range";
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
    case "person":
      return null;
  }
}

/** `without`: so many rows are not in a total, since nobody knows their figure. */
export function figure({ value, kind, unit, without }: { value: number | string | null; kind: string; unit: string; without?: number }, format: Format): string {
  if (without) return `${figure({ value, kind, unit }, format)} ${AI.without(without, format)}`;
  if (value === null) return AI.notKnown;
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

/** The page the figures were read on, for the same months. */
export function sourceOf({ table, page, shown, months, start }: From) {
  if (table === "order") return { label: shown, note: "", href: to.order(shown) };
  if (table === "what_if") return { label: page, note: shown };
  return { label: page, note: shown, href: to.table(table, start ? rangeOf(start, months) : months) };
}

/** Behind “You: ” an Arabic question would be read from the left. */
export const question = (said: string) => (ARABIC.test(said) ? `\u2067${said}\u2069` : said);

export const isOpen = (x: Asked | undefined) => x?.state === "waiting" || x?.state === "working";

const PAGES: Record<string, string> = { "/orders": "order", "/materials": "material", "/plan": "material", "/procurement": "supplier" };
/** What stands on the page: the page itself, and the order, material or supplier whose panel is open. `label`: what the person knows it by. */
export function placeOf(pathname: string, search: string): { place: Place; label: string | null } {
  const page = pathname.split("/")[1] ?? "";
  const open = new URLSearchParams(search).get("open");
  const kind = PAGES[pathname] as Place["kind"];
  if (!open || !kind) return { place: { page }, label: null };
  const label = kind === "material" ? open.slice(0, open.lastIndexOf("|")) : kind === "supplier" ? open.slice(open.indexOf(":") + 1) : open;
  return { place: { page, kind, id: open }, label };
}
