/** What each page tells of itself (src/stories): one tale of the plant, from the files that come in to the reports that go out. */
import type { ActionKind } from "../api/materials";
import type { Action } from "../api/buying";
import type { Part } from "../board";
import { PAGE } from "./menu";
import { STATE } from "./orders";
import { PART } from "./overview";

/** A number or a name as it is written. */
type Said = string;
const s = (n: number, one: string, other: string) => (n === 1 ? one : other);

export const DATA_STORY = {
  asks: {
    title: (days: Said) => `The figures are ${days} old`,
    today: "The figures are of today",
    text: "Everything Nexus says is worked out from the files of Odoo. What changed there since then is not in it.",
    old: "That is too old to decide with.",
    passed: "Days since the files",
    left: "Days until they are too old",
  },
  now: {
    title: (orders: Said, materials: Said) => `${orders} and ${materials} came with them`,
    text: "This is how the materials stand. One can stand in more than one line.",
    since: (day: Said, more: number, fewer: number, says: (n: number) => Said) => `Since the files of ${day}, ${says(more)} more ${s(more, "material runs", "materials run")} short, and ${says(fewer)} no longer ${s(fewer, "does", "do")}. One can stand in more than one line.`,
  },
  means: {
    title: (says: Said, n: number) => `${says} ${s(n, "place", "places")} in the files need${s(n, "s", "")} a look`,
    text: "Each is a hole in the tale: something there is missing or does not agree, so Nexus cannot be sure of it. It is put right in Odoo.",
    none: "Nothing in the files stands in the way",
    noneText: "Every line that matters could be read, and the files agree with each other.",
  },
  decide: {
    publish: (day: Said) => ({ says: `Publish the files of ${day}`, why: "They are worked out, and wait for you" }),
    upload: { says: "Upload new files", why: "Every page tells of the day of its files" },
    twice: (n: number) => ({ says: `Say whether ${s(n, "it is", "they are")} one need or two`, why: "Written in an order and in a reservation" }),
    findings: (n: number) => ({ says: `Put ${s(n, "it", "them")} right in Odoo`, why: "The list stands on this page, by kind" }),
    excluded: (n: number) => ({ says: `Check that ${s(n, "it may", "they may")} stay out`, why: `Excluded ${s(n, "material raises", "materials raise")} no alert` }),
  },
  next: `The files are in. Where does the plant stand with them? ${PAGE.overview} goes on from here.`,
};

export const OVERVIEW_STORY = {
  asks: {
    title: (before: number, now: number, says: (n: number) => Said) => (before === now ? `${says(now)} ${s(now, "order", "orders")} can start, as many as in the plan before` : `Orders that can start went from ${says(before)} to ${says(now)}`),
    first: (ready: Said, all: Said) => `${ready} of ${all} can start now`,
    text: "Every morning begins with the same question: does the plant stand better than last time?",
    alone: "Every plan begins with the same question: how much of it can start?",
  },
  now: {
    title: {
      purchase: (n, says) => `${says} ${s(n, "material has", "materials have")} to be bought`,
      expedite: (n, says) => `${says} ${s(n, "material comes", "materials come")} too late for a start`,
      late: (n, says) => `${says} ${s(n, "material is", "materials are")} past the delivery day`,
      hold: (n, says) => `${says} ${s(n, "material lies", "materials lie")} on hold while orders wait`,
    } as Record<Exclude<Action, "verify">, (n: number, says: Said) => string>,
    text: "That is what stands in the way most often. A material can stand in more than one line.",
    none: "Nothing has to be bought or asked for",
    noneText: "No purchase, no delivery that is late or comes too late, and no stock on hold that an order misses.",
  },
  means: {
    title: (materials: Said, n: number, month: Said) => `If nobody acts, ${materials} ${s(n, "is", "are")} below zero at the end of ${month}`,
    text: "Each bar is a month, and counts the materials below zero at its end.",
    none: "No material falls below zero",
    noneText: "What is in stock and on its way lasts through all these months.",
  },
  decide: {
    late: (n: number) => ({ says: `Ask ${s(n, "this supplier", "these suppliers")} for a new date`, why: `${s(n, "It has a delivery", "They have deliveries")} past the day` }),
    buy: (n: number) => ({ says: `Buy ${s(n, "this material", "these materials")}`, why: "Stock and deliveries do not cover the need" }),
    expedite: (n: number) => ({ says: `Ask for ${s(n, "this material", "these materials")} earlier`, why: `${s(n, "It comes", "They come")} after an order starts` }),
    verify: { says: "Find out which total is right", why: "The deliveries and the stock report differ" },
    ready: (n: number) => ({ says: `See the ${s(n, "order", "orders")} that can start`, why: "All the material is there" }),
  },
  next: `Which orders are they, and what holds each? ${PAGE.orders} goes on from here.`,
};

