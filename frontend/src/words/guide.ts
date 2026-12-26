/**
 * The guide (T126): the common tasks, step by step. What a step tells somebody to press or to look for is never written
 * here: it is the same constant that the button itself has, so a button with another name has it here too.
 */
import { to } from "../addresses";
import type { Right } from "../api/session";
import { CLEAR, CONDITION, GROUPS, LINE, ROLE, type Tone } from "../words";
import { ACTIONS, TO_DO } from "./actions";
import { ACTIVITY } from "./activity";
import { AI_SETTINGS, LENGTH, MINE, SHARE as SHARE_ANSWER, SHOWS, TALKS, WHEN } from "./ai";
import { AI } from "./ask";
import { VOICE } from "./voice";
import { COPY, UNASSIGNED, VIEWS } from "./buying";
import { HABITS, LIKELY } from "./likely";
import { MORNING } from "./morning";
import { ODD } from "./odd";
import { REPLY } from "./reply";
import { RESCUE } from "./rescue";
import { DECIDED, PAIRS, PANEL, UPLOAD } from "./data";
import { FAULTS } from "./faults";
import { HANDS } from "./hands";
import { KEPT } from "./kept";
import { MARKS, NOTES, STAR } from "./marks";
import { ACCOUNT, EXPORT, PAGE, SHORT } from "./menu";
import { NEWS } from "./news";
import { NOTICES } from "./notices";
import { TICKS } from "./ticks";
import { ASK_WHY, SAY_WHY, STATE, WHAT_TO_DO } from "./orders";
import { CRITICAL, OVERDUE, WAYS, WHAT_IF } from "./overview";
import { MINE as BOARD, SHARE, SLICE } from "./dashboard";
import { CHOOSE, MACROS, ORDER as ON_ORDER, RING } from "./ring";
import { TITLE as RULES } from "./rules";
import { MY } from "./reports";
import { RUN } from "./run";
import { BACK, FORM, LIST } from "./settings";
import { SCREEN } from "./screen";
import { MOVE, STRIP, VIEW as SHORTAGES_OF } from "./plans";
import { FORM as TASK, PANEL as TASK_PANEL, TASK_VIEWS, TASKS } from "./tasks";
import { ACCOUNTS, CLOSE, MAKE, ME, OPEN, PANEL as ACCOUNT_PANEL, PASSWORD, TABLE } from "./team";
import { SIZE } from "./size";
import { STORY } from "./story";
import { TOUR } from "./tour";

/** What stands on a page. */
export interface Word {
  is: string;
  /** Of a page or a view with an address of its own. */
  href?: string;
}
export interface Step {
  says: (string | Word)[];
  /** Left out for whoever does not have it. */
  right?: Right;
}
export interface Topic {
  /** The end of its address, `/guide#supplier`. */
  id: string;
  title: string;
  right?: Right;
  steps: Step[];
}

const step = (text: TemplateStringsArray, ...words: Word[]): Step => ({ says: text.flatMap((t, i) => [t, words[i] ?? ""]).filter((part) => part !== "") });
const only = (right: Right, of: Step): Step => ({ ...of, right });
const w = (is: string): Word => ({ is });
/** In a name with something in it that differs each time, such as “Publish the plan of …”. */
const ANY = "…";

const at = {
  overview: { is: PAGE.overview, href: to.overview() },
  materials: { is: PAGE.materials, href: to.materials() },
  plan: { is: PAGE.plan, href: to.plan() },
  orders: { is: PAGE.orders, href: to.orders() },
  shortages: { is: PAGE.shortages, href: to.shortages() },
  procurement: { is: PAGE.procurement, href: to.procurement() },
  reports: { is: PAGE.reports, href: to.reports() },
  following: { is: PAGE.following, href: to.following() },
  data: { is: PAGE.data, href: to.data() },
  twice: { is: PAIRS.title, href: to.twice() },
  settings: { is: PAGE.settings, href: to.settings() },
  rules: { is: RULES, href: to.rules() },
  activity: { is: ACTIVITY.title, href: to.activity() },
  errors: { is: FAULTS.title, href: to.faults() },
} satisfies Record<string, Word>;

