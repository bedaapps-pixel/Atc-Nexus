/**
 * What each page is for, and what each thing on it does: what Ask AI answers from when somebody does not understand a page
 * (words/handbook.ts). A page without an entry here does not compile. What a thing is called is never written here: it is the
 * constant that the page itself has.
 */
import type { Right } from "../api/session";
import type { Route } from "../pages";
import { CLEAR, EXCLUDED, FULL, HANGS, TABS } from "../words";
import { ACTIVITY } from "./activity";
import { AI_SETTINGS, LENGTH, MINE, SHARE, TALKS } from "./ai";
import { AI } from "./ask";
import { COMPARE_WORDS } from "./compare";
import { COLUMNS, COPY, STILL, STILL_MEANS, UNASSIGNED, VIEWS as BUYING } from "./buying";
import { KIND, MINE as BOARD, SHARE as SHOW, SLICE, SLICER, THEIRS } from "./dashboard";
import { MAP as SQUARES, SHAPES, TIMELINE } from "./dates";
import { DECIDED, FILES, PAIRS, PANEL as PAIR, TAKEN, UPLOAD } from "./data";
import { FAULTS } from "./faults";
import { GUIDE } from "./guide";
import { HANDS } from "./hands";
import { KEPT } from "./kept";
import { HABITS, LIKELY } from "./likely";
import { MAP } from "./map";
import { IDLE, PRESS } from "./materials";
import { ACCOUNT, EXPORT, PAGE } from "./menu";
import { FOLLOWING, MARKS, NOTES, STAR } from "./marks";
import { MORNING } from "./morning";
import { NEWS } from "./news";
import { BELL, NOTICES } from "./notices";
import { ODD } from "./odd";
import { ALONE, ASK_WHY, UNCONFIRMED_SHORT, VIEWS as ORDERS, WAITS_FOR_DATE, WHAT_TO_DO } from "./orders";
import { CRITICAL, FLOW, GROUPS_OF, OVERDUE, WAYS, WEEKS, WHAT_IF } from "./overview";
import { SIDE } from "./panel";
import { BY, CARRIED, NEAR, NO_DATE, NO_DATE_MEANS } from "./periods";
import { DELIVERY, MONTH, SUM, TURN, VIEWS as PLAN } from "./plan";
import { MOVE, STRIP, VIEW as PLANS } from "./plans";
import { REPLY } from "./reply";
import { MY, REPORTS } from "./reports";
import { RESCUE } from "./rescue";
import { CHOOSE, MACROS, RING } from "./ring";
import { TITLE as RULES } from "./rules";
import { RUN } from "./run";
import { PAGES as TURNING, SCREEN } from "./screen";
import { BACK, LIST } from "./settings";
import { SHORTAGE } from "./shortages";
import { SIZE } from "./size";
import { STORY } from "./story";
import { FORM, PANEL as TASK, TASK_VIEWS, TASKS } from "./tasks";
import { ACCOUNTS, CLOSE, ME, PASSWORD, TABLE } from "./team";
import { TICKS } from "./ticks";
import { TOUR } from "./tour";
import { VOICE, VOICE_SETTINGS } from "./voice";

export interface Part {
  name: string;
  /** What it shows or does, and how. */
  means: string;
  /** Left out for whoever does not have it. */
  right?: Right;
}
export interface About {
  name: string;
  /** What the page is for, and what stands on it. */
  is: string;
  right?: Right;
  parts: Part[];
}
const part = (name: string, means: string, right?: Right): Part => ({ name, means, ...(right && { right }) });
/** Says of two of a kind what the page is; what stands on it is the same for each. */
const beside = (kind: keyof typeof COMPARE_WORDS.kinds, has: string): About => ({
  name: `${COMPARE_WORDS.title}: ${COMPARE_WORDS.kinds[kind]}`,
  is: `Two ${COMPARE_WORDS.kinds[kind].toLowerCase()} on one page: each fact in the middle with its figure on either side, and under them ${has}. It is opened with “${COMPARE_WORDS.see}” in the panel of one of them.`,
  parts: [
    part(COMPARE_WORDS.first[kind], "The one on the left. Another can be chosen here."),
    part(COMPARE_WORDS.second[kind], "The one on the right. Beneath the choices stand some that are worth a look beside the first, with the reason."),
    part(COMPARE_WORDS.swap, "The left one goes to the right, and the right one to the left."),
    part(COMPARE_WORDS.better, "Stands at the figure that is the better one of the two, where one can say so."),
  ],
});
const named = ({ label, means }: { label: string; means: string }) => part(label, means);

