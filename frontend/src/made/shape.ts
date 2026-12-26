/** What answers.ts and materials.ts have to hold: one of each answer, and every name that stands in them. */
import type { Account, Accounts, Profile, Someone, WithPassword } from "../api/accounts";
import type { Activity } from "../api/activity";
import type { AiSettings, Asked, Colleague, Did, Mine, Opening, SharedAnswer, SharedRow, Talked, Talks } from "../api/ai";
import type { Arrivals } from "../api/arrivals";
import type { Board, OneWeek, Weeks } from "../api/board";
import type { BuyDetail, Buying, Delivery, Origin, SupplierDetail } from "../api/buying";
import type { ExcludedList, FoundToExclude, Look } from "../api/excluded";
import type { Look as Looked, Mine as MyBoard, Theirs } from "../api/dashboard";
import type { Faults } from "../api/faults";
import type { By, IdleMaterials, MaterialDetail, MaterialNear, MaterialPeriods, Materials, Shortages } from "../api/materials";
import type { Cause, Check, Kind, OrderDetail, OrderMap, OrderRow, Orders, Reason, State, There, Why, Written } from "../api/orders";
import type { Data } from "../api/data";
import type { Likely } from "../api/likely";
import type { Morning } from "../api/morning";
import type { Notices } from "../api/notices";
import type { Odd } from "../api/odd";
import type { Overview } from "../api/overview";
import type { MaterialPlans, Plans } from "../api/plans";
import type { PairDetail, PairLook, Pairs } from "../api/pairs";
import type { Effect, Promises, Reply } from "../api/reply";
import type { MyReports, Over, Packed, Reports } from "../api/reports";
import type { Rescue } from "../api/rescue";
import type { Rules } from "../api/rules";
import type { TaskDetail, TaskRow, Tasks } from "../api/tasks";

/** Each name of a type once. One that the server never says is missing there, so `tsc` finds it. */
type Every<Name extends string> = Record<Name, true>;