/** The buttons and pages of accounts, tasks and notices. */
export const TEAM = {
  tasks: PAGE.tasks,
  mine: TASK_VIEWS[0]!.label,
  give: TASKS.give,
  giveIt: TASK.give,
  hand: TASK_PANEL.hand,
  complete: TASK_PANEL.complete,
  notices: NOTICES.tab,
  me: ME.title,
  accounts: ACCOUNTS.title,
  rights: TABLE.title,
  add: ACCOUNTS.add,
  make: MAKE.save,
  saveRights: ACCOUNT_PANEL.save,
  password: PASSWORD.button,
  close: CLOSE.title,
  reopen: OPEN.title,
};

/** The buttons and pages of the assistant. */
export const ASK = {
  open: AI.name,
  send: SHOWS.act.report.press,
  mine: MINE.tab,
  now: MINE.now(ANY),
  time: MINE.time(ANY),
  asked: WHEN.asked,
  month: AI_SETTINGS.month,
  day: AI_SETTINGS.day,
  save: AI_SETTINGS.save,
  who: AI_SETTINGS.people,
};

export const GUIDE = {
  title: ACCOUNT.guide,
  contents: "What do you want to do?",
  everyone: "For everyone",
  admin: "For a Super Admin",
  says: "Words in bold stand on the pages just as they are written here. In a list, press the underlined word of a row to open it.",
  /** For whoever does not have every right. */
  less: "Only what your account may do stands here. A Super Admin gives further rights.",
};