export const ORDERS_STORY = {
  asks: {
    title: (ready: number, says: Said, all: Said, n: number) => (!n ? "No order is open in these months" : n === 1 ? `The one open order ${ready ? "can" : "cannot"} start now` : `${ready ? says : "None"} of ${all} can start now`),
    text: (held: number, says: Said) => `Every open order asks the same: is my material here?${held ? ` ${says} ${s(held, "has", "have")} to hear no, and this page says why.` : ""}`,
    after: (n: number, says: Said) => ` ${says} more ${s(n, "waits", "wait")} for deliveries that arrive in time, so there nobody has to act.`,
  },
  now: {
    title: {
      short: (says, n) => `${says} ${s(n, "needs", "need")} more than stock and open deliveries cover`,
      late: (says, n) => `${says} ${s(n, "gets its", "get their")} material after the start`,
      confirm: (says, n) => `${says} ${s(n, "waits", "wait")} for a day nobody has given`,
      fix: (says, n) => `${says} ${s(n, "waits", "wait")} for the files to be put right`,
    } as Record<Part, (says: Said, n: number) => string>,
    only: "That is what holds every order that cannot start.",
    text: (held: Said) => `No other reason holds more of the ${held} that cannot start. Each is counted once, under the reason that weighs most.`,
    none: "Nothing holds an order",
    noneText: "All of them have their material, or it arrives in time.",
    /** What a reason means for whoever plans. */
    why: { short: "Something is needed that neither stock nor open deliveries cover", late: "It is ordered, but comes after the start", confirm: "It is overdue, and no new day is known", fix: "Something in the files is missing or does not agree" } as Record<Part, string>,
    label: (part: Part) => (part === "confirm" ? "No delivery date" : part === "fix" ? "Files to put right" : PART[part].label),
  },
  means: {
    title: (who: string, orders: Said) => `${who} can free ${orders} with one answer`,
    buy: (code: string, orders: Said) => `Buying ${code} alone frees ${orders}`,
    many: "No single answer frees an order",
    manyText: "Every held order waits for two answers or more, or for the files. The names that hold the most come first.",
    text: "Green is what one name frees alone. Grey waits for others too.",
    three: (orders: Said) => `If the first three answer, ${orders} would wait for nothing else.`,
    none: "No order waits for an answer",
    noneText: "No supplier and no purchase stands between an order and its start.",
    buyName: (code: string) => `Buy ${code}`,
  },
  decide: {
    start: (n: number) => ({ says: `Start ${s(n, "it", "them")}, or say why not`, why: `${s(n, "It is", "They are")} ready, and the start has come` }),
    ask: (who: string, dated: boolean, n: number) => ({ says: `Ask ${who} for ${dated ? "an earlier day" : "a new date"}`, why: `Nothing else holds ${s(n, "it", "them")}` }),
    buy: (code: string, n: number) => ({ says: `Buy ${code}`, why: `Nothing else holds ${s(n, "it", "them")}` }),
    old: (n: number) => ({ says: `Ask whether ${s(n, "it is", "they are")} still needed`, why: "The start passed more than 30 days ago" }),
    short: { says: "See what they lack", why: "Something is needed that neither stock nor open deliveries cover" },
    fix: (data: Said) => ({ says: "Put the files right in Odoo", why: `Among the ${data} under ${STATE.data.label}` }),
  },
  next: `And which materials are behind the shortages? ${PAGE.shortages} goes on from here.`,
};

