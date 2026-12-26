/** The words of the assistant, of what it makes, and of its settings. */
import type { Format } from "hadi-ui";
import type { Regular } from "../api/ai";

/** Why a question got no answer: `Ask.why` of the server. */
export const WHY: Record<string, string> = {
  no_plan: "There is no plan yet, so there is nothing to ask about.",
  plan: "The plan changed while it was answering. Ask again, about the new one.",
  declined: "It does not answer this question. Say it in another way, or look it up on the page.",
  long: "The answer became too long. Ask for a part of it.",
  steps: "It looked in many places and found no answer. Ask for one thing at a time.",
  unsure: "What it wrote did not hold against the figures of Nexus, so it is not shown. Ask in another way.",
  month: "The limit of this month was reached while it was answering.",
  not_allowed: "The assistant is not open for your account any more.",
  away: "The assistant could not be reached. Try again in a minute.",
  key: "The assistant does not work at the moment. A Super Admin finds the reason in its settings.",
  credit: "The assistant does not work at the moment. A Super Admin finds the reason in its settings.",
  fault: "Nexus could not do that. Try again.",
};
/** First questions, for what stands on the page. A press puts them in the box, and sends nothing. */
/** Whoever does not understand a page can begin here. */
export const PAGE_ASKS = "What is this page for?";
export const FIRST: Record<string, string[]> = {
  overview: ["What needs me today?", "Which suppliers hold the most orders?", "What has to be bought first?", "Make me slides for the planning meeting.", PAGE_ASKS],
  /** My dashboard. */
  board: ["Put late delivery lines by supplier here.", "Add a table of what the orders wait for: order, material, supplier, delivery due.", "Add a slicer by product group.", "What needs me today?", PAGE_ASKS],
  orders: ["Which orders can start now?", "Why do the late orders wait?", "Which one answer frees the most orders?", "What changed since the last files?", "Open what starts in the next 30 days and take it as Excel.", PAGE_ASKS],
  materials: ["What runs short first?", "What is on quality hold and needed?", "Which materials have data to be put right?", "Send me what is short as Excel every day at seven.", PAGE_ASKS],
  plan: ["Which materials go below zero next month?", "What arrives this month?", PAGE_ASKS],
  shortages: ["Which shortages stop the most orders?", "What do we still have to order?", "Tell me when something new runs short.", "Make me an Excel and a PDF of what is short.", PAGE_ASKS],
  procurement: ["Whom do I call first?", "Which deliveries are late, and by how much?", "Draw the late lines of each supplier.", PAGE_ASKS],
  order: ["Why does this order wait?", "What has to arrive first, and by when?", "What if it starts a week later?"],
  material: ["Why is this short?", "Which orders wait for it?", "When does it run out?"],
  supplier: ["What is late here?", "Which orders wait for this supplier?", "Write them a message about what is late.", "Give me a task to call them."],
};
export const OTHER_PAGES = [PAGE_ASKS, "What needs me today?", "What has to be bought first?"];
/** What stands under an answer. */
export const SHOWS = {
  /** This page was opened before the version that made the answer. */
  newer: "Nexus has a newer version than this page, and this part of the answer needs it. Before you load it, send or save what you have begun on the page.",
  broke: "This answer cannot be shown here. Before you load Nexus again, send or save what you have begun on the page.",
  load: "Load Nexus again",
  take: (title: string, kind: string) => `Take ${title} as ${kind}`,
  rows: (n: number, format: Format) => format.count(n, { one: "row", other: "rows" }),
  open: "Open the page",
  left: (what: string[]) => `The page cannot filter by ${what.join("; ")}, so it shows more.`,
  message: "Message",
  notSent: (who: string) => (who ? `For ${who}. Nexus does not send it.` : "Nexus does not send it."),
  copy: "Copy the message",
  copied: "The message is copied.",
  step: { supplier: "Open the message", order: "Open what is wrong", purchase: "Open the request", hold: "Open the material", verify: "Open the totals", rescue: "Rescue plan" },
  act: {
    report: { is: "Report by itself", press: "Send it to me" },
    alert: { is: "Alert", press: "Tell me" },
    task: { is: "Task", press: "Give the task" },
    view: { is: "View", press: "Keep the view" },
    exclude: { is: "Exclude from Nexus", press: "Exclude" },
    count_again: { is: "Bring back", press: "Bring back" },
  },
  task: "Open the task",
  list: "Excluded materials",
  regular: "Everything that comes to me",
  view: (name: string) => `“${name}” stands with your views of that page.`,
};

