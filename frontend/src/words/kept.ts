/** The words of the kept views (R047), the same on every page that has them. */
const and = (some: string[]) => (some.length > 1 ? `${some.slice(0, -1).join(", ")} and ${some.at(-1)}` : some[0]!);

export const KEPT = {
  views: "Views",
  /** Said to who hears the button; `on`: the one the page is set up by. */
  button: (on: string) => (on ? `Kept views: ${on}` : "Kept views"),
  means: "A view keeps the columns, the order, the filters and the period, and opens on the newest plan. Only you see yours.",
  none: "You have none on this page yet.",
  without: "Without a view",
  keep: "Keep this view",
  name: "Name of a new view",
  on: "in use",
  changed: "changed",
  keepChanges: (name: string) => `Keep the changes in “${name}”`,
  opens: "The page opens with it",
  open: (name: string) => `Open the page with “${name}”`,
  noMore: (name: string) => `Open the page without “${name}”`,
  delete: (name: string) => `Delete “${name}”`,
  sure: (name: string) => `Delete “${name}”? It cannot be brought back.`,
  yes: "Delete",
  no: "Keep it",
  kept: (name: string) => `“${name}” is kept.`,
  /** One that was in this browser alone, and whose name is taken. */
  fromHere: ", from this computer",
  gone: (name: string, columns: string[]) => `“${name}” had ${columns.length === 1 ? "a column that is" : "columns that are"} not there any more: ${and(columns)}. The rest is as you kept it.`,
  absent: (name: string, what: string[]) => `“${name}” asks for ${and(what)}, which ${what.length === 1 ? "is" : "are"} not in the plan in use. The filter stays on, and you see it above the list.`,
  withoutThem: "Keep it without",
};