export const PAGES: Record<Route, About> = {
  "/overview": {
    name: PAGE.overview,
    is: "The first page: how the plant stands today, and what to do about it first. On top stands the summary of the morning, then six figures, below them one of the views, and under these the critical materials, the overdue suppliers and the product groups. Everything on it opens the list behind it. One of its views is a page that each person makes for themselves.",
    parts: [
      part(MORNING.name, `Three lines over the figures: “${MORNING.changed}” is what became different since the files of before, “${MORNING.worst}” the material that holds the most orders, and “${MORNING.start}” whose answer frees the most. An underlined word opens what it speaks of. It can be folded.`),
      part("The six figures on top", "How many orders can start now, how many need more than stock and open deliveries cover, and how many materials have to be bought, asked about, brought forward or may be released. An order that waits for a delivery is in none of them: MO Readiness has every state. Beneath the first stands how it changed since the plan before. Press one: it opens the orders or materials it counts."),
      part(WAYS.answers, "The view that the page opens with. Its drawing leads from the month in which the orders start, over the state they are in, to the one whose answer they wait for. A ribbon is as thick as it has orders, and each order stands once in every column. Press a name to see its orders."),
      part(WHAT_IF.label, "Beside each supplier or purchase stands how many orders wait for it alone, and how many it holds in all. Tick who might answer: Nexus says how many orders nothing else would hold then. It is only tried out, and nothing is changed or sent. The link at the end of a line opens the message to send, or what to buy."),
      part(FLOW.freed, "How many orders nothing else holds once those that are ticked have answered."),
      part(WAYS.weeks, "The second view: week after week, how many orders are due and how many are able to start, the orders by their Start, the deliveries that can be used, and the materials below zero. Press a week to see it in full."),
      ...WEEKS_PARTS(),
      part(CRITICAL.label, `The materials that hold the most orders: ${CRITICAL.order}. ${CRITICAL.means}`),
      part(OVERDUE.label, `The suppliers whose deliveries are past their day: ${OVERDUE.order}. ${OVERDUE.wait} counts the orders that need one of these deliveries. Press a name to open the message to that supplier.`),
      part(GROUPS_OF.label, "The orders of each product group by their state, so that one sees which products are ready and which are not."),
      part(WAYS.mine, `The third view: a page of one's own, with the cards that one puts there. Each is a figure, a chart, a table or a list, and always of the plan in use. ${AI.name} puts one there when it is told what to show, such as “${BOARD.examples[0]!.toLowerCase()}”; the ready ones are put there with a press.`),
      part(BOARD.arrange, `On ${WAYS.mine}: moves the cards. ${BOARD.how} While it is on, further ready cards stand under the page. “${BOARD.done}” ends it.`),
      part(BOARD.undo, `On ${WAYS.mine}: takes the last change back, also one that ${AI.name} made. Several can be taken back, one after the other. After the page was left only those of ${AI.name} can, until something is changed by hand.`),
      part(`More, at a card`, `On ${WAYS.mine}: draws it another way (${[KIND.bars, KIND.lying, KIND.line, KIND.ring, KIND.table].join(", ").toLowerCase()}, as far as its figures allow), moves it, or takes it off.`),
      part(SLICE.label, `On ${WAYS.mine}: choices over all cards at once (${Object.values(SLICER).map((x) => x.label).join(", ")}). “${SLICE.add}” puts one there while the cards are arranged. ${SLICE.missedMeans} The card then says so beside its title.`),
      part(SCREEN.button, "Shows these figures in large letters, page after page, for a television or a meeting. It is not there on a phone, for months of your own, or while your own dashboard is open."),
      part(`${SHOW.press} the dashboard`, `On ${WAYS.mine}: who else may look at it. ${SHOW.means} They find it under “${THEIRS.whose}”, and “${THEIRS.copy}” gives them one like it that they can change.`),
    ],
  },
  "/screen": {
    name: SCREEN.title,
    is: `The figures of the first page in large letters, with nothing around them, for a television or a meeting. Its pages turn by themselves, and the figures follow each plan that is published. It is opened with a button on ${PAGE.overview}, and Esc leads back. ${AI.name} cannot be asked on it.`,
    parts: [
      ...Object.values(TURNING).map((p) => part(p.label, `${p.means}.`)),
      part(SCREEN.pause, "Holds the page that stands there; the space bar does the same. The buttons come when the mouse moves. The arrow keys turn the page."),
      part(SCREEN.setUp, "Which pages turn, how many seconds each stands, and light or dark. It stays like that on this computer."),
      part(SCREEN.whole, "Takes the frame of the browser away too."),
    ],
  },
  "/materials": {
    name: PAGE.materials,
    is: "Every material that open orders ask for, with its stock and with its balance at the end of each month. It answers what runs short, when, and why. The code of a material opens its panel beside the list.",
    parts: [
      ...TABS.map(named),
      part(IDLE.label, IDLE.means),
      part("A figure of a month", `The balance at the end of that month. Red is below zero: that much is missing. ${PRESS}`),
      part(HANGS.short, `${HANGS.means}.`),
      ...Object.values(BY).map((b) => part(b.label, `Shows the balance at the end of each ${b.one}. The views and the actions still go by the end of each month.`)),
      part(SHAPES.map, `Under “Show as”: the same materials as a drawing, each a row and each period a column. ${SQUARES.means} It opens by week.`),
      part(CARRIED, "Stands there when the months begin later than the files: the balance at the end of the month before them."),
      part(NO_DATE, NO_DATE_MEANS),
      part("The panel of a material", "What has to be done about it; its months with demand, incoming and balance, and a chart of them; its deliveries, also those that do not count, with the reason; and the orders that need it, in their turn."),
      part(EXCLUDED.exclude, "Leads to the form that leaves the material out, for everybody. It is then on no page, report, Excel file or search, and holds no order.", "leave_out"),
    ],
  },
  "/materials/compare": beside("material", "the orders that need both"),
  "/plan": {
    name: PAGE.plan,
    is: "One material looked into, month by month, down to each order and each delivery. It always begins with the month of the files. For all materials at once it has the same columns in a list.",
    parts: [
      part(PLAN[0].label, "Choose a material, or go to the one before or after it. Below stand its months, its deliveries, and who gets it in their turn."),
      part(PLAN[1].label, "All materials in one table, one row for each material and month."),
      part("Month by month", `${SUM}`),
      part(MONTH.fromStock, "The stock that the orders of the month are given, the earliest start first."),
      part(MONTH.gap, "What the orders of this month alone still miss at its end. It is no balance: nothing of the months before is in it."),
      part(MONTH.credit, "Late deliveries that the supplier has given no new day for. They count once, in the first month."),
      part("Deliveries", DELIVERY),
      part("Who gets it, in their turn", TURN),
    ],
  },
  "/orders": {
    name: PAGE.orders,
    is: "Every open manufacturing order of the period that is chosen: whether it can start, on which day, what holds it and who has to answer. Each tab is a state. The name of an order opens its panel beside the list.",
    parts: [
      ...ORDERS.map(named),
      part(UNCONFIRMED_SHORT, `Inside Data Issue only those of which this is true: ${WAITS_FOR_DATE.means}`),
      part(ALONE.label, `Leaves only the orders that one single answer frees. ${ALONE.means}.`),
      part("What holds it", "In the list the first thing the order waits for, and who has to answer. As a filter: only the orders that this supplier, purchase or material holds."),
      part("Can start", "The day on which all its material can be used. No day stands there while something is not ordered or has no date: the reason stands there in its place."),
      part(WHAT_TO_DO, "In the panel: each line is one thing that holds the order, with how much, until when, and who has to answer. The first line comes first."),
      part("Its materials", "In the panel, first only the materials that hold the order, and all of them at a press: how much it needs of each, and what of it comes from stock, from late deliveries, from deliveries with a day, and what is missing."),
      part(SHAPES.timeline, `Under “Show as”: the same orders as strips over the dates, each with its ${TIMELINE.start} and the day that each delivery comes. ${TIMELINE.means} What has no day stands at the far edge, with what has to be done.`),
      part(MAP.see, "In the panel: opens the drawing of the order, with what holds it lit."),
      part("Made for it, and It is a part of", "In the panel: the orders that make parts for this one, and the order that this one makes a part for. An order waits for its parts too."),
      part(RESCUE.open, `In the panel of an order that waits: how it can still start on its day, step by step: which material another order can hand over because it waits for something else in any case, whom to call, what to buy, and by when. ${RESCUE.note} The steps can be given to people as tasks.`),
      part(HANDS.title, `In the panel, under ${HANDS.open}: who could start if this order let go of its stock, and which orders have what it lacks. ${HANDS.advice}`),
      part(ASK_WHY.other, "Writes down why an order that has everything did not start. It stands with the order for everybody, and changes no figure.", "reasons"),
      part(ASK_WHY.old, "The Start of this order is long past. Ask whether it is still needed, and close it in Odoo if it is not. Until then it keeps its share of the material. A press opens the form in which the reason is written down, for everybody to see.", "reasons"),
    ],
  },
  "/orders/map": {
    name: MAP.title,
    is: "One order as a drawing, from left to right: who gives each material, the materials, the parts that are made for it, and the order. What holds it is lit, so one sees where it is stuck. It is opened from the panel of an order.",
    parts: [
      part("A line", "It moves where the material comes in time, and stands still and lit where it is stuck."),
      part("A piece of the drawing", "Press it to see beside it what has to be done about it, and the way to the material or to the message for the supplier."),
      part("… more are in stock", `Materials that are there stand together in one piece. Press it to see each of them; “${MAP.fold}” puts them back.`),
      part("Show as a table", "The same as a table, for whoever would rather read it."),
    ],
  },
  "/orders/compare": beside("order", "what holds each of them, and the materials that both ask for"),
  "/shortages": {
    name: PAGE.shortages,
    is: "What is missing of each material over the period that is chosen, for the planning meeting: only materials of which something is missing, late or to be checked. A row is one material. It says how much is short, by when, how many orders it affects and what to do.",
    parts: [
      part("Shortage", SHORTAGE),
      part("What to do, how much", "What has to be done so that no order waits for the material, and the quantity."),
      part("Affected orders", "How many orders miss this material or get it too late."),
      part(PLANS.plans, `The second view: the shortages of the last ten plans, each a bar, so that one sees whether it gets better. The part above the line is what is short; what was solved hangs below it. The slider under the bars, or “${STRIP.play}”, goes from plan to plan, and the list below is that of the chosen one.`),
      ...[MOVE.new, MOVE.worse, MOVE.same, MOVE.better, MOVE.solved].map((m) => part(`${m.label}, on ${PLANS.plans}`, `${m.means}.`)),
      part("Product group and SEC item", "These filters choose rows by the orders that ask for the material. The quantities stay those of the whole plant."),
    ],
  },
  "/procurement": {
    name: PAGE.procurement,
    is: "Whom to call and what to buy. A row is one action on one delivery line or on one material, with its quantity, the day it is needed by and the day to ask for. The rows stand under their supplier or under their material.",
    parts: [
      ...BUYING.map(named),
      ...Object.values(COLUMNS).flatMap((c) => (typeof c === "string" ? [] : [part(c.label, `${c.means}.`)])),
      part(LIKELY.tab, `${LIKELY.guess} Beside the day that a delivery says stands the day it likely comes, by how late its supplier usually was. ${LIKELY.risk} opens the orders that would then have to wait.`),
      part(HABITS.title, `Beneath that list: ${HABITS.means.toLowerCase()} Nexus says nothing of a supplier before it has seen enough deliveries of it.`),
      part(COPY.open, `Beside the name of a supplier: opens a message that names every delivery to ask about, ready to copy with ${COPY.message}. ${COPY.sends}`),
      part(REPLY.part, `In the panel of a supplier, “${REPLY.open}” opens the page on which the words of their mail are read, and the replies of before.`, "assistant"),
      part("Promised", `Beside a delivery: a day that the supplier gave in a reply and somebody kept. ${REPLY.means}`),
      part(COPY.request, "Copies a list for purchasing of what has to be bought, at once."),
      part(UNASSIGNED.label, `Materials that have to be bought: ${UNASSIGNED.means.toLowerCase()}.`),
      part(STILL, `${STILL_MEANS}. Ask whether the delivery comes at all.`),
    ],
  },
  "/procurement/compare": beside("supplier", "what the answer of each would free, and what to ask them"),
  "/procurement/reply": {
    name: `${PAGE.procurement}: ${REPLY.part}`,
    right: "assistant",
    is: "Reads what a supplier wrote back: paste the words or give the file, and Nexus shows which open delivery comes when, beside the sentence it was read from. Somebody compares each line and keeps it. It is opened from the panel of a supplier in Procurement.",
    parts: [
      part(REPLY.paste, `${REPLY.pasteHint} ${REPLY.hides}`),
      part(REPLY.file, REPLY.fileHint),
      part(REPLY.lines, "One line for each delivery that the words name, with the quantity and the new day. A line that is not certain says why, and is not ticked. The day and the quantity can be put right here."),
      part("Keep the promises", `Keeps the lines that are ticked. ${REPLY.means}`),
      part("If they keep these days", "Which orders would then get a day to start, before anything is kept."),
      part(REPLY.copy, "Copies the lines as a table, for whoever writes the new days into Odoo."),
    ],
  },
  "/reports": {
    name: PAGE.reports,
    is: "The list of the reports of Nexus. Each reads the page it belongs to and has no figure of its own. The name of a report opens it; what is seen there is what Excel gets.",
    parts: [
      part(REPORTS.one, "What one line of the report stands for."),
      part(REPORTS.whom, "Who has a use for it."),
      part(REPORTS.page, "The page that shows the same figures."),
      part(REPORTS.rows, "How many rows the report has with the plan in use."),
      part(REPORTS.views, "Ready-made choices of the same report."),
      part(REPORTS.taken, `${REPORTS.takenMeans}.`),
      part(MY.build, `Opens ${AI.name} with the beginning of a sentence. ${MY.buildMeans} A row can be one of the plan, such as a late delivery, or several put together, such as all those of a supplier. The report stands first in your list, with filters, views and an Excel file like the others.`, "assistant"),
      part(MY.mark, `Beside a report that you had ${AI.name} change, and “${MY.mine}” beside one that you had built. ${MY.only}`),
      part(MY.markAll, "Beside a report that a Super Admin set up for everyone. You can have it otherwise for yourself."),
      part("Take a report off the list", `Say to ${AI.name} which one you do not need. Only you do not see it any more: its rows stay on their page, and your colleagues still have it.`, "assistant"),
      part("Removed", `Over the list, once a report is off it: which ones, and “${MY.back}” beside each. ${MY.removedMeans}`),
    ],
  },
  "/reports/": {
    name: "One report",
    is: "A report opened: its rows, with its filters, its months and its headings. What is chosen here is what Excel gets.",
    parts: [
      part(REPORTS.group, "Puts the rows together under a heading, such as their supplier."),
      part(REPORTS.search, "Leaves only the rows that hold the word."),
      part(REPORTS.end, "Of the shortages: at the end of which month the report looks."),
      part(REPORTS.views, "Ready-made choices of this report, and those that you kept."),
      part("Change how it looks", `Say it to ${AI.name}, and it does it step by step before your eyes: columns and what they are called, the order, headings, which rows, figures and charts over the table, red, amber or green rows, bars in a column. You say the limits, such as “red above 30 days”. Every figure is worked out by Nexus from the rows of the report.`, "assistant"),
      part(MY.changed, `Over a report that was changed. ${MY.only} The Excel file looks the same.`),
      part(MY.undo, "Takes back all that the last request changed, also in another report. The last five requests can be taken back, one after the other."),
      part(MY.original, MY.originalMeans),
      part(MY.yours, `Over a report that you had built. ${MY.builtMeans} A figure or a chart over it can count the rows of another report, whose name stands under it.`),
      part(MY.asAll, "Of a report that is set up for everyone and that you have otherwise: takes it as everybody else sees it. Undo brings yours back."),
      part(MY.forAll, `Shows the report to everybody as you have it, after you are asked once more. Whoever changed it for themselves keeps their own. “${MY.onlyMe}” takes it back.`, "accounts"),
      part(MY.offAll, `Takes a report off the list of everybody. Nothing is deleted, links still open it, and “${MY.backAll}” undoes it.`, "accounts"),
    ],
  },
  "/reports/mine": {
    name: MINE.tab,
    right: "assistant",
    is: "The reports and alerts that come to you by themselves, and the files that were made for you. Only you see them.",
    parts: [
      part(MINE.regulars, "What comes by itself, and when: every day at an hour, after every new plan, or only when you ask. Each can be removed, and what comes by itself can be switched off. A report can also be made at once, or be given other days and another hour. A new one is asked for in Ask AI."),
      part(MINE.papers, MINE.papersMean),
    ],
  },
  "/tasks": {
    name: PAGE.tasks,
    is: "Who has to do what. A task is about an order, a material, a supplier, a delivery or a report, and leads back to it. It changes no figure, and nothing is sent out of Nexus.",
    parts: [
      part(TASK_VIEWS[0]!.label, "What waits for you, the one that waits the longest first."),
      part(TASK_VIEWS[1]!.label, "Every open task, whoever has it."),
      part(TASK_VIEWS[2]!.label, "What is done, with its history."),
      part(NOTICES.title, NOTICES.means),
      part(TASKS.give, `Opens the form of a new task. ${FORM.means}`, "tasks"),
      part(TASK.hand, "Gives the task to another person. The pending days begin again, and the days in all go on. Only the person who has the task can do it, or who manages every task.", "tasks"),
      part(TASK.complete, `${TASK.sure.body} Only the person who has the task can do it, or who manages every task.`, "tasks"),
      part(TASKS.open.pending, "Calendar days that the task has been with this person."),
      part(TASKS.open.days, "Calendar days since the task was given."),
    ],
  },
  "/following": {
    name: PAGE.following,
    is: `What you follow: every order and every material with your star, how each stands now and what became of it since the plan before. ${FOLLOWING.means}`,
    parts: [
      part(FOLLOWING.views.orders, "The orders that you follow, the one with the newest star first."),
      part(FOLLOWING.views.materials, "The materials that you follow, the one with the newest star first."),
      part(FOLLOWING.now, `The state in the plan in use. “${FOLLOWING.gone}”: ${FOLLOWING.goneMeans}`),
      part(FOLLOWING.change, "What it was in the plan before and what it is now. Of an order it says also when only its days moved."),
      part(FOLLOWING.note, "The last note that somebody of the team wrote about it, with the name and the day."),
      part("The star", "It takes the row off: press it again. The row stays until the page is opened anew, so that a wrong press can be put right."),
    ],
  },
  "/data": {
    name: `${PAGE.data}: ${FILES}`,
    is: "Which files the plan was worked out from, what was found in them, and the way to new ones. Nexus reads files that were taken out of Odoo, and never writes to Odoo.",
    parts: [
      part("The plan in use", "The day of its files, and who published it. Everybody sees this plan."),
      part("New files", "Here the files of Odoo go in. Nexus works them out and shows what would change. Nobody else sees anything of it before it is published.", "publish"),
      part(UPLOAD.day, "It decides what is late, so it has to be the real one.", "publish"),
      part("What was found in the files", "Lines that cannot be read or do not agree, how many there are, and what Nexus does with them. Open one to see where it stands in the file. It is put right in Odoo, never here."),
      part(ODD.what, `After new files were read: what differs so much from the plan in use that it may be a slip, such as a stock that is ten times what it was, another unit, or a delivery that moved by a year. “${ODD.right}” says that somebody looked. ${ODD.note}`, "publish"),
      part(UPLOAD.others, "The last plans that were published. A Super Admin can bring one back."),
    ],
  },
  "/data/twice": {
    name: `${PAGE.data}: ${PAIRS.title}`,
    is: `Needs that may be written twice. ${PAIRS.foot}`,
    parts: [
      part(DECIDED.look.label, "Nobody has decided about this pair yet. Until then both count in full."),
      part(DECIDED.off.label, "Somebody showed that it is one need, and it counts once."),
      part(DECIDED.both.label, "Somebody looked, and they are two needs. Both go on counting."),
      part(DECIDED.again.label, "It was taken off in the plan before. With new files somebody has to confirm it again."),
      part(DECIDED.none.label, "The two have no material in common, so nothing has to be decided."),
      part(PAIR.takeOff, `Takes the part that is written twice off one of the two, with a proof. ${PAIR.foot}`, "deduct"),
      part("Taken off, on any page", TAKEN.means),
    ],
  },
  "/settings": {
    name: `${PAGE.settings}: ${LIST.title}`,
    is: `The materials that somebody left out of the plan, with the reason. ${LIST.foot}`,
    parts: [
      part(LIST.columns.orders, "How many orders would wait for the material if it counted."),
      part(LIST.add, "Opens the form that leaves materials out, for everybody, with a reason.", "leave_out"),
      part(BACK.button, "Takes a material back: it raises alerts and holds orders again, for everybody.", "leave_out"),
    ],
  },
  "/settings/rules": {
    name: `${PAGE.settings}: ${RULES}`,
    is: "The rules by which Nexus counts, and what each state and each action means. They are fixed: they are here to be read, and nobody can change them.",
    parts: [],
  },
  "/settings/accounts": {
    name: `${PAGE.settings}: ${ACCOUNTS.title}`,
    right: "accounts",
    is: "Everybody who has an account, with the role, the rights given beside it, the last sign-in and the open tasks. The name of a person opens the panel in which role, rights and password are changed.",
    parts: [
      part(ACCOUNTS.add, "Makes an account and shows a temporary password once."),
      part(ACCOUNTS.columns.given, "What this person may do beyond the role."),
      part(PASSWORD.button, "Makes a new password that is shown once, and signs the person out everywhere."),
      part(CLOSE.title, "The person cannot sign in any more. Nothing is deleted, and the account can be opened again."),
    ],
  },
  "/settings/rights": {
    name: `${PAGE.settings}: ${TABLE.title}`,
    right: "accounts",
    is: `The table of what each role may do. ${TABLE.says}`,
    parts: [],
  },
  "/settings/assistant": {
    name: `${PAGE.settings}: ${AI_SETTINGS.title}`,
    right: "accounts",
    is: "Whether the assistant works, what it cost this month, how much it may cost, and who may ask it.",
    parts: [
      part(AI_SETTINGS.state, "Whether it answers, and if not, why: no key, a key that is not taken, or a balance that is used up."),
      part(AI_SETTINGS.month, "At this limit nobody can ask until the next month, or until the limit is higher."),
      part(AI_SETTINGS.day, "At this limit the person can ask again the next day."),
      part(AI_SETTINGS.people, "A switch for each person. A Super Admin has none, since the assistant is always open for that role. Nobody sees more through the assistant than their own account may see."),
      part(VOICE_SETTINGS.title, "Whether questions can be spoken. The browser turns the speech into words, and the sound goes to its maker with every name in it. An answer is read aloud by the device itself."),
    ],
  },
  "/settings/activity": {
    name: `${PAGE.settings}: ${ACTIVITY.title}`,
    right: "activity",
    is: `Who did what in Nexus, and what was refused, with the reason. ${ACTIVITY.foot}`,
    parts: [],
  },
  "/settings/errors": {
    name: `${PAGE.settings}: ${FAULTS.title}`,
    right: "activity",
    is: `What broke in Nexus itself. ${FAULTS.foot}`,
    parts: [part(FAULTS.look, "Says that somebody has seen to it. If it happens again, it is new again.")],
  },
  "/account": {
    name: ME.title,
    is: "Your name, position, department, e-mail and photo, what you may do, and your password.",
    parts: [part(ME.about, ME.aboutNote), part(ME.may, ME.mayNote), part(ME.password, ME.passwordNote)],
  },
  "/guide": {
    name: GUIDE.title,
    is: "The common tasks step by step, and what the colours mean. It shows only what your account may do.",
    parts: [],
  },
};