export const SHORTAGES_STORY = {
  asks: {
    nobody: "No open order asks for a material",
    title: (n: number, says: Said, all: Said) => (n ? `${says} of ${all} ${s(n, "needs", "need")} something` : `None of ${all} needs anything`),
    text: "Behind every held order stands a material. This page names each one, and says what would help it. Here each is counted once, under what comes first.",
    fine: "Nothing to do",
  },
  now: {
    /** `same`: how many of them affect as many. */
    title: (code: string, orders: Said, same: Said, n: number) => (n === 1 ? `${code} affects the most: ${orders}` : `${same} materials affect the most: ${orders} each`),
    text: "Where one material touches many orders, one answer helps them all. So ask about these first.",
    none: "No order is affected",
    noneText: "What needs something here is needed by no order in these months.",
  },
  means: {
    title: (call: number, buy: number, says: (n: number) => Said) => (!buy ? `A call is enough for ${says(call)}` : !call ? `${says(buy)} ${s(buy, "has", "have")} to be bought` : `${says(buy)} ${s(buy, "has", "have")} to be bought, for ${says(call)} a call is enough`),
    none: "Nothing has to be bought, and nobody has to be called",
    text: "What has to be bought takes the longest, so begin there.",
    calls: "What is ordered already needs no new order, only a word with the supplier.",
    soon: (day: Said) => `The first start it affects is on ${day}.`,
    turns: {
      buy: { label: "To be bought", why: "Stock and deliveries do not cover it" },
      call: { label: "A call to the supplier", why: "Ordered, but late or too late for a start" },
      quality: { label: "A word from quality", why: "There is stock on hold that may help" },
      files: { label: "The files first", why: "They have to agree before anybody buys" },
    },
  },
  decide: {
    purchase: (n: number) => `Buy ${s(n, "this material", "these materials")}`,
    expedite: (n: number) => `Ask for ${s(n, "this one", "these")} earlier`,
    late: () => "Ask for a new date",
    hold: () => "Ask quality for a release",
    verify: () => "Find out which total is right",
  } satisfies Record<Action, (n: number) => string>,
  next: `How does a material run out, month by month? ${PAGE.materials} goes on from here.`,
};

export const MATERIALS_STORY = {
  asks: {
    title: (short: Said, all: Said, n: number) => `${short} of ${all} ${s(n, "runs", "run")} short`,
    none: "No material runs short",
    text: "Every material is asked the same: is there enough until the last month? One can stand in more than one line.",
  },
  now: {
    title: (materials: Said, month: Said) => `It begins in ${month}, with ${materials}`,
    text: "Each bar is a month, and counts what falls below zero in it for the first time. The first bars are for today, the last ones still have time.",
    none: "No month is short of anything",
    noneText: "What is in stock and on its way lasts to the end.",
    /** For months that begin later than the plan. */
    later: (materials: Said, month: Said) => `In ${month} it is ${materials}`,
    laterText: "Each bar is a month, and counts what is below zero in it and was not in the months of this page before it. The months before these are not told here.",
  },
  means: {
    title: (n: number, says: Said) => `${says} of them ${s(n, "gets", "get")} nothing in these months`,
    all: "All of them get something in these months, and it is not enough",
    text: "A delivery may still stand before these months or after them. So open a material and look, before anybody buys twice.",
    fine: "Nobody has to act",
    fineText: "Every material that orders ask for is there, or on its way.",
    look: (n: number, says: Said) => `${says} ${s(n, "material needs", "materials need")} somebody all the same`,
    lookText: "Nothing runs short, but something comes late, lies on hold or has to be put right first. The decisions say which.",
    none: "Nothing arrives",
    some: "It arrives, not enough",
  },
  decide: {
    buy: (n: number) => ({ says: `Buy ${s(n, "it", "them")}`, why: "Stock and deliveries do not cover the need" }),
    advance: (n: number) => ({ says: `Bring the ${s(n, "delivery", "deliveries")} forward`, why: `${s(n, "It comes", "They come")} after an order starts` }),
    confirm: (n: number) => ({ says: `Ask when ${s(n, "it arrives", "they arrive")}`, why: "The day has passed, and nobody has given a new one" }),
    check: (n: number) => ({ says: `Put the files right for ${s(n, "it", "them")}`, why: "Until then nobody can say whether it is enough" }),
    hold: (n: number) => ({ says: "Ask quality for a release", why: `${s(n, "It has", "They have")} stock on hold that orders miss` }),
    idle: (n: number) => ({ says: `Decide what becomes of ${s(n, "it", "them")}`, why: "In stock, and no open order asks for it" }),
    follow: (code: string, n: number) => ({ says: `Follow ${code} to the end`, why: `${s(n, "This order waits", "So many orders wait")} for it` }),
  },
  next: `Take one of them and follow it through the months. ${PAGE.plan} does that.`,
};

