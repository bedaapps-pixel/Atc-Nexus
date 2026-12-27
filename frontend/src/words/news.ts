/**
 * What is new in Nexus, for the people who work with it (News.tsx). Every release that changes anything they could notice
 * has its entry here, on top, in the words of their work: what they can do now and where, and not how it was built. The
 * check `release` refuses a release without one (scripts/says-news.py; docs/release.md, "What each release tells").
 */
import type { Right } from "../api/session";
import { to } from "../addresses";
import { AI } from "./ask";
import { SHAPES } from "./dates";
import { MINE } from "./dashboard";
import { SHARE } from "./ai";
import { PAGE } from "./menu";
import { NOTES } from "./marks";
import { VIEW } from "./plans";
import { RESCUE } from "./rescue";
import { REPLY } from "./reply";
import { RING } from "./ring";
import { SCREEN } from "./screen";
import { SIZE } from "./size";

export const NEWS = {
  title: "What’s new",
  open: (page: string) => `Open ${page}`,
};

export interface Note {
  title: string;
  /** One sentence or two. */
  text: string;
  /** The page it stands on: its sign, and the way there. Left out for what stands everywhere. */
  page?: keyof typeof PAGE;
  /** Another address of that page than its first. */
  href?: string;
  /** Only whoever has it is told. */
  right?: Right;
}
export interface Release {
  /** When it was made ready, by the clock of the plant. Each is later than the one below it, and none is used twice: what a person has seen is kept by it. */
  at: string;
  notes: Note[];
  /** In place of notes: why nobody who works with Nexus would notice this one. Nobody is shown it. */
  quiet?: string;
}

/** Whoever was here before Nexus told what is new is told of what came after this. */
export const BEGAN = "2026-12-26T17:23";

