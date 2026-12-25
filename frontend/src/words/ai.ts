/** The words of the assistant and of its settings. */
export const AI = {
  name: "Ask AI",
  open: "Ask AI (Ctrl and I)",
  first: "Ask about orders, materials and suppliers, in Arabic or English. It reads the plan in use, and changes nothing.",
  stoppedAt: "It did not answer",
  files: (cutoff: string) => `Files of ${cutoff}`,
  older: (cutoff: string) => `Files of ${cutoff}, no longer the plan in use`,
  notKnown: "not known",
};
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
export const FIRST: Record<string, string[]> = {
  overview: ["What needs me today?", "Which suppliers hold the most orders?", "What has to be bought first?"],
  orders: ["Which orders can start now?", "Why do the late orders wait?", "Which one answer frees the most orders?"],
  materials: ["What runs short first?", "What is on quality hold and needed?", "Which materials have data to be put right?"],
  plan: ["Which materials go below zero next month?", "What arrives this month?"],
  shortages: ["Which shortages stop the most orders?", "What has nobody ordered yet?"],
  procurement: ["Whom do I call first?", "Which deliveries are late, and by how much?"],
  order: ["Why does this order wait?", "What has to arrive first, and by when?"],
  material: ["Why is this short?", "Which orders wait for it?", "When does it run out?"],
  supplier: ["What is late here?", "Which orders wait for this supplier?"],
};
export const OTHER_PAGES = FIRST.overview!;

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
  columns: { person: "Person", role: "Role", on: "Ask AI", files: "Excel and PDF", asks: "Questions this month", cost: "Cost this month" },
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
