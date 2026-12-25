/**
 * The action ring of Nexus: over every page, for whatever is under the pointer. It opens nothing that has no other way,
 * and gives nobody more than their rights: each page and each address of the server asks for them again.
 */
import { IconButton, useHadi, useToast } from "hadi-ui";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useNavigationType } from "react-router";
import { opened, to, type Thing } from "../addresses";
import { buying, type Buying } from "../api/buying";
import type { ApiError } from "../api/call";
import type { Data } from "../api/data";
import type { OrderRow } from "../api/orders";
import { keepRing, MOST, ring as readRing, ringThere, type Ring, type Step } from "../api/ring";
import { may, type User } from "../api/session";
import { copy, useAct, type Begins } from "../hooks";
import { GiveTask } from "../pages/GiveTask";
import { ReasonDialog } from "../pages/ReasonDialog";
import { REACH } from "../range";
import { drawn, sameAddress, takeExcel, until } from "../run/page";
import { COPIED, NOT_COPIED } from "../words";
import { MACROS, RING } from "../words/ring";
import type { Point } from "./ActionRing";
import { ChooseRing } from "./ChooseRing";
import { MakeBar, RunBar, type Running } from "./MacroBar";
import { offered, useOffer } from "./offers";
import { useOpening } from "./opening";
import { OpenRing, type Opened } from "./OpenRing";
import { catalogue, type AroundPage, type Doing, type PageLink } from "./pieces";
import { RingIcon } from "./RingIcon";
import { hereAsStep, nameOf, under } from "./things";

interface Props {
  user: User;
  plan: Data;
  /** Those of the menu. */
  pages: PageLink[];
  /** What the page that is open is called. */
  title: string;
  /** No side menu: its button stands in the bar over the page. */
  small: boolean;
  /** Where its button stands: in the side menu, or in the bar of a phone. */
  foot: HTMLElement | null;
  onTheme: (to: "light" | "dark") => void;
  onSearch: () => void;
  /** Opens the assistant about this, on the page of this address. Left out: the account may not. */
  onAsk?: (of: Thing | null, at: string) => void;
  /** Left out: the team is not there. A task was given: the frame asks how many are open. */
  onTask?: () => void;
  onStop: (e: ApiError) => void;
}
/** So many suppliers in a round: more are not called in one go. */
const CALLS = 5;
/** Of the page, or of the panel that is open on it: for a button, which has nothing under it. */
const PANEL = "#hd-main aside.hd-panel";