export const EVERYONE: Topic[] = [
  {
    id: "day",
    title: "Begin the day",
    steps: [
      step`Open ${at.overview}. The line at the top says of which day the files are. When they are too old, it has the colour of a warning.`,
      step`Read the lines above the figures. ${w(MORNING.changed)} is since the files of before, ${w(MORNING.worst)} is the material that holds the most orders, and ${w(MORNING.start)} says whose answer frees the most. An underlined word opens what it speaks of.`,
      step`Look at ${w(STATE.ready.label)} and the figures beside it. Press one: it opens the orders or materials that it counts.`,
      step`Under ${w(WAYS.answers)} go to ${w(WHAT_IF.label)} and tick who might answer. You see how many orders nothing else holds. The link at the end of a line opens the message to send, or what to buy.`,
      step`Press ${w(WAYS.weeks)} to see what is due, what arrives and what runs out in each week. Press a week to see it in full.`,
      step`Go through ${w(CRITICAL.label)}. The one that holds the most orders stands first. Press its code to see its months.`,
      step`Go through ${w(OVERDUE.label)}. Press a name to open the message to that supplier.`,
      step`Then open ${w(TEAM.tasks)} and look at ${w(TEAM.mine)}: what waits for you.`,
    ],
  },
  {
    id: "dashboard",
    title: "Make a dashboard of your own",
    steps: [
      step`Open ${at.overview} and press ${w(WAYS.mine)}. Press a card to put it there: a figure, a chart or a table.`,
      step`Press ${w(BOARD.arrange)}. Pull a card to where you want it, pull the line between two cards to share the width, and press ${w(BOARD.done)}. ${w(BOARD.undo)} takes the last step back.`,
      step`While you arrange, ${w(SLICE.add)} puts a choice over all cards, such as the supplier. A card that it does not touch says so beside its title.`,
      only("assistant", step`Or say it to ${w(AI.name)}: put late deliveries by supplier on my dashboard, make it a table, put it on top, take the slicer off. It is done at once, and ${w(BOARD.undo)} takes it back.`),
      step`Press ${w(SHARE.press)} and tick who may look at it. They change nothing, and see what their own rights give.`,
    ],
  },
  {
    id: "order",
    title: "See why an order cannot start",
    steps: [
      step`Open ${at.orders} and type the number of the order in the search. From any other page ${w(ACCOUNT.search)} in the menu of your account finds it too, or Ctrl and K.`,
      step`Press its underlined name. Its state stands on top, with the day on which it can start.`,
      step`Read ${w(WHAT_TO_DO)}. Each line is one thing that holds the order: how much, by when, and who has to answer.`,
      step`Press ${w(RESCUE.open)} to see how it can still start on its day: which material another order can hand over because it waits for something else in any case, whom to call, what to buy, and by when. Nexus moves nothing and sends nothing.`,
      step`Is it urgent? Under ${w(HANDS.title)} press ${w(HANDS.open)}. It shows which orders have the material now. Nothing is moved by that.`,
      only("reasons", step`Is everything there, and it still did not start? Press ${w(ASK_WHY.other)} and choose the reason. For several orders, tick them and press ${w(SAY_WHY(ANY))}.`),
    ],
  },
  {
    id: "supplier",
    title: "Ask a supplier for a date",
    steps: [
      step`Open ${at.procurement} and stay on ${w(VIEWS[0].label)}. Choose ${w(ACTIONS.late.label)} to see only what is past its day.`,
      step`Beside the name of the supplier press ${w(COPY.open)}.`,
      step`Press ${w(COPY.message)}. It has every delivery that you have to ask about.`,
      step`Paste it into a mail of your own and send it. Nexus sends nothing.`,
      only("reasons", step`The day on which you copied it now stands beside the supplier, so nobody asks twice.`),
      only("assistant", step`Did they write back? Open the supplier again and press ${w(REPLY.open)}. Paste what they wrote or give the file. Nexus shows which delivery comes when, beside their own words. Compare each line before you keep it.`),
      step`Write the new day into Odoo when the supplier has answered. Nexus counts with it from the next files on.`,
    ],
  },
  {
    id: "likely",
    title: "See which deliveries are likely to be late",
    steps: [
      step`Open ${at.procurement} and choose ${w(LIKELY.tab)}. It has the deliveries that an order needs and whose day is still to come.`,
      step`Beside the day a delivery says stands the day it likely comes, by how late its supplier usually was. Press the number under ${w(LIKELY.risk)} to see the orders that would then have to wait.`,
      step`${w(HABITS.title)} shows the deliveries that came. Nexus says nothing of a supplier before it has seen ten of them, so the first weeks many are not known yet.`,
      step`It is a guess from the past. No order, no state and no quantity changes by it. Call those first who put the most orders at risk.`,
    ],
  },
  {
    id: "buy",
    title: "See what to buy",
    steps: [
      step`Open ${at.procurement} and choose ${w(ACTIONS.purchase.label)}. These are the materials that no stock and no open delivery covers.`,
      step`Press the code of a material. It says how much to buy, by when, and which orders need it.`,
      step`Does it speak of quality hold? Ask quality first. A release may be quicker than a purchase.`,
      step`Press ${w(COPY.request)} and send it to purchasing. The heading ${w(UNASSIGNED.label)} has the same button for all that is in the list.`,
      step`Does a material say ${w(ACTIONS.verify.label)}? Neither buy nor hurry it. Put the two totals right in Odoo first.`,
    ],
  },
  {
    id: "better",
    title: "See whether the shortages get better",
    steps: [
      step`Open ${at.shortages} and choose ${w(SHORTAGES_OF.plans)}. Each bar is a plan: what was short before too, what came to it, and under the line what was solved.`,
      step`Move the slider under the bars from plan to plan, or press ${w(STRIP.play)}. The list below is that of the chosen plan.`,
      step`Choose ${w(MOVE.solved.label)} to see what is no longer short, or one of the others beside it.`,
      step`Press the code of a material to see how much of it was missing in each plan. The last ten plans are kept.`,
    ],
  },
  {
    id: "wall",
    title: "Show the figures on a large screen",
    steps: [
      step`On the computer of the television open ${at.overview} and press ${w(SCREEN.button)}. The pages turn by themselves.`,
      step`Move the mouse and the buttons appear. Under ${w(SCREEN.setUp)} choose the pages, how long each stands and the colours. It stays like that on this computer.`,
      step`The arrow keys turn the page, the space bar holds it and Escape ends it. The figures follow each plan that is published.`,
      step`A sign-in lasts eight hours. Then sign in there again.`,
    ],
  },
  {
    id: "exclude",
    title: "Leave a material out",
    right: "leave_out",
    steps: [
      step`Open ${at.settings}. The first list is ${w(LIST.title)}. Press ${w(LIST.add)}.`,
      step`Type the beginning of a code, or choose a category. Tick the materials.`,
      step`Fill in ${w(FORM.why)}. It stands beside the material in this list. Nexus names the orders that change, before anything is saved.`,
      step`Press ${w(FORM.save(ANY))}. The material is on no page, report, Excel file or search any more, for everybody, and holds no order. Nothing is deleted.`,
      step`To take it back, press ${w(BACK.button)} beside it in the list.`,
    ],
  },
  {
    id: "twice",
    title: "Take off a need that is written twice",
    right: "deduct",
    steps: [
      step`Open ${at.data}, then ${at.twice}. Look for ${w(DECIDED.look.label)}.`,
      step`Press its sales line. It shows an order and a reservation of the same sales line side by side.`,
      step`Is it one need? Write under ${w(PANEL.takeOff)} how much is written twice, and under ${w(PANEL.proof)} who confirmed it.`,
      step`Read what would change. Then press ${w(PANEL.button.ready)}.`,
      step`Are they two needs? Press ${w(PANEL.twoNeeds)}. Both go on counting.`,
      step`Was it wrong? Open the pair again and press ${w(PANEL.undo)}. New files ask about each pair again.`,
    ],
  },
  {
    id: "changed",
    title: "See what a new plan changed",
    steps: [
      step`Open ${at.orders} or ${at.materials}. In the column ${w(MARKS.title)}, an arrow up means that the row stands better than in the plan before, an arrow down that it stands worse.`,
      step`Rest the pointer on the arrow, or open the row: it says how it stood and how it stands now.`,
      step`To see these alone, press their count under the list, or choose ${w(MARKS.choice.worse)} or ${w(MARKS.choice.better)} in the filter ${w(MARKS.title)}. ${at.orders} has it under ${w("Filters")}.`,
      step`A row that stands as before has no arrow, also when a quantity in it is another one.`,
    ],
  },
  {
    id: "follow",
    title: "Keep an eye on an order or a material",
    steps: [
      step`Press the star in its row, or open it and press ${w(STAR.says(false))}. Only you see your stars.`,
      step`All of them stand on ${at.following}, with what became of each and the last note of the team.`,
      step`When a new plan changes one of them, you hear it with the bell beside your account. Press the star once more to stop.`,
    ],
  },
  {
    id: "note",
    title: "Leave a note for the team",
    right: "reasons",
    steps: [
      step`Open the order or the material. Write under ${w(NOTES.title)}, such as: called the supplier, they answer on Sunday.`,
      step`Everybody sees it, with your name and the day. The row in the list shows how many there are.`,
      step`A note changes no figure, stays through every new plan and goes nowhere outside Nexus. Whoever wrote it can take it back.`,
    ],
  },
  {
    id: "view",
    title: "Keep a page as you set it up",
    steps: [
      step`Set the page up: the filters, the months, the order of the rows, the columns.`,
      step`Go to another page and come back: it is as you left it, until you sign out or close the tab. ${w(CLEAR(2))} says how many filters are on. Press it to take them off.`,
      step`Press ${w(KEPT.views)} in the bar of the list. Type a name and press ${w(KEPT.keep)}.`,
      step`Next time press the same button and choose the name. The view opens on the newest plan.`,
      step`Press ${w(KEPT.openWith)} beside a view, and the page always opens like that. Only you see your views.`,
    ],
  },
  {
    id: "report",
    title: "Take a report or an Excel file",
    right: "export",
    steps: [
      step`Open ${at.reports} and press the name of the one that answers your question. The list says for whom each one is.`,
      step`Choose the months and the filters. The file has the rows that you see on the page.`,
      step`Press ${w(EXPORT)} under the list, beside the number of its rows. The file is saved where your browser saves files.`,
      step`The other lists have ${w(EXPORT)} too, such as ${at.orders} and ${at.procurement}.`,
      step`Only some rows? On a computer, tick them in the list and press ${w(TICKS.excel)}. Over the list stands what they add up to, each unit by itself.`,
    ],
  },
  {
    id: "print",
    title: "Print a list",
    steps: [
      step`Set the page up as you want it on paper. Then press Ctrl and P, as in any other program.`,
      step`Every row of the list is printed, also those that are not in sight. The head of the sheet says the page, the day of the files and the filters.`,
      step`Does the sheet say that columns do not fit? Choose fewer months. For a very long list the Excel file is better.`,
    ],
  },
  {
    id: "upload",
    title: "Upload new files and publish them",
    right: "publish",
    steps: [
      step`Take four files out of Odoo, one right after the other: ${w(ROLE.orders!)}, ${w(ROLE.stock!)}, ${w(ROLE.hold!)} and ${w(ROLE.receipts!)}. The fifth, ${w(ROLE.reference!)}, only when it changed.`,
      step`Open ${at.data} and put them all under ${w(UPLOAD.files)}.`,
      step`Choose the ${w(UPLOAD.day)}. It decides what is late, so take the real one.`,
      step`Press ${w(UPLOAD.check)}. It takes about a minute, and you can go on working.`,
      step`Look at ${w(ODD.what)}: a stock that is ten times what it was, another unit, a delivery that moved by a year. Is it as it should be? Press ${w(ODD.right)}. It warns you and stops nothing.`,
      step`Look at what changes and at what was found in the files. Is something wrong? Press ${w(UPLOAD.drop)}, put it right in Odoo and begin again.`,
      step`Press ${w(UPLOAD.publish(ANY))}. Everybody sees the new plan within a minute. Until you press it, nobody sees anything of it.`,
      step`A plan that turned out wrong is not lost: a Super Admin can bring the one before back.`,
    ],
  },
  {
    id: "ask",
    title: "Ask for an answer or a chart",
    right: "assistant",
    steps: [
      step`Press ${w(ASK.open)} at the top right of any page, or Ctrl and I. It opens beside the page you are on, and knows what is open there. In the ring of an order, a material or a supplier it opens about that one.`,
      step`Ask in Arabic or English, as you would ask a colleague: which orders wait for this supplier, what runs short first, what if this order starts a week later.`,
      step`Every figure in the answer comes from Nexus, and an underlined name opens its page. What Nexus does not know, the answer says it does not know.`,
      step`Ask for a chart in the same way: late deliveries of each supplier as bars, or the balance of a material over the months as a line.`,
      step`Ask it to do something on a page: open the orders that a supplier holds, sort them, and take the list as Excel. It does it before your eyes, and ${w(RUN.stop)} ends it. What changes something for others waits for your press.`,
      step`Each subject can have a chat of its own: ${w(TALKS.fresh)} begins one, and ${w(TALKS.open)} has them all. ${w(TALKS.full)} gives it the whole window, and ${w(LENGTH.detailed)} longer answers.`,
      step`${w(SHARE_ANSWER.title)} under an answer gives it to a colleague. They see that answer alone.`,
      step`Is there a microphone in the box? Then the question can be spoken: press it, choose the language, speak, and press ${w(VOICE.finish)}. The words land in the box. Read them before you send them. ${w(VOICE.read)} under an answer reads it to you.`,
      step`It can also write a message to a supplier, prepare a task or tell you when something runs short. Nothing of that happens before you press the button under the answer.`,
    ],
  },
  {
    id: "words",
    title: "Have a report made the way you want it",
    right: "assistant",
    steps: [
      step`Press ${w(ASK.open)} and say what the report is called and what stands in it: which charts and of what kind, which lists, which columns and in which order, for which months. What you do not say is chosen for you.`,
      step`The name is taken letter for letter, also an Arabic one, and is the name of the file. Everything else in the report is in English.`,
      only("export", step`Take it under the answer as Excel, PDF or PowerPoint. The first page says the most important thing; the whole lists stand in Excel.`),
      only("export", step`For a meeting, ask for slides for the planning meeting. Each slide says one thing: what can start, what holds the most orders, whom to call, what to buy. The last one is a list to decide on, with room for who and until when. The charts can be changed in PowerPoint.`),
      step`Is something not as you want it? Say only that: take the ring out, call it something else, add the first start. The rest stays as it was.`,
      only("export", step`To have it come by itself, say when, such as every day at seven, and press ${w(ASK.send)}. The report is then made from the plan in use at that hour, and stands in your notices.`),
      only("export", step`Under ${at.reports}, ${w(ASK.mine)} has what you keep. ${w(ASK.now)} makes one at once. ${w(ASK.time)} changes the hour, or keeps it for ${w(ASK.asked)}. The files made for you stand below, for 30 days.`),
    ],
  },
  {
    id: "reshape",
    title: "Change a report of Nexus to suit you",
    right: "assistant",
    steps: [
      step`Open a report under ${at.reports}, press ${w(ASK.open)} and say what you want: hide a column, the oldest first, red above 30 days, the number of late deliveries and a chart by supplier over the table.`,
      step`Each change comes before your eyes. ${w(RUN.stop)} or Esc stops it, and what is there by then stays.`,
      step`Only you see the report like this, and every figure is still the one of Nexus. The search and the filters work as before, and the figures and charts go along with them.`,
      only("export", step`${w(EXPORT)} writes it with the same columns, colours, bars and charts.`),
      step`${w(MY.undo)} over the report takes the last request back. ${w(MY.original)} shows the report as Nexus has it.`,
      step`Do you not need a report at all? Say so, and it is off your list. ${w("Removed")} over the list has it, with ${w(MY.back)}.`,
    ],
  },
  {
    id: "build",
    title: "Have a new report built",
    right: "assistant",
    steps: [
      step`Open ${at.reports} and press ${w(MY.build)}. Go on with the sentence: what one row is, what it says, and what it is called. For example: Suppliers to call, a row for each supplier, how many deliveries are late and the longest.`,
      step`Say what stands over the table: the number of suppliers, a chart of the late deliveries by month. It can count another report than the rows do, and the name of that one stands under it.`,
      step`It is built before your eyes. A figure that Nexus does not have, such as a price, is not made up: you are told what there is instead.`,
      step`To have it in the place of another one, say so in the same sentence. The old one leaves your list last, and ${w(MY.undo)} takes both back.`,
      step`Only you have it. It opens on the plan in use, and is changed by words like the others.`,
    ],
  },
  {
    id: "task",
    title: "Give a task",
    right: "tasks",
    steps: [
      step`Open the order, the material or the supplier it is about, and press ${w(TEAM.give)}. In a line of a delivery and in an opened report it stands under ${w(TEAM.tasks)}. For anything else, press it on the page ${w(TEAM.tasks)}.`,
      step`One task about several rows of a list? On a computer, tick them and press ${w(TICKS.task)}. Each row is written into it.`,
      step`Say in a few words what has to be done, and choose one person. A day is not needed.`,
      step`Press ${w(TEAM.giveIt)}. The person is told in Nexus, and nowhere else.`,
      step`A task changes no figure. When a new plan settles the matter, the task says so and stays open until a person completes it.`,
    ],
  },
  {
    id: "hand",
    title: "Work on a task, hand it over, complete it",
    right: "tasks",
    steps: [
      step`Open ${w(TEAM.tasks)}. Under ${w(TEAM.mine)} the one that waits the longest stands first. Press it.`,
      step`Write below what you did or what you wait for. Everybody can read it, and nobody can change it later.`,
      step`Is it somebody else’s turn? Press ${w(TEAM.hand)} and choose the person. The days with that person begin anew, and the days in all go on.`,
      step`Is it done? Press ${w(TEAM.complete)}. Only who has the task can do these two, or who manages every task.`,
    ],
  },
  {
    id: "rest",
    title: "Ask what a figure means",
    steps: [
      step`Rest the pointer on any figure, state, bar or name. A card says what it is, where it comes from and what belongs to it.`,
      step`From the keyboard press ? on a cell or a name. The card goes along with the arrows, and Escape shuts it.`,
      step`You do not need the cards any more? Press your name at the foot of the menu and switch ${w(ACCOUNT.explains)} off.`,
    ],
  },
  {
    id: "ring",
    title: "Do it from where the pointer is",
    steps: [
      step`Press the wheel of the mouse over an order, a material or a supplier, or press Ctrl and the full stop. A ring opens with what can be done about that one. On a phone, hold a finger on the row.`,
      step`Move towards ${w(ON_ORDER.open.label)} or another action and let go, or press it. The sentence under the ring says first what will happen. What is grey says why it cannot be pressed.`,
      step`Over an empty place of the page, and with the button ${w(RING.title)}, the ring is about the page: other pages, the search, the Excel file, and ${w(MACROS.label)}.`,
      step`A macro is a round of pages: ${w(MACROS.morning.label)} begins with the late deliveries. The bar that then stands below leads from each to the one after it. For one of your own press ${w(MACROS.add.label)}, then ${w(MACROS.addPage)} on each page that belongs to it.`,
      step`Under ${w(MACROS.label)}, ${w(CHOOSE.title)} says which actions stand in your ring. It is kept at your account, for you alone.`,
      step`The keyboard does the same: the menu key on a row opens its actions as a list. The ring writes, sends and deletes nothing by itself. It opens the page or the question for it.`,
    ],
  },
  {
    id: "notices",
    title: "See what concerns you",
    steps: [
      step`The bell stands at the top right of every page. Its number says how many notices you have not read.`,
      step`Press the bell. Above stand your open tasks, those whose day has passed first, and under them the notices. A press on one opens it. All notices stand on ${w(TEAM.tasks)} under ${w(TEAM.notices)}, for 90 days.`,
      step`You are told when a task comes to you or leaves you, when somebody writes on one of yours, when your rights change, and when somebody else changes the plan.`,
    ],
  },
  {
    id: "me",
    title: "Your account and your password",
    steps: [
      step`On a computer the menu says each page in one word: ${w(SHORT.orders)} is ${at.orders}. On a phone it says the whole names.`,
      step`The menu of your account stands at the foot of the menu, under your letters. Choose there between light and dark.`,
      step`${w(TOUR.menu)} in the same menu goes through five things on the pages, as at your first sign-in. Leave it at any moment with ${w(TOUR.skip)} or with Escape.`,
      step`${w(NEWS.title)} there tells what each release brought, the newest first. After a release it opens once by itself.`,
      step`The open book on a page, ${w(STORY.open)}, tells what is happening on it now, what that means and what there is to decide. At its end the page after it tells its own.`,
      step`${w(SIZE.title)} there makes the letters larger and gives the rows more room. It is kept at your account.`,
      step`Press ${w(ACCOUNT.password)} for a new password. At least ten letters or figures.`,
      step`Press ${w(TEAM.me)} for your name, your position, your department and your photo, and to see what you may do.`,
      step`Press ${w(ACCOUNT.out)} on a computer that others use too. After eight hours Nexus asks for the password again by itself.`,
    ],
  },
];

