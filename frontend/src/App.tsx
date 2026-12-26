import { ALargeSmall, BookOpen, CircleUserRound, Compass, KeyRound, LogOut, Megaphone, MessageSquareQuote, Moon, Search, Sparkles, Sun, SunMoon } from "lucide-react";
import { AppShell, AssistantButton, Button, CommandPalette, Failed, HadiProvider, IconButton, Loading, Menu, StopPage, ToastProvider, useMedia, useStored, useToast, type Command, type Theme } from "hadi-ui";
import { SignInPage } from "hadi-ui/templates";
import { Component, lazy, Suspense, use, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type AnchorHTMLAttributes, type ComponentType, type ReactNode } from "react";
import { Link as RouterLink, Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router";
import { COMPARE, isOpen, MOVED, to } from "./addresses";
import { ahead, useAhead } from "./ahead";
import { ApiError, get, showing } from "./api/call";
import type { Data } from "./api/data";
import { Alone } from "./Alone";
import { broke } from "./api/faults";
import { may, me, signIn, signOut, type User } from "./api/session";
import { readPlans, whoIsThere } from "./api/start";
import type { Glance } from "./api/tasks";
import { forgetViews } from "./api/views";
import { Entrance } from "./Entrance";
import { dropStays, FindsAgain, forgetPlaces, TakesFiles, useAct, useBack, useLoad, useStay, useStays, usePaper, useWhileSeen, Wider, Written, type Begins } from "./hooks";
import { PAGES as KEPT, REPORT_PAGE } from "./kept";
import { OpenAsk, useAsk } from "./ask";
import { Account, Bell, Initials } from "./Bell";
import { OpensWith } from "./KeptViews";
import { forgetMarks, MarksHere } from "./Marks";
import { leaveFull } from "./full";
import { look } from "./look";
import type { TourProps } from "./Tour";
import { NAMES, sizeOf, storeOf, USUAL, wider, type OwnStore, type Size } from "./own";
import { Curtain, Mark, Opens } from "./Mark";
import { Card, Core, Dial, Flagged, Files, Gap, Lift, Months, Plate, Reel, Transformer } from "./Models";
import { AccountsView, ActivityView, AssistantView, BuyingView, CompareView, DataView, FaultsView, FollowingView, GuideView, MapView, MaterialsView, MineView, MyAccount, NotLoaded, OrdersView, OverviewView, PairsView, PlanView, ReplyView, ReportsView, ReportView, RightsView, RulesView, ScreenView, SettingsBegin, SettingsView, ShortageView, TasksView, arrived } from "./pages";
import type { Draft } from "./pages/DataView";
import { PasswordForm } from "./pages/PasswordForm";
import { TeamFrame } from "./pages/TasksAbout";
import { useNewest } from "./newest";
import { News } from "./News";
import { newest as newestRelease } from "./unread";
import { NoPlan, type PageProps } from "./parts";
import { placeOf } from "./place";
import { NexusRing } from "./ring";
import type { PlayerProps } from "./run/Player";
import { monthsIn } from "./range";
import { SizeDialog } from "./SizeDialog";
import { search as searchFor } from "./search";
import { StorySign } from "./Story";
import { Told } from "./story-of";
import { isOn } from "./switches";
import { Tells } from "./tells";
import { AI } from "./words/ask";
import { TOLD } from "./words/data";
import { TELL } from "./words/faults";
import { ACCOUNT, PAGE, SHORT } from "./words/menu";
import { NEWS, RELEASES } from "./words/news";
import { SCREEN } from "./words/screen";
import { ME } from "./words/team";
import { SIZE } from "./words/size";
import { TOUR } from "./words/tour";

/** Seen once by most, so it comes when it is wanted. */
const Tour = lazy<ComponentType<TourProps>>(() => import("./Tour").then((m) => ({ default: m.Tour }), () => ({ default: NoTour })));
function NoTour({ onMissing }: TourProps) {
  const say = useEffectEvent(onMissing);
  useEffect(() => say(), []);
  return null;
}
/** Another number shows it to everybody once more. */
const THIS_TOUR = 1;

const Link = ({ href, ...p }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <RouterLink to={href} state={use(FindsAgain) && !href.includes("?") ? AGAIN : undefined} {...p} />;
const AGAIN: Begins = { begins: true };
/** As it was left. Its place is looked up before it is drawn, which nobody sees. */
const Stay = ({ children }: { children: ReactNode }) => useStay() && children;
const AskPanel = lazy(() => arrived(import("./AskPanel")).then((m) => ({ default: m.AskPanel })));
/** What Ask AI carries out on the pages. Where it does not arrive its answers are there all the same. */
const Player = lazy(() => import("./run/Player").then((m): PlayerHere => ({ default: m.Player }), (): PlayerHere => ({ default: () => null })));
type PlayerHere = { default: ComponentType<PlayerProps> };

/** The columns grow with the letters of the person, and paper has the letters Nexus begins with (size.css). */
const Widths = ({ by, children }: { by: number; children: ReactNode }) => <Wider value={usePaper() ? 1 : by}>{children}</Wider>;

export function App() {
  const [theme, setTheme] = useStored<Theme>("nexus.theme", "system");
  /** What the person set, once it is known who is there. The same one until somebody else signs in: it holds what is not sent yet. */
  const [own, setOwn] = useState<{ of?: number; store: OwnStore; size: Size; out?: boolean } | null>(null);
  const onPerson = useCallback((user: Person) => setOwn((was) => {
    if (!user) return was && { ...was, out: true };
    const theirs = was?.of === user.id ? was : null;
    if (theirs && !theirs.out) return theirs;
    if (!user.own) return theirs && { ...theirs, out: false }; // the version before answers, while a release goes out
    // Whoever was signed out and comes back finds what was on its way then.
    const store = storeOf(user.own, theirs?.store.unsent());
    return { of: user.id, store, size: sizeOf(store.read(NAMES.size)) };
  }), []);
  const store = own?.out ? undefined : own?.store;
  useEffect(() => store?.live(), [store]);
  const size = (!own?.out && own?.size) || USUAL;
  const onSize = (next: Size) => {
    store?.write(NAMES.size, next);
    setOwn((was) => was && { ...was, size: next });
  };
  useLayoutEffect(() => { document.documentElement.dataset.text = size.text; }, [size.text]);
  return (
    <HadiProvider fullPage locale="en-GB" density={size.room} theme={theme} look={look} link={Link} store={store} strings={{ askAbout: AI.first, whatsNew: NEWS.title }}>
      <Fence>
        <ToastProvider>
          <Widths by={wider(size)}>
            <Door theme={theme} onTheme={setTheme} own={store} size={size} onSize={onSize} onPerson={onPerson} />
          </Widths>
        </ToastProvider>
      </Fence>
    </HadiProvider>
  );
}

/** What a fault of a page leaves as it was, and what it does not: files that were only chosen are in this window alone. */
const SAFE = "The plan and every file that was sent are safe. Files that were chosen on Data and not sent yet have to be chosen once more.";

/** Nobody stands beside a television to press a button. It begins again once Nexus answers: before that the browser would show a page of its own, and stay there. */
function BeginsAgain() {
  useWhileSeen(() => void me().then(() => location.reload(), () => undefined), 30_000);
  return null;
}
/** A page, or the panel beside it, that did not arrive says so in its place, and the menu stays. Any other fault goes on to the fence. */
class Arrives extends Component<{ children: ReactNode; title?: string; alone?: boolean }, { fault: unknown }> {
  state: { fault: unknown } = { fault: null };
  static getDerivedStateFromError = (fault: unknown) => ({ fault });
  render() {
    const { fault } = this.state;
    if (!fault) return this.props.children;
    if (!(fault instanceof NotLoaded)) throw fault;
    return (
      <div className="nx-scroll">
        {this.props.alone && <BeginsAgain />}
        <Failed title={this.props.title ?? "This page did not open"} onRetry={() => location.reload()}>Nexus does not answer, or a new version of it is there. {SAFE}</Failed>
      </div>
    );
  }
}

/** A fault in a page says so, in place of an empty screen, and with the number that a Super Admin finds it under (T125). */
class Fence extends Component<{ children: ReactNode }, { broken: boolean; number: string | null }> {
  state = { broken: false, number: null as string | null };
  static getDerivedStateFromError = () => ({ broken: true });
  componentDidCatch(fault: unknown) {
    void broke(location.pathname, fault).then((number) => this.setState({ number }));
  }
  render() {
    const { broken, number } = this.state;
    if (!broken) return this.props.children;
    return (
      <StopPage kind="failed" actions={<Button variant="main" onClick={() => location.assign("/")}>Open Nexus again</Button>}>
        {SAFE}{number && ` ${TELL(number)}`}
        {location.pathname === to.screen() && <BeginsAgain />}
      </StopPage>
    );
  }
}

type Person = User | null | undefined;

interface DoorProps {
  theme: Theme;
  onTheme: (t: Theme) => void;
  own?: OwnStore;
  size: Size;
  onSize: (next: Size) => void;
  onPerson: (user: Person) => void;
}
function Door({ theme, onTheme, own, size, onSize, onPerson }: DoorProps) {
  const [user, put] = useState<Person>(undefined);
  const setUser = (u: Person) => {
    put(u);
    onPerson(u);
  };
  const [why, setWhy] = useState("");
  const { busy, fault, act } = useAct();
  const ask = useEffectEvent(() => void act(() => whoIsThere((plans) => void ahead(location.href, plans)), setUser));
  useEffect(() => ask(), []);
  // Nexus was away for a moment, such as while a release goes out: a television would stand there until somebody comes.
  useWhileSeen(() => void act(me, setUser), user === undefined && fault ? 30_000 : null);
  useEffect(() => { if (user === null) { dropStays(); forgetViews(); } }, [user]);

  if (user === undefined)
    return fault ? (
      <div className="nx-scroll"><Failed title="Nexus did not open" onRetry={() => void act(me, setUser)}>{fault}</Failed></div>
    ) : (
      <Opens />
    );
  if (user === null)
    return (
      <Entrance><SignInPage
        brand={<Mark size={60} />}
        title="Nexus"
        sub="What runs short, when, and what to do"
        busy={busy}
        error={fault || why}
        onSignIn={(name, password) => void act(() => signIn(name, password), setUser)}
      /></Entrance>
    );
  if (user.mustChange) return <Entrance><PasswordForm first brand={<Mark size={60} />} onDone={setUser} /></Entrance>;
  return <><Curtain />{/* Whoever signs in after somebody else finds nothing of theirs, such as a conversation. */}<Frame key={user.id ?? user.fullName} user={user} theme={theme} onTheme={onTheme} own={own} size={size} onSize={onSize} onUser={(u) => { setUser(u); setWhy(""); }} onOut={() => { setUser(null); setWhy("You were signed out. A sign-in lasts eight hours, and ends when the password or the account is changed. Sign in again to go on. Files that were chosen and not sent have to be chosen once more."); }} /></>;
}

interface PageEntry {
  href: string;
  label: string;
  /** Under its sign in the menu of a desk: one word, so that every entry is as high as the next. */
  short?: string;
  icon: ReactNode;
  /** Those of one group stand together, and the last group at the foot of the menu. */
  group: "plan" | "team" | "files";
  /** Left out: Data, which the frame draws itself, since it holds the files that were chosen there, and Tasks, which belong to no plan. */
  view?: {
    Page: ComponentType<PageProps>;
    /** What stands there before the first plan: for whoever uploads, and for whoever only reads. */
    may: string;
    reads: string;
    /** Around it, once the team is there: the way to what needs no plan. */
    begins?: ComponentType<{ user: User; children: ReactNode }>;
  };
}
/** Every page, in the order of the menu (p18). One that is not released yet (switches.ts) is left out, and the others keep their order. */
const PAGES: PageEntry[] = [
  { href: "/overview", label: PAGE.overview, icon: <Transformer />, group: "plan", view: { Page: OverviewView, may: "Nexus works out where the orders and materials stand from four files of Odoo.", reads: "Where the orders and materials stand shows here when a plan is published." } },
  { href: "/materials", label: PAGE.materials, short: SHORT.materials, icon: <Reel />, group: "plan", view: { Page: MaterialsView, may: "Nexus works out what runs short from four files of Odoo.", reads: "What runs short shows here when a plan is published." } },
  { href: "/plan", label: PAGE.plan, short: SHORT.plan, icon: <Months />, group: "plan", view: { Page: PlanView, may: "Nexus works out each month of a material from four files of Odoo.", reads: "Each month of a material shows here when a plan is published." } },
  { href: "/orders", label: PAGE.orders, short: SHORT.orders, icon: <Core />, group: "plan", view: { Page: OrdersView, may: "Nexus works out what each order waits for from four files of Odoo.", reads: "What each order waits for shows here when a plan is published." } },
  { href: "/shortages", label: PAGE.shortages, short: SHORT.shortages, icon: <Gap />, group: "plan", view: { Page: ShortageView, may: "Nexus works out how much is missing of each material from four files of Odoo.", reads: "How much is missing of each material shows here when a plan is published." } },
  { href: "/procurement", label: PAGE.procurement, icon: <Lift />, group: "plan", view: { Page: BuyingView, may: "Nexus works out whom to call and what to buy from four files of Odoo.", reads: "Whom to call and what to buy shows here when a plan is published." } },
  { href: "/reports", label: PAGE.reports, icon: <Plate />, group: "team", view: { Page: ReportsView, may: "Nexus writes its reports from four files of Odoo.", reads: "The reports show here when a plan is published." } },
  { href: "/tasks", label: PAGE.tasks, icon: <Card />, group: "team" },
  { href: "/following", label: PAGE.following, icon: <Flagged />, group: "team", view: { Page: FollowingView, may: "Orders and materials are followed from their lists, so four files of Odoo come first.", reads: "The orders and materials you follow show here when a plan is published." } },
  { href: "/data", label: PAGE.data, icon: <Files />, group: "files" },
  { href: "/settings", label: PAGE.settings, icon: <Dial />, group: "files", view: { Page: SettingsView, begins: SettingsBegin, may: "Materials are excluded from the ones that open orders ask for, so four files of Odoo come first.", reads: "Which materials are excluded shows here when a plan is published." } },
];

/** With the view that the person chose for it. The other pages have none. */
const opens = (page: string, first: string, drawn: ReactNode) => (page in KEPT ? <OpensWith page={page} first={first}>{drawn}</OpensWith> : drawn);
/** Before the first plan. */
const begins = (Around: ComponentType<{ user: User; children: ReactNode }> | undefined, user: User, drawn: ReactNode) => (Around && isOpen(to.accounts()) ? <Around user={user}>{drawn}</Around> : drawn);
/** The same of a report, each of which has views of its own. */
const OneReport = (props: PageProps) => <OpensWith page={REPORT_PAGE(useParams().id!)} first={props.active.cutoff}><ReportView {...props} /></OpensWith>;

interface FrameProps {
  user: User;
  theme: Theme;
  onTheme: (t: Theme) => void;
  /** Left out while the version before answers: then what is set stays in this browser, and there is no tour. */
  own?: OwnStore;
  size: Size;
  onSize: (next: Size) => void;
  onUser: (u: Person) => void;
  /** The server does not know this person any more. */
  onOut: () => void;
}
function Frame({ user, theme, onTheme, own, size, onSize, onUser, onOut }: FrameProps) {
  const { pathname, search } = useLocation();
  const go = useNavigate();
  const pages = PAGES.filter((p) => isOpen(p.href));
  useEffect(() => () => { forgetPlaces(); forgetMarks(); }, []);
  useStays();
  useBack();
  useLayoutEffect(() => leaveFull, [pathname]);
  const toast = useToast();
  const [searching, setSearching] = useState(false);
  const small = useMedia("(max-width: 1023px)");
  const over = useMedia("(max-width: 1279px)"); // the assistant lies over the page (hadi-ui)
  const [password, setPassword] = useState(false);
  const [sizing, setSizing] = useState(false);
  const [news, setNews] = useState(false);
  /** The cards over figures and names. */
  const [explains, setExplains] = useStored("nexus.explains", true);
  const [draft, setDraft] = useState<Draft>({ files: [] });
  /** Where the button of the action ring stands in the side menu. */
  const [foot, setFoot] = useState<HTMLElement | null>(null);

  const askWho = () => void me().then((u) => (u ? onUser(u) : onOut()), () => undefined);
  const whoIsIt = (e: ApiError) => {
    if (["sign_in", "new_password", "not_allowed"].includes(e.code)) askWho();
  };
  const plan = useLoad("data", readPlans, whoIsIt);
  const { again } = plan;
  useAhead(plan.data, pages.map((p) => p.href));
  useWhileSeen(again, !plan.data && plan.error && !plan.busy ? 30_000 : null);
  /** What every page does with an answer that says: not you, or not this plan any more. */
  const stop = (e: ApiError) => (e.code === "stale" ? again() : whoIsIt(e));
  /** Asked for from the menu. The first time it comes by itself, on the page that everybody lands on. */
  const [touring, setTouring] = useState(false);
  /** Not again in this window, whatever the account says. */
  const [toured, setToured] = useState(false);
  const { revision, defaultMonths, upload, today, written, judging, judgedWith } = plan.data ?? {};
  const active = plan.data?.published.find((b) => b.inUse);
  const tour = !!active && (touring || (!!own && !toured && own.read(NAMES.tour) !== THIS_TOUR && pathname === to.overview()));
  // It goes from page to page, and is on until it is ended.
  if (tour && !touring) setTouring(true);

  const endTour = () => {
    setTouring(false);
    setToured(true);
    // Whoever begins here has seen Nexus as it is now, so nothing of it is news to them.
    if (own && own.read(NAMES.tour) === undefined && own.read(NAMES.news) === undefined) own.write(NAMES.news, newestRelease(RELEASES));
    own?.write(NAMES.tour, THIS_TOUR);
  };

  // Someone else published, or this page was left open over the night: read the plan in use again (p5).
  const silent = useRef(false);
  const team = isOn("team");
  const [told, setTold] = useState<Glance>();
  const newest = useNewest(draft.files.length > 0 || pathname.startsWith("/procurement/reply"));
  const ask = () => {
    newest.asked();
    return get<{ site?: string; revision: number; today: string; written?: number; judging?: Data["judging"]; tasks?: Glance }>(`/api/revision${team ? "?team=1" : ""}`).then(
      (r) => {
        if (team) setTold(r.tasks);
        if (silent.current) toast("Nexus answers again.");
        silent.current = false;
        newest.hears(r.site);
        if (revision !== undefined && (r.revision !== revision || r.today !== today || (r.written !== undefined && (r.written !== written || r.judging !== judging)))) again();
      },
      (e: unknown) => {
        if (!(e instanceof ApiError)) return;
        if (e.code === "offline" && !silent.current) {
          silent.current = true;
          toast("Nexus does not answer. What you see stays, and may be old.");
        }
        stop(e);
      },
    );
  };
  useWhileSeen(() => void ask(), 60_000);
  // How many tasks are mine stands in the menu from the start, and not after a minute.
  const first = useEffectEvent(() => { if (team) void ask(); });
  useEffect(() => first(), []);
  // Whichever page found it first, the person hears that the plan is another one, unless they changed it here.
  const shown = useRef(revision);
  // The same plan, written anew and with a new number, was worked out again: something written twice was taken off or given back (D019).
  const worksOn = useRef({ plan: active?.id, written, due: false });
  useEffect(() => {
    const was = worksOn.current;
    const same = was.plan !== undefined && was.plan === active?.id;
    const newer = shown.current !== undefined && revision !== undefined && revision > shown.current;
    if (newer) toast(same && written !== was.written ? TOLD.again : "Somebody changed the plan in use. You see the new one.");
    else if (same && was.due && judging !== "due" && revision === shown.current) toast(TOLD.stayed);
    if (revision !== undefined && revision > (shown.current ?? -1)) shown.current = revision;
    worksOn.current = { plan: active?.id, written, due: judging === "due" };
  }, [revision, active?.id, written, judging, toast]);

  // The plan keeps its number when it is judged again, such as after a change of the list of excluded materials (D018).
  // What is asked with is set before the pages ask: their effects come after this one.
  useLayoutEffect(() => { if (written !== undefined) showing(written); }, [written]);
  // While two versions of Nexus run side by side it can be written again with the list it had: then there is nothing to tell.
  const judged = useRef({ revision, written, with: judgedWith });
  useEffect(() => {
    const was = judged.current;
    const now = { revision, written: written ?? was.written, with: judgedWith ?? was.with };
    if (was.revision === revision && was.with !== undefined && was.written !== now.written && was.with !== now.with) toast("The plan is judged again. You see it as it is now.");
    judged.current = now;
  }, [revision, written, judgedWith, toast]);

  // An upload is followed from here, so that whoever went on to another page hears of its end.
  // A reading that is still on its way is let in: asking again would throw it away, and with a slow server for ever.
  const working = upload?.state === "waiting" || upload?.state === "working";
  useWhileSeen(() => { if (!plan.busy) again(); }, working || judging === "pending" || judging === "due" ? 1500 : upload?.state === "ready" ? 30_000 : null);
  const before = useRef(upload);
  const worked = useRef(upload?.state === "ready" ? upload.id : null);
  useEffect(() => {
    const old = before.current;
    before.current = upload;
    const again = upload?.id === worked.current; // only compared once more, since the plan in use changed
    if (upload?.state === "ready") worked.current = upload.id;
    if (!old || !user.mayPublish) return;
    if (upload && upload.id !== old.id && upload.uploadedBy !== user.fullName) toast(`${upload.uploadedBy} uploaded other files. They took the place of the ones before.`);
    if (upload?.state === "ready" && upload.mine !== false && old.state !== "ready" && !again && pathname !== to.data()) toast("The new files are worked out. See them on the page Data, then publish.");
    if (upload?.state === "refused" && old.state !== "refused" && pathname !== to.data()) toast("The new files were not taken. The page Data says why.");
    if (!upload && old.state === "ready" && old.mine !== false && old.until && new Date(old.until) <= new Date()) toast("The upload waited an hour and was dropped. Upload the files again.");
  }, [upload, user, pathname, toast]);

  const items = pages.map(({ href, label, short, icon, group }) => ({ href, label, short, icon, group, current: pathname.startsWith(href), count: href === "/tasks" ? told?.mine : href === "/data" && upload?.state === "ready" && upload.mine !== false && user.mayPublish ? 1 : undefined }));
  const title = items.find((i) => i.current)?.label ?? (pathname === to.me() && isOpen(to.me()) ? ME.title : pathname === to.guide() ? ACCOUNT.guide : pathname === to.screen() ? SCREEN.title : "Nexus");
  useEffect(() => {
    document.title = title === "Nexus" ? title : `${title} · Nexus`;
  }, [title]);

  const find = async (text: string): Promise<Command[]> => {
    if (!revision || !defaultMonths) return [];
    const at = new URLSearchParams(search);
    const months = at.has("months") || at.has("from") ? monthsIn((name) => at.get(name) ?? "", defaultMonths) : undefined;
    const found = await searchFor(text, revision, defaultMonths, months);
    return found.map(({ href, ...hit }) => ({ ...hit, run: () => { if (href) void go(href); } }));
  };

  const mayAsk = may(user, "assistant") && isOn("assistant");
  const asking = useAsk(mayAsk, stop);
  const { open: asks, onOpen: openAsk } = asking;
  useEffect(() => {
    if (!mayAsk) return;
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.code !== "KeyI") return;
      e.preventDefault();
      openAsk(!asks);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [mayAsk, asks, openAsk]);

  const tale = plan.data && active ? { plan: plan.data, active, user, onStop: stop } : null;
  const bell = team && <Bell mine={may(user, "tasks")} told={told} onTold={() => void ask()} onStop={stop} onAnswer={mayAsk ? (answer) => asking.show({ answer }) : undefined} />;
  const themes: { value: Theme; label: string; icon: ReactNode }[] = [
    { value: "light", label: "Light", icon: <Sun /> },
    { value: "dark", label: "Dark", icon: <Moon /> },
    { value: "system", label: "As the computer", icon: <SunMoon /> },
  ];
  // At a desk the menu is always narrow (the owner's wish), and the button that made it wide is gone (menu.css). Whoever left it wide finds it narrow too: here where only the browser keeps it, in own.ts where the account does.
  useState(() => { try { localStorage.removeItem("hadi.menu.narrow"); } catch { /* where nothing is kept it is narrow */ } });
  // A question that is not taken yet, or was refused, stands nowhere else (newest.ts).
  const waits = <i hidden data-unsaved={!!asking.sending || undefined} />;
  // The large screen has nothing around it. Before the first plan its address leads to the first page, below.
  if (plan.data && active && pathname === to.screen() && isOpen(to.screen()))
    return (
      <Written value={plan.data.written}>
        {waits}
        <Arrives alone><Suspense fallback={null}><ScreenView plan={plan.data} active={active} user={user} onStop={stop} onChange={again} /></Suspense></Arrives>
      </Written>
    );
  return (
    <FindsAgain value>
    <AppShell
      menu="narrow"
      brand={<span className="hd-row"><Mark size={36} /> <strong>Nexus</strong></span>}
      mark={<Mark size={36} />}
      title={title}
      items={items}
      // On a desk the search is Ctrl and K, and the page keeps the height of a top bar (the owner’s wish).
      onSearch={small ? () => setSearching(true) : undefined}
      notifications={small && <>{isOn("ring") && active && <span className="nx-foot-ring" ref={setFoot} />}{bell}</>}
      assistant={small && mayAsk && <AssistantButton name={AI.name} open={asks} onOpen={openAsk} busy={asking.busy} />}
      panel={asks && (
        <Alone instead={(number) => <div className="nx-scroll"><Failed title={AI.broke} onRetry={() => location.reload()}>{AI.stands}{number && ` ${TELL(number)}`}</Failed></div>}>
          <Arrives title={AI.away}><Suspense fallback={null}><AskPanel asking={asking} revision={revision} over={over} onStop={stop} /></Suspense></Arrives>
        </Alone>
      )}
      foot={
        <Account ring={!small && <>{isOn("ring") && active && <span className="nx-foot-ring" ref={setFoot} />}</>}><Menu
          trigger={<IconButton label={`Account of ${user.fullName}`} icon={<Initials of={user.fullName} />} />}
          items={[
            ...themes.map((t) => ({ label: t.label, icon: t.icon, keys: theme === t.value ? "✓" : undefined, onSelect: () => onTheme(t.value) })),
            ...(own ? [{ label: SIZE.title, icon: <ALargeSmall />, onSelect: () => setSizing(true) }] : []),
            "line",
            { label: ACCOUNT.explains, icon: <MessageSquareQuote />, keys: explains ? "✓" : undefined, onSelect: () => setExplains(!explains) },
            { label: ACCOUNT.search, icon: <Search />, keys: small ? undefined : "Ctrl K", onSelect: () => setSearching(true) },
            ...(isOpen(to.me()) ? [{ label: ME.title, icon: <CircleUserRound />, onSelect: () => void go(to.me()) }] : []),
            ...(isOpen(to.guide()) ? [{ label: ACCOUNT.guide, icon: <BookOpen />, onSelect: () => void go(to.guide()) }] : []),
            { label: NEWS.title, icon: <Megaphone />, onSelect: () => setNews(true) },
            ...(active ? [{ label: TOUR.menu, icon: <Compass />, onSelect: () => setTouring(true) }] : []),
            { label: ACCOUNT.password, icon: <KeyRound />, onSelect: () => setPassword(true) },
            { label: ACCOUNT.out, icon: <LogOut />, onSelect: () => void (own?.flush() ?? Promise.resolve()).then(signOut).then(onUser, (e: Error) => toast(e.message)) },
          ]}
        /></Account>
      }
    >
      <FindsAgain value={false}>
      {waits}
      {!small && (
        <div className="nx-corner">
          <Written value={plan.data?.written ?? 0}><Told value={tale}><StorySign /></Told></Written>
          {mayAsk && <Button className="nx-ask" variant="quiet" icon={<Sparkles />} title={AI.open} aria-label={AI.open} aria-expanded={asks} aria-busy={asking.busy || undefined} onClick={() => openAsk(!asks)}><span>{AI.name}</span></Button>}
          {bell}
        </div>
      )}
      <CommandPalette
        open={searching}
        onOpen={setSearching}
        commands={pages.map((p) => ({ id: p.href, label: p.label, icon: p.icon, group: "Pages", run: () => void go(p.href, { state: AGAIN }) }))}
        find={find}
      />
      {tour && <Suspense><Tour user={user} small={small} onDone={endTour} onMissing={() => { setTouring(false); setToured(true); toast(TOUR.missing); }} /></Suspense>}
      <News user={user} own={own} ready={!!plan.data && !tour} asked={news} onClose={() => setNews(false)} />
      {sizing && <SizeDialog size={size} onSize={onSize} onClose={() => setSizing(false)} />}
      {password && <PasswordForm onClose={() => setPassword(false)} onDone={(u) => { onUser(u); setPassword(false); toast("Your password is changed."); }} />}
      {plan.data ? (
        <Written value={plan.data.written}>
        <TakesFiles value={may(user, "export")}>
        <MarksHere value={isOn("marks") && active ? { revision: plan.data.revision, mayWrite: may(user, "reasons"), onStop: stop } : null}>
        <Told value={tale}>
        <TeamFrame team={team && may(user, "tasks") ? { touched: told?.touched ?? null, onTold: () => void ask(), onStop: stop } : null}>
        {isOn("ring") && active && (
          <Suspense>
            <NexusRing user={user} plan={plan.data} pages={pages.filter((p) => p.href !== to.settings())} title={title} small={small} foot={foot} onTheme={onTheme} onSearch={() => setSearching(true)} onAsk={mayAsk ? asking.about : undefined} onTask={team ? () => void ask() : undefined} onStop={stop} />
          </Suspense>
        )}
        {active && explains && <Tells revision={plan.data.revision} months={plan.data.defaultMonths} cutoff={active.cutoff} onStop={stop} />}
        {mayAsk && active && (asking.open || asking.talk) && (
          <Alone><Suspense>
            <Player asking={asking} revision={plan.data.revision} months={plan.data.defaultMonths} title={title} small={small} over={over} onTask={() => void ask()} onStop={stop} />
          </Suspense></Alone>
        )}
        <OpenAsk value={mayAsk ? {
          ask: (question) => {
            openAsk(true);
            if (!question) return;
            if (asking.busy) toast(AI.still);
            else asking.send(question, placeOf(pathname, search).place);
          },
          show: asking.show,
          busy: asking.busy,
          ended: asking.ended,
          turn: asking.turn,
          onStop: stop,
        } : null}>
        <Arrives key={pathname}>
          <Stay>
          <Suspense fallback={<div className="nx-scroll"><Loading rows={12} /></div>}>
            <Routes>
              <Route path="/" element={<Navigate to={active && isOpen("/overview") ? "/overview" : "/materials"} replace />} />
              {pages.map(({ href, label, view }) => (
                <Route
                  key={href}
                  path={href}
                  element={
                    href === "/tasks" ? (
                      <TasksView plan={plan.data!} active={active} user={user} onStop={stop} told={told} onTold={() => void ask()} />
                    ) : !view ? (
                      <DataView plan={plan.data!} user={user} onStop={stop} onChange={again} onMine={(r) => (shown.current = r)} draft={draft} onDraft={setDraft} />
                    ) : active ? (
                      opens(href.slice(1), active.cutoff, <view.Page plan={plan.data!} active={active} user={user} onStop={stop} onChange={again} />)
                    ) : (
                      begins(view.begins, user, <NoPlan title={label} mayPublish={user.mayPublish} may={view.may} reads={view.reads} />)
                    )
                  }
                />
              ))}
              {mayAsk && isOpen(to.mine()) && <Route path={to.mine()} element={<MineView onStop={stop} onAsk={() => openAsk(true)} />} />}
              <Route path="/reports/:id" element={active && isOpen(to.reports()) ? <OneReport plan={plan.data} active={active} user={user} onStop={stop} onChange={again} /> : <Navigate to={to.reports()} replace />} />
              {isOpen(to.screen()) && <Route path={to.screen()} element={<Navigate to={to.overview()} replace />} />}
              {active && isOpen("/orders/map") && <Route path="/orders/map" element={<MapView plan={plan.data} active={active} user={user} onStop={stop} onChange={again} />} />}
              {active && Object.entries(COMPARE).map(([kind, path]) => isOpen(path) && <Route key={path} path={path} element={<CompareView kind={kind as keyof typeof COMPARE} plan={plan.data!} active={active} user={user} onStop={stop} onChange={again} />} />)}
              {active && mayAsk && isOpen("/procurement/reply") && ["/procurement/reply", "/procurement/reply/:key"].map((path) => <Route key={path} path={path} element={<ReplyView plan={plan.data!} active={active} user={user} onStop={stop} onChange={again} />} />)}
              {isOpen(to.twice()) && <Route path={to.twice()} element={active ? <PairsView plan={plan.data!} active={active} user={user} onStop={stop} onChange={again} /> : <Navigate to={to.data()} replace />} />}
              {isOpen(to.rules()) && <Route path={to.rules()} element={<RulesView user={user} onStop={stop} />} />}
              {may(user, "accounts") && isOpen(to.accounts()) && <Route path={to.accounts()} element={<AccountsView user={user} onStop={stop} onSelf={askWho} />} />}
              {may(user, "accounts") && isOpen(to.rights()) && <Route path={to.rights()} element={<RightsView user={user} onStop={stop} />} />}
              {may(user, "accounts") && isOpen(to.assistant()) && <Route path={to.assistant()} element={<AssistantView user={user} onStop={stop} />} />}
              {isOpen(to.me()) && <Route path={to.me()} element={<MyAccount user={user} onStop={stop} onUser={onUser} onSelf={askWho} />} />}
              {may(user, "activity") && isOpen(to.activity()) && <Route path={to.activity()} element={<ActivityView user={user} onStop={stop} />} />}
              {may(user, "activity") && isOpen(to.faults()) && <Route path={to.faults()} element={<FaultsView user={user} onStop={stop} />} />}
              {isOpen(to.guide()) && <Route path={to.guide()} element={<GuideView user={user} />} />}
              {/* Not released yet: its address leads to Material Explorer. */}
              {PAGES.filter((p) => !pages.includes(p)).map((p) => <Route key={p.href} path={p.href} element={<Navigate to="/materials" replace />} />)}
              {Object.entries(MOVED).map(([from, now]) => <Route key={from} path={from} element={<Navigate to={{ pathname: now, search }} replace />} />)}
              <Route path="*" element={<StopPage kind="missing" actions={<Button variant="main" onClick={() => void go("/materials")}>Open the materials</Button>} />} />
            </Routes>
          </Suspense>
          </Stay>
        </Arrives>
        </OpenAsk>
        </TeamFrame>
        </Told>
        </MarksHere>
        </TakesFiles>
        </Written>
      ) : plan.error && !plan.busy ? (
        <div className="nx-scroll"><Failed title="The plan could not be read" onRetry={again}>{plan.error.message}</Failed></div>
      ) : (
        <div className="nx-scroll"><Loading rows={12} /></div>
      )}
      </FindsAgain>
    </AppShell>
    </FindsAgain>
  );
}
