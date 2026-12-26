import { IconButton, SidePanel as Beneath, useConfirm, useHadi, useMedia, useStored, type SidePanelProps } from "hadi-ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { use, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router";
import { Wider } from "./hooks";
import { StepsHere, arrived, isLast, isReached, step, type Steps } from "./steps";
import { SIDE } from "./words/panel";

/** A panel that needs another width than the others on its page, and keeps it under a name of its own: that of the rescue plan, whose steps stand beside what they do. `[data-own]` in app.css. */
interface Own {
  name: string;
}

/**
 * The side panel of every page: the one of the library, whose width can be pulled, and from which one goes on to the next
 * row of the list. Both are Nexus' own until hadi-ui has them. The width is kept under the name that the library will use.
 */
export function SidePanel({ children, quiet, own, ...panel }: SidePanelProps & { own?: Own }) {
  const steps = use(StepsHere);
  const mark = useRef<HTMLElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const now = steps?.now;
  const stepped = now !== undefined && isReached(now);
  // Asked only when another row is there: until then the one before it can be drawn once more.
  useLayoutEffect(() => {
    if (now !== undefined) arrived(now);
  }, [now]);
  const there = !!steps && steps.keys.includes(steps.now);
  // Its head has no place for more than a title, so one is made there, before the title.
  useLayoutEffect(() => {
    const head = mark.current?.closest(".hd-panel")?.querySelector(".hd-panel-head");
    if (!there || !head) return;
    const made = document.createElement("div");
    made.className = "nx-steps";
    head.prepend(made);
    setSlot(made);
    return () => {
      made.remove();
      setSlot(null);
    };
  }, [there]);
  return (
    <>
      <Grip own={own} />
      <Beneath {...panel} quiet={quiet || stepped}>
        {children}
        <i hidden ref={mark} />
      </Beneath>
      {there && slot && createPortal(<Stepper steps={steps} stepped={stepped} />, slot)}
    </>
  );
}

/** A panel from which one goes on to the next row. `keys`: those of the list in its order, asked for only while one is open. */
export const withSteps = (panel: ReactNode, now: string | null, keys: () => string[], onGo: (key: string) => void): ReactNode =>
  panel && now !== null ? <StepsHere value={{ keys: keys(), now, onGo }}>{panel}</StepsHere> : panel;

/** Which of the two buttons was pressed: the panel of the next row is another one, and its button takes the focus. */
let pressed: 1 | -1 = 1;
/** Once for each press: later the focus is wherever the person put it, such as in the search. */
let due = false;
function Stepper({ steps, stepped }: { steps: Steps; stepped: boolean }) {
  const { format } = useHadi();
  const [confirm, dialog] = useConfirm();
  const box = useRef<HTMLSpanElement>(null);
  const { keys, now } = steps;
  const at = keys.indexOf(now);
  // At the end of the list the button that was pressed is off, and the other one has the focus.
  useLayoutEffect(() => {
    if (!stepped || !due) return;
    due = !isLast(now);
    const [back, on] = box.current!.querySelectorAll<HTMLButtonElement>("button");
    const [one, other] = pressed > 0 ? [on, back] : [back, on];
    (one!.disabled ? other : one)!.focus({ preventScroll: true });
  }, [stepped, now]);
  const go = async (by: 1 | -1) => {
    // Words that are not saved, and a password that is shown once.
    const open = box.current?.closest(".hd-panel")?.querySelector("[data-unsaved]");
    if (open && !(await confirm({ title: SIDE.asks, body: SIDE.loses, confirm: SIDE.leave, danger: true }))) return;
    pressed = by;
    due = true;
    step(steps, by);
  };
  return (
    <span ref={box} className="hd-row">
      <IconButton variant="quiet" tip={false} label={SIDE.previous} title={SIDE.previous} icon={<ChevronLeft />} disabled={at <= 0} onClick={() => void go(-1)} />
      <IconButton variant="quiet" tip={false} label={SIDE.next} title={SIDE.next} icon={<ChevronRight />} disabled={at >= keys.length - 1} onClick={() => void go(1)} />
      <span className="hd-note" role="status">{SIDE.place(format.number(at + 1), format.number(keys.length))}</span>
      {dialog}
    </span>
  );
}