/** The lanes of the weeks, with what is said of each. */
function WEEKS_PARTS(): Part[] {
  const { due, starts, deliveries, below } = WEEKS.lanes;
  return [
    part(due[0], "Two lines: how many orders have their Start by the end of the week, and how many of them can start by then. What lies between the two still lacks material."),
    part(starts[0], "The orders that start in the week, each in the colour of its state."),
    part(deliveries[0], "The deliveries that can first be used in that week, and not those of the weeks before it. Late ones have no day, so they stand before the weeks."),
    part(below[0], "How many materials have a balance below zero at the end of the week. The solid ones are new in that week."),
  ];
}

/** What many pages have, or every one. */
export const EVERYWHERE: About = {
  name: "On every page",
  is: "What stands on many pages of Nexus, or on each of them.",
  parts: [
    part("Files of … · plan …", "The line at the top of a page: the day of the files that the figures come from, and the number of the plan. It turns amber when the files are too old. Beside it stands how many needs were taken off."),
    part(STORY.open, "The sign of an open book: tells what is happening on the page now with its own figures, what that means, and what there is to decide, with the way to each place. At its end the page after it tells its own."),
    part(ACCOUNT.explains, "Rest the pointer on a figure, a state, a bar or a name, or press ? on it: a card says what it is, where it comes from and what belongs to it. It is switched off in the menu of your account."),
    part("A filter", `Several choices can be ticked in one filter. The number beside a choice says how many rows it has with the other filters on. A page is as you left it when you come back to it, until you sign out or close the tab. “${CLEAR(2)}” says how many filters are on, and takes them off.`),
    part("Period", "How many months the figures cover. The usual are six, and up to twelve can be chosen."),
    part("The head of a column", "Press it to sort by the column. Its menu filters it and hides it, in the lists that have one: not every list can be sorted or filtered at the head."),
    part("Columns", "Chooses which columns a list shows and in which order. The edge of a head makes its column wider or narrower. It is kept at your account."),
    part(KEPT.views, `${KEPT.means} ${KEPT.openWith}: the page then opens with that view.`),
    part("Ticks before the rows", `On a computer, in ${PAGE.orders}, ${PAGE.shortages}, ${PAGE.materials} and ${PAGE.procurement}: tick some rows, and over the list stands what they add up to, each unit by itself. “${TICKS.excel}” writes only these into an Excel file, and “${TICKS.task}” gives one task about all of them. Two ticked orders can be compared.`),
    part(NEAR.in, `On a chart with dates: turn the wheel of the mouse over a month, or press this button, and the month opens into half months, weeks and days, each worked out anew. “${NEAR.out}” leads back, and “${NEAR.before}” and “${NEAR.after}” go to the time beside it.`),
    part(EXPORT, "Under a list, beside the number of its rows. Writes the rows of the page, with the filters and the months, into an Excel file. On the first page it writes the open orders.", "export"),
    part(FULL.label(false), `${FULL.says(false)}. ${FULL.label(true)} brings the rest of the page back.`),
    part(MARKS.title, `In ${PAGE.orders}, ${PAGE.materials}, ${PAGE.plan} and ${PAGE.shortages}: an arrow up stands beside what got better since the plan before, an arrow down beside what got worse, and a plus beside what is new. Better and worse are said of the state alone, and resting on the sign says what it was. Beside it stand your star and a speech bubble where the team wrote a note. The filter “${MARKS.title}” leaves only the rows with the one that is chosen, and the line under the list counts what got worse, got better or is new.`),
    part(STAR.says(false), `The star beside an order or a material, and in its panel: it then stands on the page ${PAGE.following}, and you hear in ${NOTICES.title} when a new plan changes it. Only you see your stars. Tick several rows to follow all of them at once, or to stop with “${STAR.stop}”.`),
    part(NOTES.title, "In the panel of an order or a material: what the team wrote about it, with the name and the day. Everybody reads them. They stay through every plan, change no figure and never go to Odoo. Whoever may write reasons writes them, and takes their own back."),
    part("The panel at the side", `What a press on a name opens beside the list. Its edge can be pulled, to make it wider or narrower. “${SIDE.previous}” and “${SIDE.next}” go through the list without closing it.`),
    part(ACCOUNT.search, "Ctrl and K: finds an order, a material, a supplier, a purchase order, a sales line or a SEC item from every page."),
    part(RING.title, "The ring of actions: the wheel of the mouse, or Ctrl and the full stop, over an order, a material, a supplier or an empty place. It opens what can be done about that one. On a phone, hold a finger on the row."),
    part(MACROS.label, `${MACROS.says}.`),
    part(CHOOSE.title, "Says which actions stand in your ring. It is kept at your account, for you alone."),
    part("The bell", `At the top right. Its number says how many notices you have not read. It opens your open tasks, those whose day has passed first, and under them the notices. “${BELL.read}” takes the number away. ${NOTICES.means}`),
    part(AI.name, "At the top right, or Ctrl and I: opens the assistant beside the page. It answers from the figures of Nexus, and changes nothing without your press.", "assistant"),
    part(RUN.bar, `When you ask it to do something on a page, it does it before your eyes: opens, filters, sorts, takes the list as Excel, fills in a form. The bar says which step it is at. “${RUN.stop}” or Esc stops it, and a press of yours on the page takes over; “${RUN.on}” lets it go on. What changes something for others is only filled in, and the last press is yours. At its end “${RUN.back}” leads to the page before.`, "assistant"),
    part(RUN.macro, "Under steps that were carried out: keeps them as a macro in your ring of actions, so that one press does them again.", "assistant"),
    part(TALKS.open, `In ${AI.name}: every chat you had, by its subject. ${TALKS.noneMeans} One can be pinned, given another name, searched for, or deleted for good.`, "assistant"),
    part(TALKS.fresh, `In ${AI.name}: begins another subject. The one before stays under ${TALKS.open}.`, "assistant"),
    part(`${TALKS.full} of ${AI.name}`, `The assistant over the whole window, with the list of the chats at its side. “${TALKS.beside}” brings the page back.`, "assistant"),
    part(`${LENGTH.short} or ${LENGTH.detailed}`, `In ${AI.name}: how long its answers are. It is kept at your account.`, "assistant"),
    part(SHARE.title, `Under an answer: a colleague who may use ${AI.name} gets it as a notice. ${SHARE.means}`, "assistant"),
    part(AI.before, "In the panel of an order, a material or a supplier: the questions you asked about it before, and the answers about it that somebody shared with you.", "assistant"),
    part(VOICE.speak, `The microphone in the box of ${AI.name}, when a Super Admin has opened it: the question is spoken, and its words land in the box. “${VOICE.read}” under an answer reads it to you.`, "assistant"),
    part(SIZE.title, `In the menu of your account: how large the letters are and how much room the rows have. ${SIZE.means}`),
    part("Light, Dark, As the computer", "In the menu of your account: the colours of the whole program."),
    part(TOUR.menu, "In the menu of your account: goes through five things on the pages, as at the first sign-in."),
    part(NEWS.title, "In the menu of your account: what each release of Nexus brought, the newest first, as far as your account may use it. After a release it opens once by itself."),
    part(ACCOUNT.guide, "In the menu of your account: the common tasks step by step."),
    part("Print", "Ctrl and P prints the list, with the page, the day of the files and the filters in the head of the sheet. Of a long report, and of the tasks, it prints what is loaded: scroll to the end first, or take the Excel file."),
  ],
};
