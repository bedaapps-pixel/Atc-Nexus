/**
 * Everything that Nexus says of itself, in one piece, for Ask AI: what each page is for and what stands on it, what each
 * column, state and action means, the rules, and the steps of the guide. Nothing is written here: it is gathered from the
 * words that the pages have. `backend/ai/handbook.json` is this, and handbook.test.ts holds the two together.
 */
import { createFormat } from "hadi-ui";
import type { Rules } from "../api/rules";
import type { Right } from "../api/session";
import { FAULT, FINDING, GROUPS, LINE } from "../words";
import { OF_THESE } from "../tells/figures";
import { ORDER_STATE } from "../tells/orders";
import { TO_DO } from "./actions";
import { ORIGIN } from "./buying";
import { ADMIN, COLOURS, EVERYONE, TONES, type Step } from "./guide";
import { START, STATE, TODO, WHY } from "./orders";
import { PAGE } from "./menu";
import { PART } from "./overview";
import { EVERYWHERE, PAGES, type About } from "./pages";
import { GENERAL, MATERIAL, ORDER, SUPPLIER } from "./ring";
import { COUNTS } from "./counts";
import { LINE_MEANS, TITLE, TODO_MEANS } from "./rules";
import { FIGURE, HEAD, PERIOD, type Meant } from "./tells";
import { ACCOUNTS, ROLES, RIGHTS } from "./team";

export interface Entry {
  name: string;
  /** What it is, such as a column or the state of an order. */
  is: string;
  means: string;
}
export interface Handbook {
  /** By their address. `""`: what many pages have. */
  pages: Record<string, About>;
  words: Entry[];
  tasks: { id: string; title: string; right?: Right; steps: { says: string; right?: Right }[] }[];
}

const ended = (said: string) => (/[.?!]$/.test(said) ? said : `${said}.`);
const meant = (m: Meant) => [m.counts, m.rule, `From: ${m.source}.`].filter(Boolean).join(" ");
const said = (step: Step) => step.says.map((x) => (typeof x === "string" ? x : `“${x.is}”`)).join("").trim();
const all = (is: string, of: { label: string; means: string }[]): Entry[] => of.map((x) => ({ name: x.label, is, means: ended(x.means) }));
/** The days in the examples of a rule are those of one plan, and an answer speaks of another. */
const lasting = (value: string) => ended(value.split(/\. /).filter((s) => !/\b\d{4}\b/.test(s)).join(". "));

const HERE: [on: string, name: string, means: string][] = [
  [PAGE.orders, "State", ORDER_STATE.counts ?? ""],
  [PAGE.shortages, "Demand", OF_THESE],
  [ACCOUNTS.title, ACCOUNTS.columns.state, ACCOUNTS.stateMeans],
];

export function handbook(rules: Rules): Handbook {
  const ring = [ORDER, MATERIAL, SUPPLIER, GENERAL].flatMap((of) => Object.values(of)).filter((x): x is { label: string; says: string } => typeof x === "object" && "says" in x && typeof x.says === "string" && "label" in x && typeof x.label === "string");
  const words: Entry[] = [
    ...all("state of an order", Object.values(STATE)),
    ...all("state of an order on the first page", Object.values(PART)),
    ...all("state of a material", GROUPS),
    ...all("state of one material in an order", (Object.keys(LINE) as (keyof typeof LINE)[]).map((k) => ({ label: LINE[k].label, means: LINE_MEANS[k] }))),
    ...all("what to do about a material", Object.values(TO_DO)),
    ...all("what to do about an order", (Object.keys(TODO) as (keyof typeof TODO)[]).map((k) => ({ label: TODO[k].label, means: TODO_MEANS[k] }))),
    ...all("why an order has no day, or no material", Object.values(WHY).map((w) => ({ label: w.says, means: w.means }))),
    ...all("filter by the start of an order", Object.values(START).map((label) => ({ label, means: `${label}, held against the day of the files` }))),
    ...all("what was found in the files", Object.values(FINDING)),
    ...all("what is wrong with the data of a material", Object.entries(FAULT).map(([k, means]) => ({ label: FINDING[k]?.label ?? k, means }))),
    ...all("where a supplier is", Object.values(ORIGIN)),
    // Where one page means something of its own by a head, its `List` says so (`means`).
    ...HERE.map(([on, name, means]) => ({ name, is: `column of “${on}”`, means: ended(means) })),
    ...Object.entries(HEAD).map(([name, m]) => ({ name, is: "column", means: meant(m) })),
    { name: "A column of half months or weeks", is: "column", means: meant(PERIOD) },
    ...Object.entries(FIGURE).map(([k, m]) => ({ name: TO_DO[k as keyof typeof FIGURE].label, is: "figure on the first page", means: meant(m) })),
    ...all("action in the ring", ring.map((x) => ({ label: x.label, means: x.says }))),
    ...all("right of an account", Object.values(RIGHTS)),
    ...all("role of an account", [{ label: Object.values(ROLES).join(", "), means: "What each role may do stands in the table of the rights, which a Super Admin can open. Further rights are given to one person by name" }]),
    ...TONES.map((t) => ({ name: `Colour of ${t.words.join(", ")}`, is: "colour", means: `${t.means} ${COLOURS.says}` })),
    ...COUNTS(rules, createFormat("en-GB", "latn")).flatMap((s) => s.items.map((x) => ({ name: x.label, is: `rule of “${TITLE}”`, means: lasting(x.value) }))),
  ];
  return {
    pages: { ...PAGES, "": EVERYWHERE },
    words: [...new Map(words.map((w) => [`${w.name}|${w.means}`, w])).values()],
    tasks: [...EVERYONE, ...ADMIN].map(({ id, title, right, steps }) => ({ id, title, ...(right && { right }), steps: steps.map((s) => ({ says: said(s), ...(s.right && { right: s.right }) })) })),
  };
}