export function NexusRing({ user, plan, pages, title, small, foot, onTheme, onSearch, onAsk, onTask, onStop }: Props) {
  const { revision, defaultMonths } = plan;
  const go = useNavigate();
  const here = useLocation();
  const came = useNavigationType();
  const toast = useToast();
  const { format, theme } = useHadi();
  const address = here.pathname + here.search;
  /** It belongs to the page it was opened on. */
  const [open, setOpen] = useState<(Opened & { page: string; path: string }) | null>(null);
  // Back, or a link, led to another page while it was open: it is not there either when the person comes back.
  // A page that only wrote down in its own address how it stands, as it does while it opens, is the same page.
  if (open && open.page !== here.key) setOpen(came === "REPLACE" && open.path === here.pathname ? { ...open, page: here.key } : null);
  const [ring, setRing] = useState<Ring | null>(null);
  const [run, setRun] = useState<Running | null>(null);
  const [making, setMaking] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [asking, setAsking] = useState<OrderRow | null>(null);
  const [giving, setGiving] = useState<Thing | null>(null);
  const keeps = useAct((e) => {
    const there = ringThere(e);
    if (there) setRing(there); // so that the next press adds it to what another window kept
    onStop(e);
  });

  const read = () => void readRing().then(setRing, () => undefined);
  useEffect(() => { void readRing().then(setRing, () => undefined); }, []);

  /** The address of what was opened last, on whichever page. */
  const [last, setLast] = useState("");
  if (last !== address && opened(address)) setLast(address);

  // ------------------------------------------------------------ how it opens
  const show = (el: Element | null, at: Point, how: Partial<Pick<Opened, "held" | "keys" | "list" | "from">>) => {
    if (!ring) read(); // it could not be read when Nexus was opened
    setOpen({ ...under(el, address), at, held: false, keys: false, list: false, from: document.activeElement, ...how, page: here.key, path: here.pathname });
  };
  useOpening(
    (el) => !!under(el, address).row?.matches("tr, li, [data-opens]"),
    ({ at, el, held, keys }) => show(el, at, { held, keys }),
    ({ at, el }) => show(el, at, { keys: true, list: true }),
  );
  const press = (e: MouseEvent<HTMLElement>) => {
    const from = e.currentTarget;
    const b = from.getBoundingClientRect();
    show(document.querySelector(PANEL), { x: small ? b.left : b.right + 180, y: b.top }, { keys: !small && e.detail === 0, list: small, from });
  };

  // ------------------------------------------------------------ what it can do
  const at = useRef(address);
  useLayoutEffect(() => { at.current = address; });
  const failed = useEffectEvent((why: string) => toast(why));
  // The file of a step is taken when its page is drawn. Another step, or the end, came meanwhile: none is taken for this one.
  useEffect(() => {
    if (!run?.takes) return;
    let gone = false;
    const alive = () => !gone;
    const { href } = run.steps![run.at]!;
    void (async () => {
      if (!(await until(() => sameAddress(at.current, href), alive))) return;
      const there = () => alive() && sameAddress(at.current, href);
      const page = () => drawn(() => at.current, there);
      let why: string | null = await page();
      // What was ticked or sorted in the heads of this page before is no part of the macro.
      if (!why && there()) offered("list")?.clear?.();
      why ||= await page();
      if (!why) why = there() ? await takeExcel(there) : null;
      // The file of a page that was left after the press still comes.
      if (alive() && why !== "") failed(why ?? MACROS.went);
    })();
    return () => { gone = true; };
  }, [run]);
  const step = (steps: Step[], label: string, nth = 0, takes = true) => {
    setRun({ label, steps, at: nth, takes: takes && steps[nth]!.do === "excel" });
    // As it was kept: no view that the person opens the page with goes before it.
    void go(steps[nth]!.href, { state: { begins: false } satisfies Begins });
  };
  const found = useEffectEvent(({ calls }: Buying) => {
    const steps = calls.filter((c) => c.dates > 0).slice(0, CALLS).map((c) => ({ label: MACROS.round.step(c.supplier, format.number(c.dates)), href: to.procurement({ supplier: c.key, open: c.key }) }));
    if (steps.length) return step(steps, MACROS.round.label);
    setRun(null);
    toast(MACROS.round.none);
  });
  const missed = useEffectEvent((e: ApiError) => {
    setRun(null);
    toast(e.message);
    onStop(e);
  });
  /** The round looks up its steps. Stopped, or another one started meanwhile: the answer leads nowhere. */
  const looks = !!run && !run.steps;
  useEffect(() => {
    if (!looks) return;
    let gone = false;
    void buying(revision, defaultMonths).then((all) => { if (!gone) found(all); }, (e: ApiError) => { if (!gone) missed(e); });
    return () => {
      gone = true;
    };
  }, [looks, revision, defaultMonths]);
  const period = offered("months");
  const shown = period?.at ?? defaultMonths;
  /** What the page lends is asked for here, while the ring is open or a choice is made: it knows it by then. */
  const page = (): AroundPage => {
    const open = opened(address);
    const other = shown === REACH ? defaultMonths : REACH;
    return {
      go: (href, state) => void go(href, { state }),
      here: here.pathname,
      pages, theme, onTheme, onSearch, ring,
      stands: open ? nameOf(open) : "",
      onAsk: onAsk && (() => onAsk(null, address)),
      months: period && { other, show: () => period.show(other === defaultMonths ? null : String(other)) },
      full: offered("full"),
      mayExport: may(user, "export"),
      onExcel: offered("excel"),
      last: last && last !== address ? { name: nameOf(opened(last)!), href: last } : null,
      making,
      onMacro: ({ label, steps }) => step(steps, label),
      onRound: () => setRun({ label: MACROS.round.label, steps: null, at: 0 }),
      onMake: () => { setRun(null); keeps.setFault(""); setMaking(true); },
      onChoose: () => setChoosing(true),
    };
  };
  const doing: Doing = {
    go: (href) => void go(href),
    copy: (text) => void copy(text).then((done) => toast(done ? COPIED(text) : NOT_COPIED(text))),
    ask: onAsk && ((of) => onAsk(of, address)),
    task: onTask && may(user, "tasks") ? setGiving : undefined,
    say: may(user, "reasons") ? setAsking : undefined,
  };

  // ------------------------------------------------------------ a macro of one's own
  const added = (of: Ring, label: string, steps: Step[]) => {
    const free = [1, 2, 3, 4].map((n) => `own-${n}`).find((id) => !of.macros.some((m) => m.id === id))!;
    return keepRing({ ...of, macros: [...of.macros, { id: free, label, steps }] });
  };
  const kept = (of: Ring, label: string) => {
    setRing(of);
    toast(MACROS.kept(label));
  };
  const keep = (label: string, steps: Step[]) => {
    if (ring) void keeps.act(() => added(ring, label, steps), (now) => { kept(now, label); setMaking(false); });
  };
  // What Ask AI carried out, kept as a macro. It is told by a word that comes and goes: the bar of a new macro is not open.
  useOffer("macro", async (label, steps) => {
    try {
      const now = ring ?? (await readRing());
      if (now.macros.length >= MOST.macros) return toast(MACROS.add.full(MOST.macros));
      kept(await added(now, label, steps), label);
    } catch (e) {
      const there = ringThere(e as ApiError);
      if (there) setRing(there);
      toast((e as ApiError).message);
      onStop(e as ApiError);
    }
  });

  return (
    <>
      {/* In the bar over the page on a phone, and not on the page itself: there it lay over the figures. */}
      {foot && createPortal(<IconButton label={small ? RING.title : RING.button} tip={!small} icon={<RingIcon />} aria-haspopup="menu" onClick={press} />, foot)}
      {open && <OpenRing of={open} title={title} page={page()} doing={doing} revision={revision} months={shown} usual={shown === defaultMonths} onStop={onStop} onClose={() => setOpen(null)} />}
      {run && (
        <RunBar
          run={run}
          onStep={(n) => {
            if (run.steps && n < run.steps.length) return step(run.steps, run.label, n, n > run.at); // on the way back no file comes twice
            setRun(null);
            toast(MACROS.ended(run.label));
          }}
          onStop={() => setRun(null)}
        />
      )}
      {making && <MakeBar page={() => hereAsStep(address, title)} busy={keeps.busy} fault={keeps.fault} onKeep={keep} onClose={() => setMaking(false)} />}
      {choosing && ring && <ChooseRing ring={ring} all={catalogue(page())} onRing={setRing} onStop={onStop} onClose={() => setChoosing(false)} />}
      {asking && <ReasonDialog orders={[asking]} onStop={onStop} onClose={() => setAsking(null)} onWritten={() => { setAsking(null); offered("reread")?.(); }} />}
      {giving && <GiveTask about={{ kind: giving.kind, key: giving.key, label: nameOf(giving) }} onGiven={() => onTask?.()} onClose={() => setGiving(null)} onStop={onStop} />}
    </>
  );
}