/** The conversations of a person, and what stands around an answer. */
export const TALKS = {
  open: "Chats",
  title: "Your chats",
  fresh: "New chat",
  full: "Full screen",
  beside: "Beside the page",
  back: "Back to the chat",
  search: "Search your chats",
  none: "No chat yet",
  noneMeans: "Each chat stands here under its subject. One that is not pinned goes 30 days after it was last used.",
  noneFits: "No chat has these words",
  failed: "Your chats could not be read",
  writing: "Writing the answer",
  noAnswer: "No answer",
  groups: { pinned: "Pinned", shared: "Shared with you", today: "Today", yesterday: "Yesterday", earlier: "Earlier" },
  about: (what: string) => `About ${what}`,
  found: (n: number) => `${n} found`,
  more: (title: string) => `More for ${title}`,
  pin: "Pin",
  unpin: "Unpin",
  pinned: "The chat is pinned. It stays until you unpin it.",
  unpinned: "The chat is not pinned any more. It stays for 30 days.",
  rename: "Rename",
  renameTitle: "Rename the chat",
  name: "Name",
  nameMost: 70,
  noName: "Write a name.",
  save: "Save the name",
  remove: "Delete",
  removeAsks: (title: string) => `Delete “${title}”?`,
  removeMeans: "The chat and its answers are gone for good, also for colleagues you shared an answer with. Files, reports, alerts and tasks made from it stay.",
  removeIt: "Delete the chat",
  removed: "The chat is deleted.",
};
export const LENGTH = { label: "How long the answers are", short: "Short", detailed: "Detailed" };
/** Around an answer. */
export const AROUND = {
  next: "Ask next",
  page: { one: "page", other: "pages" },
  share: "Share this answer",
};
export const SHARE = {
  title: "Share this answer",
  means: "They see this question and this answer alone. Your files, and what waits for your press, stay with you.",
  who: "Who sees it",
  failed: "Your colleagues could not be read",
  nobody: "Nobody else may use Ask AI yet, so there is nobody to share with. A Super Admin opens it for them in Settings.",
  save: (n: number) => (n === 0 ? "Share" : n === 1 ? "Share with 1 person" : `Share with ${n} people`),
  stop: "Stop sharing it",
  done: (n: number) => (n === 0 ? "Nobody sees this answer any more." : n === 1 ? "One person sees this answer." : `${n} people see this answer.`),
  from: (who: string) => `${who} shared this answer with you.`,
};

