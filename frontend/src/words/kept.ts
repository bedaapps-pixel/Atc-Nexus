/** The words of the kept views (R047), the same on every page that has them. */
const and = (some: string[]) => (some.length > 1 ? `${some.slice(0, -1).join(", ")} and ${some.at(-1)}` : some[0]!);

const quoted = (name: string) => `“${name}”`;
/** Four by their names at most. */
const some = (names: string[]) => and(names.length > 4 ? [...names.slice(0, 3).map(quoted), `${names.length - 3} more`] : names.map(quoted));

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
  many: (count: string) => `${count} views, by name`,
  opens: "The page opens with it",
  /** What stands beside the house, and what it is called to who hears it: that begins with the same words. */
  openWith: "Open with it",
  opensPage: "Opens the page",
  open: (name: string) => `Open with it: “${name}” opens this page from then on`,
  noMore: (name: string) => `Opens the page: press, and it opens without “${name}”`,
  renames: (name: string) => `Give “${name}” another name`,
  otherName: (name: string) => `Another name for “${name}”`,
  rename: "Rename",
  leave: "Leave it",
  delete: (name: string) => `Delete “${name}”`,
  sure: (name: string) => `Delete “${name}”? It cannot be brought back.`,
  yes: "Delete",
  no: "Keep it",
  kept: (name: string) => `“${name}” is kept.`,
  /** One that was in this browser alone, and whose name is taken. `nth`: from the second on with its number. */
  fromHere: (nth: number) => `, from this computer${nth > 1 ? ` ${nth}` : ""}`,
  /** Those of this browser that are not on the server. `why`: what it said. */
  waiting: (names: string[], why: string) => `This browser kept ${some(names)} before, and ${names.length === 1 ? "it is" : "they are"} not in your list yet. ${why} Nothing is lost: Nexus tries again each time this list is opened.`,
  /** Those that cannot be taken over, however often it is tried. */
  damaged: (names: string[]) => `${some(names)}, which this browser kept before, ${names.length === 1 ? "is damaged and cannot be read, so it is" : "are damaged and cannot be read, so they are"} not in your list. Set the page up again and keep it under a new name.`,
  leaveOut: "Leave them out",
  moved: (name: string) => `“${name}” was changed in another window after you chose it here. Nothing was written over it.`,
  orNew: "Or keep what you see under a new name.",
  asItIs: "Show it as it is now",
  inItsPlace: "Keep what you see in its place",
  /** `unnamed`: how many more, whose names nobody knows. */
  gone: (name: string, columns: string[], unnamed: number) =>
    `“${name}” had ${columns.length + unnamed === 1 ? "a column that is" : "columns that are"} not there any more${columns.length ? `: ${and(unnamed ? [...columns, `${unnamed} more`] : columns)}` : ""}. The rest is as you kept it.`,
  absent: (name: string, what: string[]) => `“${name}” asks for ${and(what)}, which ${what.length === 1 ? "is" : "are"} not in the plan in use. ${what.length === 1 ? "The filter stays on until you take it off." : "The filters stay on until you take them off."}`,
  from: (month: string) => `months from ${month} on`,
  noPeriod: "a period that cannot be read",
  past: (name: string, range: string, reach: string) => `“${name}” asks for ${range}, and the plan in use has ${reach}. So the period of the view is left out.`,
  withoutThem: "Keep it without",
};