export interface Refused {
  status: number;
  /** `notes` with `changed`. */
  body: { code: string; message: string; notes?: There[] };
}
export interface Answers {
  orders: Orders;
  /** The panel of each order. */
  order: OrderDetail[];
  /** What each waits for, by its day. */
  arrivals: Arrivals;
  /** What the drawing of each order has beside its panel. */
  map: Pick<OrderMap, "gives" | "ties">[];
  buying: Buying;
  /** By the key of the supplier. */
  supplier: Record<string, SupplierDetail>;
  /** By `code|unit`. */
  toBuy: Record<string, BuyDetail>;
  overview: Overview;
  /** The two views of Overview, and each of its weeks. */
  board: Board;
  weeks: Weeks;
  week: OneWeek[];
  /** The shortages of the plans that are kept, and one material in each. */
  earlierPlans: Plans;
  overPlans: MaterialPlans;
  /** January by day, and three of its days. */
  days: Weeks;
  day: OneWeek[];
  rules: Rules;
  reports: Reports;
  /** By its id. */
  report: Record<string, Packed>;
  /** QC hold impact on the month end that somebody chose. */
  holdAt: Record<string, Packed>;
  /** What each reason answers when it is written. */
  reasons: Record<Reason, Written[]>;
  copied: Written[];
  refusals: Record<
    "changed" | "changedMark" | "goneReason" | "goneMark" | "goneOrder" | "goneSupplier" | "goneToBuy" | "not_allowed" | "stale" | "steps_never" | "steps_pending",
    Refused
  >;
  seen: {
    state: Every<State>;
    /** `left_out` is in excluded.ts, `written_twice` in pairs.ts; with both at once there is `twice_left_out`. */
    why: Every<Exclude<Why, "left_out" | "written_twice" | "twice_left_out">>;
    secFrom: Every<OrderRow["secFrom"]>;
    kind: Every<Kind>;
    cause: Every<Cause>;
    file: Every<Check["file"]>;
    origin: Every<Origin>;
    delivery: Every<Delivery["kind"]>;
  };
}
/** Of excluded.ts: a plan with bolts that are excluded. */
export interface ExcludedAnswers {
  empty: ExcludedList;
  list: ExcludedList;
  find: FoundToExclude;
  look: Look;
  orders: Orders;
  /** The panel of an order that asks for one: it says how many, and not which. */
  order: OrderDetail;
  refusals: Record<"changed" | "gone" | "not_allowed" | "text" | "why", { status: number; body: { code: string; message: string; list?: ExcludedList } }>;
}
/** Of pairs.ts: a plan with orders that are written twice. */
export interface PairAnswers {
  /** Nothing is decided yet. */
  open: EveryPage;
  /** Before 6 KG and 5 KG of the first pair are approved. */
  look: PairLook;
  refusals: Record<"had" | "proof" | "not_allowed" | "changed" | "working", { status: number; body: { code: string; message: string; row?: number; pair?: PairDetail } }>;
  /** They are approved, and two others are two real needs. The plan is not worked out again yet. */
  due: PairPages;
  /** It is. */
  off: EveryPage;
  /** New files with the same two orders. */
  again: PairPages;
}
export interface PairPages {
  data: Data;
  pairs: Pairs;
  /** The panel of each. */
  pair: PairDetail[];
}
export interface EveryPage extends PairPages {
  materials: Materials;
  material: MaterialDetail[];
  shortages: Shortages;
  orders: Orders;
  order: OrderDetail[];
  overview: Overview;
  buying: Buying;
  supplier: Record<string, SupplierDetail>;
  toBuy: Record<string, BuyDetail>;
}
/** Of materials.ts. */
export interface MaterialAnswers {
  list: Materials;
  /** The panel of each material of the list. */
  detail: MaterialDetail[];
  idle: IdleMaterials;
  shortages: Shortages;
  /** Three months by week, and from January on by half month and by month, with the panels of some of them. */
  cut: Record<Exclude<By, "day">, { list: MaterialPeriods; detail: MaterialDetail[] }>;
  /** The way of a chart into a month, by the name of each step in an address: `2027-02.1.day`. */
  near: Record<string, MaterialNear>;
}
/** Tasks of which the days are set: one handed over and written on, one about each kind of thing, one about nothing and completed. */
export interface TaskAnswers {
  mine: Tasks;
  team: Tasks;
  done: Tasks;
  about: { rows: TaskRow[]; done: number };
  /** Each of them, by its number. */
  one: TaskDetail[];
  /** The first, when its order is not in the plan of today. */
  gone: TaskDetail;
  completed: TaskDetail;
  refusals: Record<"changed" | "done" | "same_person" | "handTo", { status: number; body: { code: string; message: string; task?: TaskDetail; account?: Account } }>;
}
/** Of team.ts: a few accounts and what was done to them, and what broke. */
export interface TeamAnswers {
  /** The first Super Admin alone. */
  start: Accounts;
  photo: { photo: number | null };
  made: WithPassword;
  password: WithPassword;
  changed: { account: Account };
  closed: { account: Account };
  accounts: Accounts;
  people: { people: Someone[] };
  profile: Profile;
  refusals: Record<"last" | "changed" | "taken" | "email", { status: number; body: { code: string; message: string; account?: Account } }>;
  activity: Activity;
  /** After one was looked at. */
  seen: Faults;
  faults: Faults;
  tasks: TaskAnswers;
  /** What a Super Admin finds at the bell, and what a Viewer does. */
  notices: { mine: Notices; reads: Notices };
}
/** Of shown.ts: a dashboard that is kept and shown, and the figures of every ready card. */
export interface DashboardAnswers {
  empty: MyBoard;
  mine: MyBoard;
  theirs: Theirs;
  changed: { status: number; body: { code: string; message: string; dashboard: MyBoard } };
  gone: Refused;
  look: Looked;
  sliced: Looked;
  /** Slicers that leave nothing. */
  nothing: Looked;
  /** Two of the months by week. */
  near: Looked;
}
/** How the reports of a person stand at one moment: `few`: over the first three rows alone. */
export interface Stands {
  own: MyReports;
  late: Packed;
  few: Over;
}
export interface LookAnswers {
  /** One request about two reports, and what stood there before it. */
  ask: Asked;
  first: Stands;
  /** By the number of the step that was just done. */
  after: Record<string, Stands>;
  /** Then: `Original`, Undo of that, the other report brought back, and the whole request undone. */
  original: Stands;
  again: Stands;
  back: Stands;
  undone: Stands;
  /** Of a page that has not seen the last change. */
  changed: { status: number; body: { code: string; message: string; mine: MyReports } };
}
/** The same of a report that is built from nothing. */
export interface StandsBuilt {
  own: MyReports;
  /** What its address says: the report, or why there is none. */
  report: Packed | { status: number; body: { code: string; message: string } };
  few?: Over;
}
export interface BuiltAnswers {
  id: string;
  ask: Asked;
  first: StandsBuilt;
  after: Record<string, StandsBuilt>;
  /** Then: the whole request undone, and the report brought back. */
  undone: StandsBuilt;
  back: StandsBuilt;
  /** And by the press of a Super Admin: shown to everyone, off their list, on it again, and only their own. */
  all: Record<string, StandsBuilt>;
}
export interface AiAnswers {
  opening: Opening;
  /** One in English, one in Arabic, one with a chart. */
  answers: Asked[];
  /** Their conversations, and who can get an answer of them. */
  list: Talks;
  people: { people: Colleague[] };
  /** What a colleague shared with whoever asks here. */
  shared: { rows: SharedRow[]; one: SharedAnswer };
  /** With a file and a report, an alert, a task and a page, a message, and a material to be excluded, before any press; `did`: after it, of the first three. */
  makes: Record<"report" | "alert" | "task" | "message" | "exclude" | "board", Asked>;
  did: Record<string, Did>[];
  /** Carried out on the pages: a list with its file, a message, and two forms that wait for a press. */
  runs: Record<"list" | "letter" | "exclude" | "task", Asked>;
  mine: Mine;
  waiting: Talked;
  failed: Talked;
  settings: AiSettings;
  /** Somebody else changed them just before. */
  changed: Refused;
  day: Opening;
  off: Opening;
}
export interface AheadAnswers {
  /** Without a plan before, and with one. */
  morning: { first: Morning; then: Morning };
  reply: { read: Reply; effect: Effect; kept: Reply };
  promises: Promises;
  /** By the name of the order. */
  rescue: Record<string, Rescue>;
  likely: Likely;
  /** Before and after one of them was called right. */
  odd: { found: Odd; right: Odd };
}
