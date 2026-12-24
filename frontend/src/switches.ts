/**
 * What is not released yet. A page that is off is not in the menu and its address leads to Material Explorer; a part that is
 * off is not on its page, and a link to either is not shown (D016). A release turns `false` into `true` here, and nothing else.
 *
 * To see it before: `VITE_ON=orders,procurement` (or `all`) when the pages are built or served for a trial, and
 * `vi.stubEnv("VITE_ON", "orders")` in a test. The build of a release has no `VITE_ON`.
 */
const RELEASED = {
  overview: false,
  /** Material Plan. */
  plan: false,
  /** MO Readiness. */
  orders: false,
  /** Shortage Analysis. */
  shortages: false,
  procurement: false,
  /** The Excel files of the new lists. */
  excel: false,
  /** “If material changed hands”, in the panel of an order. */
  hands: false,
  /** Ctrl and K finds orders, suppliers and materials that nobody asks for. */
  find: false,
};
export type Switch = keyof typeof RELEASED;

export function isOn(what: Switch): boolean {
  const tried: string[] = (import.meta.env.VITE_ON ?? "").split(",");
  return RELEASED[what] || tried.includes(what) || tried.includes("all");
}
