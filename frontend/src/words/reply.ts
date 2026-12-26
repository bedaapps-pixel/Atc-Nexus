/** The words of a supplier's reply and of what they promised. */
import type { Effect, FoundLine } from "../api/reply";
import { quantity } from "../quantity";
import type { Tone } from "../words";

type Day = (iso: string) => string;

export const REPLY = {
  /** In the panel of a supplier. */
  part: "Their reply",
  open: "Read their reply",
  before: "Replies of before",
  state: { waiting: "Being read", working: "Being read", done: "Not kept yet", failed: "Not read" },
  kept: "Kept",

  back: "Back to the supplier",
  title: (supplier: string) => `A reply from ${supplier}`,
  came: (source: string, by: string) => (source ? `${source}, sent in by ${by}` : `Pasted by ${by}`),
  another: "Another reply",

  paste: "What they wrote",
  pasteHint: "Copy the mail and paste it here. Their old mails under it are left out by themselves.",
  file: "Or a file",
  fileHint: "An e-mail (.eml), a workbook, a PDF with words in it, or a text file. No scans and no pictures.",
  read: "Read it",
  hides: "Purchase orders, codes and names that Nexus knows, e-mail addresses and phone numbers are hidden before the AI reads it. The words stay in Nexus for 30 days.",
  one: "Paste what they wrote, or choose one file.",
  nobody: { title: "Choose a supplier first", means: "Open a supplier in Procurement, then press “Read their reply”." },

  reading: "The AI is reading it",
  readingMeans: "This takes about half a minute. You can leave this page: the reply waits in the panel of the supplier.",
  failed: "The reply could not be read",
  gone: "This reply could not be opened",
  retry: "Send it again",

  wrote: "What they wrote",
  hidden: "Purchase orders, codes and names that Nexus knows, e-mail addresses and phone numbers were hidden from the AI.",
  older: "Older mails under it were left out.",
  leftOut: (names: string[]) => `Not read: ${names.join(", ")}.`,

  lines: "What Nexus read",
  linesNote: "Compare each line with the words, then keep it",
  none: { title: "No open delivery is named in it", means: "Read the words yourself. If a day is in them, ask the supplier for the purchase order too." },
  columns: { keep: "Keep", from: "From", material: "Material", po: "PO", qty: "Quantity", due: "Was due", day: "New day" },
  tick: (f: FoundLine) => `Keep ${f.code}, line ${f.po || f.transfer}`,
  qtyOf: (f: FoundLine) => `Quantity of ${f.code}`,
  dayOf: (f: FoundLine) => `New day of ${f.code}`,
  sentence: (n: number) => `Show sentence ${n}`,
  of: (f: FoundLine) => `of ${quantity(f.open)} ${f.uom} open`,
  keep: (n: number) => (n === 1 ? "Keep 1 promise" : `Keep ${n} promises`),
  copy: "Copy the days for Odoo",
  copied: "The days are copied. Paste them into a sheet, or type them into Odoo.",
  refused: "The browser did not copy the days. Mark them and copy them by hand.",
  /** The heads of what is copied. */
  heads: ["PO", "Material", "Quantity", "Unit", "New day"],
  means: "They stand beside the delivery as promised. The plan changes when the next Odoo files have the new days.",
  fill: "A line that is ticked needs a day and a quantity.",
  keptBy: (by: string, when: string) => `${by} kept these promises on ${when}.`,
  notKept: "Not kept",
  done: (n: number) => (n === 1 ? "1 promise is kept. It stands beside its delivery." : `${n} promises are kept. They stand beside their deliveries.`),

  effect: (n: number) => (n === 0 ? "If they keep these days, no other order gets a day to start" : `If they keep these days, ${n === 1 ? "1 order gets" : `${n} orders get`} a day to start`),
  effectNone: "Tick a line with a day to see which orders it helps.",
  effectOver: "Nothing of it is open any more: these promises were taken back, or the files have their days.",
  effectFailed: "What these days change could not be worked out",
  orders: { order: "Order", product: "Product", waits: "Waited for", start: "Planned start", ready: "Could start", state: "Against the plan" },
  onDay: "On its day",
  later: "Later than planned",
};

/** What the words leave open, said in the line. */
export const DOUBT = {
  delivery: "The words name another delivery. Look before you tick it.",
  day: "The day is not clear in the words. Choose it.",
  quantity: "The quantity is not clear in the words. Type it.",
};
export const TWO = "It can be read as two days. Which one?";
export const SAYS: Record<FoundLine["says"], { label: string; tone: Tone } | null> = {
  arrives: null,
  leaves: { label: "The day it leaves, not the day it arrives", tone: "warning" },
  later: { label: "No day given. Ask again", tone: "warning" },
  never: { label: "They say it does not come", tone: "danger" },
};
/** Beside the head of the orders. */
export const also = ({ gets, still, earlier, later }: Effect): string => {
  const onTime = gets.filter((o) => o.onTime).length;
  const said = [
    gets.length > 0 && (onTime === gets.length ? "All on their planned day." : onTime === 0 ? "All later than planned." : `${onTime} on their planned day, ${gets.length - onTime} later.`),
    earlier > 0 && `${earlier} more would start earlier than now.`,
    later > 0 && `${later} would start later than now.`,
    still > 0 && `${still} more ${still === 1 ? "is" : "are"} helped by it and still ${still === 1 ? "waits" : "wait"} for something else.`,
  ];
  return said.filter(Boolean).join(" ");
};
/** Why nothing was read (`Reply.why`). */
export const UNREAD: Record<string, string> = {
  declined: "The AI did not want to read these words. Read them yourself.",
  long: "It is too long to be read at once. Paste only the part about the deliveries.",
  month: "The assistant has reached its limit for this month.",
  away: "The assistant could not be reached, or was started again meanwhile. Send the reply again.",
  off: "The assistant does not run at the moment. The reply waits here, and is read as soon as it runs again.",
  no_plan: "There is no plan yet, so there is nothing to hold it against.",
  not_allowed: "The assistant is not open for your account any more.",
  key: "The assistant does not work at the moment. A Super Admin finds the reason in its settings.",
  credit: "The assistant does not work at the moment. A Super Admin finds the reason in its settings.",
};
export const UNREAD_ELSE = "Something went wrong while it was read. Send it again.";

export const PROMISED = {
  says: (qty: number, uom: string, day: string) => `Promised: ${quantity(qty)} ${uom} on ${day}`,
  passed: "This day has passed, and the files do not have it.",
  by: (by: string, when: string) => `Kept by ${by}, ${when}`,
  back: "Take it back",
  backAsks: "Take this promise back?",
  /** `again`: the days of the promise before it. */
  backMeans: (day: Day, on: string, again: string[]) => `It goes from the delivery, and ${day(on)} is not shown any more.${again.length ? ` What they promised before stands again: ${again.map(day).join(" and ")}.` : ""} Who kept it and who took it back stays written down.`,
  backDone: "The promise is taken back.",
};