/** The newest first. */
export const RELEASES: Release[] = [
  {
    at: "2026-12-27T16:20",
    notes: [
      { title: "Wide tables are easier to follow", text: "In a table of many columns a thin line stands between them and a stronger one where a month begins, the headings are darker, and the figures a little bolder.", page: "materials" },
    ],
  },
  {
    at: "2026-12-27T14:10",
    notes: [
      { title: "Long lists move smoothly", text: "In Material Explorer, MO Readiness, Shortage Analysis, Procurement and Material Plan, scrolling asks a quarter or less of your computer than before, and the rows stay where you see them.", page: "materials" },
      { title: "Search and filters answer sooner", text: "The rows follow each letter you type with less than half the wait, and choosing in one filter no longer holds up the others.", page: "materials" },
      { title: "MO Readiness opens sooner", text: "Its list is half as long on the line, so on a slow connection it is there about a second earlier.", page: "orders" },
    ],
  },
  {
    at: "2026-12-27T12:40",
    notes: [{ title: "“Keep editing” keeps what you wrote", text: "When you leave a form and then press “Keep editing” twice, it stays open with your words." }],
  },
  {
    at: "2026-12-27T11:15",
    notes: [
      { title: "The tick boxes stay in sight", text: "Move a list sideways and the box of each row now stays beside its code or its order, in Material Explorer, MO Readiness and Shortage Analysis.", page: "materials" },
      { title: "Unfold a requirement wherever you are", text: "On a computer the arrow before a row of Requirements stays too, and what it unfolds stands beside it in sight.", page: "reports", href: to.report("requirements") },
    ],
  },
  {
    at: "2026-12-27T01:50",
    notes: [
      { title: `${AI.name} builds you a report of your own`, text: "Press “New report” over the list and say what a row is and what stands over it. It is built before your eyes, and Nexus works out every figure.", page: "reports", right: "assistant" },
      { title: "A new one in the place of an old one", text: "Say in one sentence which report goes and what comes instead. The new one is there before the old one leaves your list, and Undo takes both back.", page: "reports", right: "assistant" },
      { title: "Show a report to everyone", text: "“For everyone” over a report that you changed or had built gives it to all your colleagues like this. “Only me” takes it back.", page: "reports", right: "accounts" },
      { title: "Figures and charts over Requirements", text: "The longest report has them now, too. They go along with the search and the filters.", page: "reports", href: to.report("requirements"), right: "assistant" },
    ],
  },
  {
    at: "2026-12-26T23:30",
    notes: [
      { title: `${AI.name} changes a report while you watch`, text: "Open a report and say which columns, order, colours, bars or charts you want: each comes before your eyes. Only you see it so, and Undo takes it back.", page: "reports", right: "assistant" },
      { title: "Take a report off your list", text: `Tell ${AI.name} which one you do not need. “Removed” over the list has it, and brings it back at any time.`, page: "reports", right: "assistant" },
      { title: "Nexus tells you what is new", text: "After an update this window opens once and says what you can do now. All of it stays in the menu of your account, under “What’s new”." },
    ],
  },
  {
    at: "2026-12-26T16:45",
    notes: [
      { title: "See what changed since the plan before", text: "A sign beside an order or a material says whether it got better, got worse or is new. Rest on it to see how it stood before.", page: "orders" },
      { title: "Follow what matters to you", text: `Press the star beside an order or a material. ${PAGE.following} keeps them together, and you get a notice when a new plan changes one.`, page: "following" },
      { title: "Notes of the team", text: `The panel of an order or a material has “${NOTES.title}”, which everybody reads. They stay when a new plan comes.`, page: "materials" },
    ],
  },
  {
    at: "2026-12-26T02:24",
    notes: [
      { title: `${AI.name} works on the page`, text: "Ask it to do something, and it does it before your eyes. You can stop it at any step, and the last press is yours.", right: "assistant" },
      { title: `${AI.name} keeps your chats`, text: `Go back to an earlier chat, or show one answer to a colleague with “${SHARE.title}”.`, right: "assistant" },
      { title: "A dashboard of your own", text: `Choose the cards you want to see each morning under ${MINE.view}, arrange them, and show the page to colleagues.`, page: "overview", href: to.dashboard() },
    ],
  },
  {
    at: "2026-12-25T23:47",
    notes: [
      { title: "Orders over the dates", text: `“${SHAPES.timeline}” on ${PAGE.orders} shows when each order starts and when its missing material comes.`, page: "orders" },
      { title: "Materials as a map of colours", text: `“${SHAPES.map}” on ${PAGE.materials} shows from which week on a material runs short.`, page: "materials" },
      { title: VIEW.plans, text: "Pull the slider to see what was short in each plan, and whether it gets better.", page: "shortages", href: to.shortages({ view: "plans" }) },
      { title: SCREEN.title, text: `${PAGE.overview} in large letters, turning by itself, for a television or a meeting.`, page: "overview" },
    ],
  },
  {
    at: "2026-12-25T22:09",
    notes: [
      { title: "The pages tell their story", text: "Press the open book on a page: it says what is happening on the page now, what that means and what there is to decide." },
      { title: "Rest on a figure to understand it", text: "A card says what it counts and where it comes from." },
    ],
  },
  {
    at: "2026-12-25T21:11",
    notes: [
      { title: "Lists as you like them", text: "Choose the columns and their widths, and tick several choices in one filter. A page is as you left it when you come back." },
    ],
  },
  {
    at: "2026-12-25T19:36",
    notes: [
      { title: RESCUE.open, text: "The panel of an order says step by step what would free it, and by which day.", page: "orders" },
      { title: REPLY.open, text: "In the panel of a supplier, paste what they wrote, and Nexus finds the days they promise for each delivery.", page: "procurement", right: "assistant" },
    ],
  },
  {
    at: "2026-12-25T18:30",
    notes: [{ title: SIZE.title, text: "Make the letters larger and give the rows more room, in the menu of your account." }],
  },
  {
    at: "2026-12-25T16:03",
    notes: [{ title: RING.title, text: "Press the wheel of the mouse on an order, a material or a supplier: what you can do about it opens around the pointer." }],
  },
  {
    at: "2026-12-25T15:16",
    notes: [
      { title: "Eight reports", text: "Each can be filtered, and kept as a view of your own.", page: "reports" },
      { title: "Tasks for the team", text: "Give somebody a task about an order, a material or a supplier, and see when it is done.", page: "tasks" },
    ],
  },
];