/** What has an edge: the narrowest it gets, the least that it leaves for what stands beside it, and its width at first. All three stand in app.css too. */
interface Sizes {
  /** Under which name its width is kept. */
  name: string;
  least: number;
  leaves: number;
  /** By how much wider the letters are than at first. */
  usual: (wider: number) => number;
  own?: boolean;
  /** The property that says the width, on what holds both. */
  says: string;
  label: string;
}
/** A key moves it by so much, as it does a column. */
const BY = 16;
/** So long a finger rests on it before it pulls: a thumb that only passes moves nothing. */
const REST = 350;

const usual = (wider: number) => 416 * wider;
/** From 1201px on; on less it is like the others. */
const broad = (wider: number) => (window.innerWidth > 1200 ? Math.min(720, window.innerWidth / 2) : usual(wider));

/** The edge between the list and its panel. Under 900px the panel stands in place of the list, and there is none. */
function Grip({ own }: { own?: Own }) {
  const { pathname } = useLocation();
  // As the library will name it: `panel.orders`, `panel.accounts`.
  const name = `panel.${own?.name ?? pathname.split("/").filter(Boolean).at(-1) ?? "page"}`;
  return useMedia("(max-width: 900px)") ? null : <Edge key={name} name={name} least={300} leaves={480} own={!!own} usual={own ? broad : usual} says="--nx-panel" label={SIDE.width} />;
}
/** That of the assistant, which stands beside every page. */
export const AssistantGrip = () => (useMedia("(max-width: 967px)") ? null : <Edge name="panel.assistant" least={320} leaves={648} usual={(wider) => 400 * wider} says="--nx-ask" label={SIDE.assistant} />);

function Edge({ name, least, leaves, usual, own, says, label }: Sizes) {
  const within = (width: number, room: number) => Math.round(Math.max(least, Math.min(width, room - leaves)));
  const [kept, keep] = useStored<number | null>(name, null);
  const grip = useRef<HTMLSpanElement>(null);
  const [room, setRoom] = useState(0);
  /** While it is pulled: it is kept when it is let go. */
  const [pulled, setPulled] = useState<number | null>(null);
  const asked = pulled ?? (typeof kept === "number" && kept > 0 ? kept : null);
  useLayoutEffect(() => {
    const beside = grip.current?.parentElement;
    if (!beside) return;
    const measure = () => setRoom(beside.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(beside);
    return () => watch.disconnect();
  }, []);
  useLayoutEffect(() => {
    const beside = grip.current?.parentElement;
    if (asked === null) return;
    beside?.style.setProperty(says, `${asked}px`);
    return () => void beside?.style.removeProperty(says);
  }, [asked, says]);
  const width = within(asked ?? usual(use(Wider)), room);
  const turned = () => (grip.current && getComputedStyle(grip.current).direction === "rtl" ? -1 : 1);

  const pull = (e: PointerEvent<HTMLElement>) => {
    if (e.button) return;
    const el = e.currentTarget;
    const [from, turn, id] = [e.clientX, turned(), e.pointerId];
    let on = e.pointerType !== "touch";
    let to: number | null = null;
    if (on) e.preventDefault(); // no text is marked on the way
    const timer = setTimeout(() => { on = true; el.toggleAttribute("data-pulled", true); }, on ? 0 : REST);
    el.setPointerCapture(id);
    const move = (m: globalThis.PointerEvent) => {
      if (m.pointerId !== id) return;
      if (!on) return Math.abs(m.clientX - from) > 8 ? end() : undefined;
      if (to === null && Math.abs(m.clientX - from) < 3) return; // a press is no pull
      to = within(width - (m.clientX - from) * turn, room);
      setPulled(to);
    };
    const end = () => {
      clearTimeout(timer);
      el.removeAttribute("data-pulled");
      el.removeEventListener("pointermove", move);
      for (const over of ["pointerup", "pointercancel", "lostpointercapture"]) el.removeEventListener(over, end);
      if (to !== null) keep(to);
      setPulled(null);
    };
    el.addEventListener("pointermove", move);
    for (const over of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(over, end);
  };
  const press = (e: KeyboardEvent) => {
    const to = { ArrowLeft: width + BY * turned(), ArrowRight: width - BY * turned(), Home: least, End: room }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    keep(within(to, room));
  };
  return (
    <span
      ref={grip}
      className="nx-grip"
      data-own={own || undefined}
      hidden={room > 0 && room < least + leaves}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={least}
      aria-valuemax={within(room, room)}
      title={SIDE.widthHow}
      tabIndex={0}
      onPointerDown={pull}
      onDoubleClick={() => keep(null)}
      onKeyDown={press}
    />
  );
}