export const ADMIN: Topic[] = [
  {
    id: "for-all",
    title: "Set a report up for everyone",
    right: "accounts",
    steps: [
      step`Have it changed or built for yourself first, and open it under ${at.reports}.`,
      step`Press ${w(MY.forAll)}. You are told what everybody will see. ${w(MY.sure.show.yes)} does it.`,
      step`No figure changes. Whoever changed the report for themselves keeps their own, and takes that of everyone with ${w(MY.asAll)}.`,
      step`${w(MY.onlyMe)} takes it back: you keep it, and the others see what was there before. It stands over the report while you see that of everyone yourself.`,
      step`To take a report off the list of everybody, have it taken off yours first and open it from there. ${w(MY.offAll)} is over it, and ${w(MY.backAll)} brings it back. Nothing is deleted.`,
    ],
  },
  {
    id: "account",
    title: "Make an account",
    right: "accounts",
    steps: [
      step`Open ${at.settings}, then ${w(TEAM.accounts)}. Press ${w(TEAM.add)}.`,
      step`Fill in the name and the name to sign in with, and choose the role. ${w(TEAM.rights)} says what each role may do.`,
      step`Press ${w(TEAM.make)}. The temporary password is shown once. Copy it now, and give it to the person yourself.`,
      step`At the first sign-in Nexus asks the person for a password of their own.`,
    ],
  },
  {
    id: "right",
    title: "Give a right, or take one away",
    right: "accounts",
    steps: [
      step`Open ${at.settings}, then ${w(TEAM.accounts)}, and press the person.`,
      step`Tick what the person may do beside their role. What comes with the role is ticked already and stays.`,
      step`Press ${w(TEAM.saveRights)}. Before anything is saved, Nexus says what the person gets and loses.`,
      step`It holds from the next thing the person presses. Give no more than the work needs.`,
    ],
  },
  {
    id: "signin",
    title: "Help somebody who cannot sign in",
    right: "accounts",
    steps: [
      step`Is the password forgotten? Open the person under ${w(TEAM.accounts)} and press ${w(TEAM.password)}. It is shown once, and it signs the person out everywhere.`,
      step`Is the account closed? Press ${w(TEAM.reopen)}.`,
      step`Does Nexus speak of too many tries? Wait a quarter of an hour. If it does not end, ask whoever looks after the server.`,
    ],
  },
  {
    id: "close",
    title: "Close an account",
    right: "accounts",
    steps: [
      step`Open the person under ${w(TEAM.accounts)} and press ${w(TEAM.close)}.`,
      step`Does the person have open tasks? Choose who takes them. Without that the account stays open.`,
      step`The person is signed out at once. Nothing they wrote is deleted, and ${w(TEAM.reopen)} gives the account back.`,
      step`The last Super Admin cannot be closed. Give the role to somebody else first.`,
    ],
  },
  {
    id: "back",
    title: "Bring an earlier plan back",
    right: "restore",
    steps: [
      step`Open ${at.data} and go down to ${w(UPLOAD.others)}. The last ten are kept.`,
      step`Find the plan by the day of its files and press ${w(UPLOAD.use)}. Nexus asks once more. Then everybody sees that plan.`,
      step`The wrong one stays in the list, so this too can be taken back in the same way. What people wrote, their tasks and their accounts stay as they are.`,
      step`Was only the day of the files wrong? Go back to a plan whose day is not later than the right one. Then upload the files again with the right day.`,
    ],
  },
  {
    id: "assistant",
    title: "Say who may ask, and what it may cost",
    right: "accounts",
    steps: [
      step`Open ${at.settings}, then ${w(ASK.open)}. Every person who may ask can be switched on and off under ${w(ASK.who)}.`,
      step`Under ${w(ASK.month)} and ${w(ASK.day)} you set how much may be used. At the limit it stops until the next month or day. Press ${w(ASK.save)}.`,
      step`Nobody sees more through it than their own account may see, and only who may take Excel files gets files from it.`,
    ],
  },
  {
    id: "error",
    title: "Follow an error number",
    right: "activity",
    steps: [
      step`When Nexus itself fails, it tells the person a number, such as E-12. Ask for it.`,
      step`Open ${at.settings}, then ${at.errors}, and find the number. The line says where it happened, how often, and in which version.`,
      step`Give the whole line to whoever looks after the server. It holds no name and no figure of the plant.`,
      step`Then press ${w(FAULTS.look)}. If it happens again, it is new again.`,
    ],
  },
  {
    id: "who",
    title: "See who did what",
    right: "activity",
    steps: [
      step`Open ${at.settings}, then ${at.activity}. The newest stands first.`,
      step`Choose a person, a kind or the days. What was refused stands there too, with the reason.`,
      step`${w(EXPORT)} writes what you see into an Excel file. Nobody can change or delete a line.`,
    ],
  },
];