/** The page of what comes to a person by itself. */
export const MINE = {
  tab: "Comes to me",
  title: "Comes to me by itself",
  says: "Nexus puts them in your notices. Ask for a new one in Ask AI, or for a change in one: “Send me what is missing as Excel every day at seven.”",
  off: "What makes them does not run on the server at the moment, so nothing comes. A Super Admin finds the reason in Settings.",
  failed: "This could not be read",
  regulars: "Reports and alerts",
  noun: { one: "report or alert", other: "reports and alerts" },
  none: "Nothing comes by itself yet",
  noneMeans: "Ask for it in Ask AI, such as “Tell me after every new plan which orders became worse”.",
  ask: "Ask AI",
  columns: { title: "Name", kind: "Kind", what: "What it holds", when: "When", files: "Files", last: "Last time", next: "Next", on: "On", more: "Change" },
  kind: { report: "Report", alert: "Alert" },
  every: "After every new plan",
  asked: "Only when I ask",
  daily: (hour: string) => `Every day at ${hour}`,
  on: (days: string[], hour: string) => `${days.join(", ")} at ${hour}`,
  turn: (title: string) => `${title} comes`,
  turned: (title: string, on: boolean) => (on ? `“${title}” comes again.` : `“${title}” does not come any more. It stays here.`),
  now: (title: string) => `Make ${title} now`,
  making: (title: string) => `“${title}” is being made. It comes into your notices.`,
  made: "Being made",
  time: (title: string) => `Change when ${title} comes`,
  remove: (title: string) => `Remove ${title}`,
  removeAsks: (title: string) => `Remove “${title}”?`,
  removeMeans: "It does not come any more. Files that were made already stay for their 30 days.",
  removeIt: "Remove it",
  removed: (title: string) => `“${title}” is removed.`,
  papers: "Files made for you",
  papersNoun: { one: "file", other: "files" },
  papersMean: "Each file is kept for 30 days, and only you can take it.",
  noPapers: "No file yet",
  paperColumns: { title: "Name", at: "Made", cutoff: "Files of", rows: "Rows", take: "Take it" },
};
export const LAST: Record<Exclude<Regular["last"], "">, { says: string; tone: "success" | "neutral" | "warning" | "danger" }> = {
  sent: { says: "Came", tone: "success" },
  quiet: { says: "Nothing new", tone: "neutral" },
  no_plan: { says: "No plan was in use", tone: "warning" },
  not_allowed: { says: "Your rights do not allow it", tone: "danger" },
  failed: { says: "Did not work", tone: "danger" },
};
/** 0 is Monday, as the server counts. */
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const WHEN = {
  title: (title: string) => `When “${title}” comes`,
  how: "When",
  plan: "After every new plan",
  days: "On days, at an hour",
  asked: "Only when I ask, here or in Ask AI",
  which: "Days",
  hour: "Hour",
  hourHint: "In the time of the plant.",
  save: "Save",
  cancel: "Cancel",
  saved: (title: string) => `When “${title}” comes is changed.`,
};

export const AI_SETTINGS = {
  title: "Ask AI",
  failed: "The settings of the assistant could not be read",
  limits: "Limits",
  month: "Dollars a month, everybody together",
  monthHint: "0 closes it for everybody.",
  day: "Questions a day, one person",
  dayHint: "Every person has as many.",
  none: "No limit",
  save: "Save the limits",
  saved: "The limits are changed.",
  spent: (spent: string, most: string | null) => (most === null ? `${spent}, without a limit` : `${spent} of ${most}`),
  used: "Spent this month",
  asked: (n: string) => `${n} asked this month`,
  rated: (good: string, wrong: string) => `${good} answers were called right, ${wrong} wrong`,
  state: "The assistant",
  people: "Who may ask",
  search: "Name",
  columns: { person: "Person", role: "Role", on: "Ask AI", files: "Files", asks: "Questions this month", cost: "Cost this month" },
  withRole: "With the role",
  on: (name: string) => `Ask AI for ${name}`,
  opened: (name: string) => `Ask AI is open for ${name}.`,
  closed: (name: string) => `Ask AI is closed for ${name}.`,
  yes: "Yes",
  no: "No",
  foot: "What it costs is counted by Nexus from the prices of the provider.",
  noneFits: "Nobody fits",
};
export const QUESTIONS = { one: "question", other: "questions" };
/** What it says of itself: `there` and `trouble` of the server. */
export const AI_STATE = {
  works: "It answers",
  off: "Its program does not run on the server",
  none: "It has no key yet. The key is put in on the server, and never here",
  key: "The provider does not take its key",
  credit: "The balance at the provider is used up",
};