export const PLAN_STORY = {
  asks: {
    title: (code: string, usable: Said) => `${code} begins with ${usable}`,
    why: "Of all that runs short, for no other do more orders wait.",
    any: "Open another one in the list, and the story is of that one.",
    text: "Every plan begins with what can be used today: on hand, less what is on hold.",
    none: "No open order asks for a material",
    rows: { onHand: "On hand", held: "On hold", opening: "Usable" },
  },
  now: {
    title: (demand: Said, incoming: Said) => `Orders ask for ${demand}, and ${incoming} is to come`,
    text: (month: Said) => `Through the end of ${month}.`,
    demand: "Asked for by orders",
    incoming: "To come",
    late: "Of that late, without a day",
    none: "Nothing is asked for",
  },
  means: {
    falls: (month: Said) => `It falls below zero in ${month}`,
    fallsText: (last: Said, month: Said) => `Each bar is what is left at the end of a month. At the end of ${month} it is ${last}.`,
    orange: "Where it is orange, part of it is a delivery whose day has passed.",
    lasts: (month: Said) => `It lasts through the end of ${month}`,
    lastsText: "Each bar is what is left at the end of a month. None falls below zero.",
    hangs: "It lasts only if the late delivery still comes",
    hangsText: (month: Said) => `From ${month} on part of what is left is a delivery whose day has passed, and nobody has given a new one.`,
    unknown: "Nobody can say how long it lasts",
    unknownText: "Something in the files is missing or does not agree. Put it right first.",
    none: "There is no balance to follow",
  },
  decide: {
    check: (code: string) => `Put the files right for ${code}`,
    buy: (code: string) => `Buy ${code}`,
    advance: (code: string) => `Ask for ${code} earlier`,
    confirm: (code: string) => `Ask when ${code} arrives`,
    hold: (code: string) => `Ask quality about ${code}`,
    waiting: (n: number) => ({ says: `See the ${s(n, "order that waits", "orders that wait")}`, why: "Which of them can do without, or start later?" }),
  } satisfies Record<ActionKind, (code: string) => string> & { waiting: unknown },
  next: `Who has to be called, and what has to be bought? ${PAGE.procurement} goes on from here.`,
};

export const BUYING_STORY = {
  asks: {
    title: (n: number, says: Said) => `${says} ${s(n, "supplier owes", "suppliers owe")} us a new date`,
    none: "No supplier owes us a date",
    text: "Every missing material ends with a name: somebody to call, or something to buy. These are the materials under each step.",
  },
  now: {
    title: (who: string, deliveries: Said, same: Said, n: number) => (n === 1 ? `${who} is behind the most: ${deliveries}` : `${same} suppliers are behind the most: ${deliveries} each`),
    text: "Their day has passed, and nobody has given a new one. Until then no order can count on them.",
    oldest: (days: Said) => `The oldest is ${days} late`,
    none: "No delivery is late",
    noneText: "Every open delivery still has its day before it.",
  },
  means: {
    title: (who: string, orders: Said) => `Call ${who} first: that frees ${orders}`,
    most: (who: string, orders: Said, n: number) => `Call ${who} first: ${orders} ${s(n, "waits", "wait")} for it`,
    text: "The longest list is not the first call. Green is what one supplier frees alone, grey waits for others too.",
    first: (day: Said) => `Needed from ${day}`,
    none: "No order waits for a supplier",
    noneText: "What is late is needed by no order of these months.",
  },
  decide: {
    call: (who: string, n: number) => ({ says: `Call ${who}`, why: `${s(n, "This order waits", "So many orders wait")} for it. The words are ready to copy` }),
    late: (n: number, still: number, says: Said) => ({ says: `Ask ${s(n, "this supplier", "these suppliers")} for a new date`, why: still ? `${says} of their deliveries ${s(still, "is", "are")} more than 60 days late: ask whether ${s(still, "it still comes", "they still come")}` : `${s(n, "It has a delivery", "They have deliveries")} past the day` }),
    expedite: (n: number) => ({ says: `Ask for ${s(n, "this material", "these materials")} earlier`, why: `${s(n, "It comes", "They come")} after an order starts` }),
    buy: (n: number) => ({ says: `Hand ${s(n, "it", "them")} over to be bought`, why: "Stock and deliveries do not cover the need" }),
    hold: () => ({ says: "Ask quality for a release", why: "There is stock on hold that may help" }),
    verify: () => ({ says: "Find out which total is right", why: "Nobody should buy before that" }),
  },
  next: `Who does which of these? ${PAGE.tasks} goes on from here.`,
};