/** What a colour says, and every word that has it. */
export const COLOURS = {
  id: "colours",
  title: "What the colours and the words mean",
  says: "A colour never stands alone: a word stands beside it, and it means the same on every page.",
  more: step`What each word means exactly stands in ${at.settings}, under ${at.rules}.`,
};
const MEANS: Record<Tone, string> = {
  danger: "Something is missing, and nothing that is ordered covers it. Begin here.",
  warning: "It hangs on something that is late or not certain. Somebody has to be asked.",
  info: "It is on its way. Sometimes it has to come earlier.",
  success: "It is there, or comes in time.",
  unknown: "Something in the files does not agree or cannot be read. Put it right in Odoo first: until then no advice holds.",
  neutral: "It raises no alarm by itself.",
};
const SAID: { label: string; tone: Tone }[] = [...Object.values(STATE), ...GROUPS.map(({ label, of: [first] }) => ({ label, tone: CONDITION[first!].tone })), ...Object.values(LINE), ...Object.values(TO_DO)];
/** The words of orders, of materials and of what to do, each once, under their colour. */
export const TONES = (Object.keys(MEANS) as Tone[]).map((tone) => ({ tone, means: MEANS[tone], words: [...new Set(SAID.filter((s) => s.tone === tone).map((s) => s.label))] }));
