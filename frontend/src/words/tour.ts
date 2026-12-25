/** The tour at the first sign-in: five things, in the order of a morning. What it calls by name has that name from where the button has it. */
import { ACTIONS } from "./actions";
import { COPY } from "./buying";
import { ACCOUNT, PAGE } from "./menu";
import { STATE } from "./orders";

export const TOUR = {
  menu: "Show the tour",
  of: (n: number, all: number) => `${n} of ${all}`,
  back: "Back",
  next: "Next",
  skip: "Skip the tour",
  done: "Start working",
  missing: "The tour could not be opened. Load the page again, then try once more.",
  /** Under the last step. */
  again: "This tour stands in the menu of your account too, under “Show the tour”.",
};

export const SAYS = {
  day: { title: "Begin the day here", text: `${PAGE.overview} says how many orders can start, what is missing and which deliveries are late. Press a number, and the list behind it opens.` },
  orders: { title: "See what each order waits for", text: `Every tab is a state, such as ${STATE.ready.label} or ${STATE.short.label}. Press the name of an order: beside the list stands what holds it, and what to do about it.` },
  suppliers: { title: "Know whom to call and what to buy", text: `Here stands each step, such as ${ACTIONS.late.label}, under the supplier who has to answer. ${COPY.open} beside a name has the words ready to copy.` },
  files: { title: "Check how old the figures are", text: "Nexus counts with files from Odoo. This line says of which day they are, and turns amber when they are too old." },
  /** Added for whoever may do that. */
  upload: `New ones go in on the page ${PAGE.data}.`,
  find: { title: "Find anything, and find help", desk: `Ctrl and K finds an order, a material or a supplier from every page. The menu of your account, under your letters, has the ${ACCOUNT.guide} with each task step by step, and light or dark.`, phone: `The search at the top finds an order, a material or a supplier from every page. The menu beside it has your account, with the ${ACCOUNT.guide} and light or dark.` },
};
