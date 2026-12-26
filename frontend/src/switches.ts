/**
 * What is not released yet. A page that is off is not in the menu and its address leads to Material Explorer; a part that is
 * off is not on its page, and a link to either is not shown (D016). A release turns `false` into `true` here, and nothing else.
 *
 * `VITE_ON=orders,procurement` (or `all`) stands in place of what is released, when the pages are built or served for a trial,
 * and `vi.stubEnv("VITE_ON", "orders")` in a test: only these are on. The build of a release has no `VITE_ON`.
 */
const RELEASED = {
  overview: true,
  /** Material Plan. */
  plan: true,
  /** MO Readiness. */
  orders: true,
  /** Shortage Analysis. */
  shortages: true,
  procurement: true,
  /** The Excel files of the new lists. */
  excel: true,
  /** “If material changed hands”, in the panel of an order. */
  hands: true,
  /** Ctrl and K finds orders, suppliers and materials that nobody asks for. */
  find: true,
  /** Settings: the list of excluded materials, and how Nexus counts. */
  settings: true,
  /** “Written twice?” on Data: a need that stands in an order and in a reservation. */
  twice: true,
  /** Reports (T090). */
  reports: true,
  /** The team (T127): accounts, activity, errors that happened, tasks, and the guide. */
  team: true,
  /** Ask AI. Without a key on the server it says that it is not there. */
  assistant: true,
  /** Ask AI puts cards and slicers on My dashboard, so its page offers to ask. */
  adds: true,
  /** The action ring over every page, and its macros. */
  ring: true,
  /** “Earlier plans” on Shortage Analysis (T142). */
  plans: true,
  /** The large screen (T143). */
  screen: true,
  /** What changed since the plan before, the stars with their page, and the notes of the team. */
  marks: true,
  /** “This morning”, above the first page. */
  morning: true,
  /** “Rescue plan”, in the panel of an order. */
  rescue: true,
  /** “Read their reply”, in the panel of a supplier, and what they promised. */
  reply: true,
  /** “What looks odd” in new files, on Data. */
  odd: true,
  /** “Likely late”, the third view of Procurement. */
  likely: true,
  /** The microphone of Ask AI. A Super Admin opens it in its settings. */
  voice: true,
};
export type Switch = keyof typeof RELEASED;

export function isOn(what: Switch): boolean {
  const tried: string | undefined = import.meta.env.VITE_ON;
  return tried === undefined ? RELEASED[what] : tried === "all" || tried.split(",").includes(what);
}