export const TASKS_STORY = {
  asks: {
    title: (mine: number, says: Said, all: Said, n: number) => (mine ? `${says} of ${all} ${s(mine, "is", "are")} yours` : `${all} ${s(n, "is", "are")} open, and none is yours`),
    none: "No task is open",
    text: (n: number, done: Said) => `A decision only counts once somebody has it. This page says who has what, and for how long.${n ? ` ${done} ${s(n, "is", "are")} completed.` : ""}`,
    yours: "Yours",
    others: "With others",
  },
  now: {
    title: (who: string, tasks: Said, same: Said, n: number) => (n === 1 ? `${who} has the most: ${tasks}` : `${same} people have the most: ${tasks} each`),
    text: "Where many tasks lie with one person, the next one may wait there too.",
    part: (n: Said) => `Counted from the ${n} that wait the longest.`,
    late: (n: number) => `${n} past ${s(n, "its", "their")} day`,
    none: "Nobody has an open task",
    noneText: "Whatever was given is completed.",
  },
  means: {
    late: (n: number, tasks: Said) => `${tasks} ${s(n, "is", "are")} past the day it was wanted by`,
    oldest: (days: Said, who: string) => `The oldest has been with ${who} for ${days}`,
    text: "These have been with one person the longest. Either something stops them, or nobody needs them any more.",
    none: "Nothing waits",
    noneText: "No task is open, so nothing is held up.",
  },
  decide: {
    own: (title: string, n: number) => ({ says: title, why: `Yours for ${n} ${s(n, "day", "days")}. Do it, or hand it over` }),
    ask: (who: string, title: string, n: number) => ({ says: `Ask ${who} what stops it`, why: `${title}, ${n} ${s(n, "day", "days")}` }),
  },
  next: `What do you watch over yourself? ${PAGE.following} goes on from here.`,
};

export const FOLLOWING_STORY = {
  asks: {
    title: (orders: Said, materials: Said) => `You follow ${[orders, materials].filter(Boolean).join(" and ")}`,
    text: "Nobody can watch a whole plant. The stars stand on what matters to you, and this page says what became of it.",
    none: "You follow nothing yet",
    noneText: "A star on an order or a material brings it here, and you hear of it when a new plan changes it. Only you see your stars.",
    parts: { order: "Orders", material: "Materials" },
  },
  now: {
    title: (says: Said, n: number, worse: Said, w: number) => `${says} of them ${s(n, "is", "are")} not as before${w ? `, and ${worse} got worse` : ""}`,
    same: "All of them stand as in the plan before",
    text: (day: Said) => `Held against the files of ${day}.`,
    none: "There is nothing to hold them against",
    noneText: "What became of them shows here when there is a plan before this one.",
    pending: "The plan before this one is still being worked out. What changed shows here by itself.",
    never: "The plan before this one cannot be compared with it. What changed shows here again with the next plan.",
    empty: "What becomes of them shows here",
    emptyText: "With each new plan this page says what got better and what got worse.",
    as: "As before",
  },
  means: {
    title: (held: Said, all: Said) => `${held} of your ${all} cannot start as planned`,
    text: "Something holds each of these: a shortage, a delivery that comes too late, or a line in the files. A press on the order says what it is.",
    materials: (says: Said, n: number, all: Said) => `${says} of your ${all} ${s(n, "needs", "need")} something`,
    materialsText: "It runs short, or a line in the files has to be checked first.",
    none: "Nothing that you follow is held up",
    noneText: "The material is there, or comes in time.",
    gone: "This plan has nothing of what you follow",
    goneText: "Its files do not have it any more.",
    empty: "So nobody tells you what changes",
    emptyText: "You find it yourself, on the page of each order and each material.",
  },
  decide: {
    worse: (name: string) => `See what holds ${name}`,
    short: (name: string) => `See what can be done for ${name}`,
    better: (name: string) => `Go on with ${name}`,
    gone: (n: number) => ({ says: "Take the star off what is gone", why: `This plan does not have ${s(n, "it", "them")} any more` }),
    begin: { says: "Choose what you want to follow", why: "Press the star beside an order" },
  },
  next: `And who has to hear of all this? ${PAGE.reports} goes on from here.`,
};

export const REPORTS_STORY = {
  asks: {
    title: (n: number, says: Said) => `${says} ${s(n, "report carries", "reports carry")} the tale further`,
    text: "What the plan says has to reach those who were not here. Each report answers the question of one reader.",
    full: "With something to say",
    empty: "Empty today",
  },
  now: {
    title: (name: string, rows: Said, n: number) => `No report is longer than ${name}: ${rows} ${s(n, "row", "rows")}`,
    none: "No report has a row today",
    text: "A long report is for looking things up, not for a meeting.",
  },
  means: {
    title: (name: string, rows: Said, n: number) => `Begin with ${name}: ${rows} ${s(n, "row", "rows")}`,
    none: "There is nothing to send",
    text: "The short ones are what somebody has to act on. Under each stands who it is for.",
  },
  decide: { send: (name: string, excel: boolean) => (excel ? `Open ${name}, and send it` : `Read ${name}`) },
  next: `Tomorrow new files come in, and the tale begins again on the page ${PAGE.data}.`,
};
