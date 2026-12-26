import { ArrowDown, ArrowUp, Maximize2, MessagesSquare, Minimize2, Sparkles, Square, SquarePen, X } from "lucide-react";
import { Button, IconButton, Notice, Segmented, useHadi, useMedia } from "hadi-ui";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useLocation } from "react-router";
import { bare, partsOf, question } from "./ai";
import type { Asked } from "./api/ai";
import type { ApiError } from "./api/call";
import type { Asking } from "./ask";
import { AskReply, NotSaid } from "./AskReply";
import { AskShare } from "./AskShare";
import { Talks } from "./AskTalks";
import { typeIn } from "./hooks";
import { placeOf } from "./place";
import { isOn } from "./switches";
import { AssistantGrip } from "./Panel";
import { Microphone } from "./Voice";
import { AROUND, FIRST, LENGTH, OTHER_PAGES, PAGE_ASKS, SHARE, TALKS } from "./words/ai";
import { AI } from "./words/ask";
import { PAGE } from "./words/menu";
import { WAYS } from "./words/overview";

/** The height of the box to ask in: it grows with what is typed, to eight lines. */
const BOX_MOST = 180;
/** Whoever is further from the end than this is reading, and is not taken there. */
const NEAR = 60;

/** The assistant beside the page, or over all of it (docs/ai.md). It is loaded when it is opened for the first time. `over`: also beside the page it lies over it, as on a phone. */
export function AskPanel({ asking, revision, over, onStop }: { asking: Asking; revision: number | undefined; over: boolean; onStop: (e: ApiError) => void }) {
  const { t, format } = useHadi();
  const { pathname, search, hash } = useLocation();
  // What was pointed at counts until another page, or something else on it, is open.
  const pointed = asking.pointed?.at === pathname + search ? asking.pointed : null;
  const { place, label } = placeOf(pathname, search, pointed?.of);
  /** Taken out of the question by the person, until something else is open. */
  const [without, setWithout] = useState("");
  const here = `${pathname} ${place.id ?? ""} ${pointed?.press ?? ""}`;
  const sees = without === here ? null : place;
  /** The page of the menu that it belongs to. */
  const page = place.page.split("/")[0] as keyof typeof PAGE;
  const { talk, shared, sending } = asking;
  // A phone has no room for the list at its side, and the panel fills it already.
  const small = useMedia("(max-width: 640px)");
  const full = asking.full && !small;
  const voice = asking.voice && isOn("voice");
  const [listed, setListed] = useState(false);
  const [sharing, setSharing] = useState<Asked | null>(null);
  const panel = useRef<HTMLElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    return () => {
      requestAnimationFrame(() => {
        if (before?.isConnected && (document.activeElement === document.body || !document.activeElement)) before.focus({ preventScroll: true });
      });
    };
  }, []);
  const { begun, begins: put } = asking;
  const begin = useEffectEvent(() => {
    if (!begun || !box.current) return;
    if (inside) toChat();
    if (box.current.value.trim()) box.current.focus();
    else typeIn(box.current, begun);
    put("");
  });
  // The box is there once it is known that Ask AI is open, and that no shared answer stands in its place.
  useEffect(() => begin(), [begun, asking.closed, asking.shared]);
  /** What is opened from an answer would lie behind it. The conversation stays for when it is opened again. */
  const makeRoom = () => { if (over) asking.onOpen(false); else if (full) asking.onFull(false); };
  const at = pathname + search + hash;
  const was = useRef(at);
  const moves = useEffectEvent(() => { if (was.current !== at) makeRoom(); was.current = at; });
  useEffect(() => moves(), [at]);
  // What lies under it cannot be reached with the keyboard either.
  useEffect(() => {
    let one: HTMLElement | null = full ? panel.current : null;
    const off: HTMLElement[] = [];
    for (; one && !one.classList.contains("hd-shell"); one = one.parentElement)
      for (const other of one.parentElement?.children ?? []) if (other !== one && other instanceof HTMLElement && !other.inert) { other.inert = true; off.push(other); }
    return () => { for (const other of off) other.inert = false; };
  }, [full]);

  const asks = shared ? [shared.ask] : (talk?.asks ?? []);
  const last = asks.at(-1);
  const some = asks.length > 0 || !!sending;
  const next = !shared && last?.state === "done" && !asking.busy && !sending && !asking.closed ? (last.answer?.next ?? []) : [];
  const title = shared ? shared.ask.question : asks.length ? talk!.title : AI.name;
  /** What is hidden takes no focus, so the box has to be there first. */
  const toChat = () => { flushSync(() => setListed(false)); box.current?.focus(); };
  const list = <Talks asking={asking} open={place.kind && place.id ? { of: { kind: place.kind, id: place.id }, label: label! } : null} onShown={toChat} onStop={onStop} />;
  const begins = () => { asking.begin(); toChat(); };
  const fresh = <Button icon={<SquarePen />} onClick={begins}>{TALKS.fresh}</Button>;
  const inside = listed && !full;
  const again = (x: Pick<Asked, "key">) => (asking.closed || asking.busy ? undefined : () => asking.again(x.key, sees));
  const keys = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (full) asking.onFull(false);
    else if (listed) toChat();
    else asking.onOpen(false);
  };
  // A link to where one already is changes no address, and would seem to do nothing.
  const follows = (e: MouseEvent) => { if ((e.target as Element).closest("a[href]") && !e.ctrlKey && !e.metaKey) makeRoom(); };
  return (
    <>
    {!full && <AssistantGrip />}
    <aside ref={panel} className="hd-assistant nx-chat" data-full={full || undefined} aria-label={AI.name} onKeyDown={keys} onClick={follows}>
      {full && (
        <section className="nx-chat-side" aria-label={TALKS.title}>
          <header className="hd-assistant-head"><h2 className="hd-title-2 hd-grow hd-clip">{TALKS.title}</h2>{fresh}</header>
          {list}
        </section>
      )}
      <div className="nx-chat-main">
        <header className="hd-assistant-head">
          {(full || !some || inside) && <Sparkles aria-hidden />}
          <h2 className="hd-title-2 hd-grow hd-clip" dir="auto" title={title}>{inside ? TALKS.title : title}</h2>
          {inside ? fresh : <>
            {!full && <Button className="nx-chat-list" variant="quiet" icon={<MessagesSquare />} onClick={() => setListed(true)}>{TALKS.open}</Button>}
            {some && !full && !shared && <IconButton label={TALKS.fresh} icon={<SquarePen />} onClick={begins} />}
          </>}
          {!small && <IconButton label={full ? TALKS.beside : TALKS.full} icon={full ? <Minimize2 /> : <Maximize2 />} onClick={() => asking.onFull(!full)} />}
          <IconButton label={inside ? TALKS.back : t.close} icon={<X />} onClick={() => (inside ? toChat() : asking.onOpen(false))} />
        </header>
        {inside && list}
        <div className="nx-chat-talk" hidden={inside}>
          <Log turns={`${talk?.key} ${asks.length} ${last?.state} ${last?.doing} ${sending?.key} ${sending?.fault}`} of={talk?.key ?? shared?.ask.key ?? ""}>
            {asking.coming && <p className="hd-row hd-muted"><span className="hd-spin" aria-hidden /> {t.loading}</p>}
            {!some && !asking.coming && (
              <div className="hd-assistant-first">
                <p>{t.askAbout}</p>
                {!asking.closed && <Chips label={t.suggestions} all={(FIRST[sees?.kind ?? (sees?.board ? "board" : page)] ?? OTHER_PAGES).filter((x) => sees || x !== PAGE_ASKS)} onPress={(q) => typeIn(box.current, q)} />}
              </div>
            )}
            {shared && <Notice>{SHARE.from(shared.by)}</Notice>}
            {asks.map((x) => (
              <Turn key={x.key} asked={x.question}>
                <AskReply
                  of={x}
                  revision={revision}
                  voice={voice}
                  onPress={asking.press}
                  onAgain={shared ? undefined : again(x)}
                  onRate={shared ? undefined : (good) => asking.rate(x.key, good)}
                  onShare={shared ? undefined : () => setSharing(x)}
                />
              </Turn>
            ))}
            {sending && (
              <Turn key={sending.key} asked={sending.question}>
                {sending.fault ? <NotSaid why={sending.fault} onAgain={sending.question && !asking.closed ? () => asking.again(sending.key, sees) : undefined} /> : <p className="hd-row hd-muted"><span className="hd-spin" aria-hidden /> {t.writing}</p>}
              </Turn>
            )}
            {next.length > 0 && <Chips label={AROUND.next} all={next} onPress={(q) => asking.send(q, sees)} />}
          </Log>
          <footer className="hd-assistant-foot">
            {asking.closed ? <Notice tone="warning">{asking.closed}</Notice> : shared ? fresh : (
              <Box
                ref={box}
                busy={asking.busy}
                sees={sees && page in PAGE ? { label: label ?? (sees.board ? WAYS.mine : PAGE[page]), onRemove: () => setWithout(here) } : null}
                detailed={asking.detailed}
                onDetailed={asking.onDetailed}
                onSend={(q) => asking.send(q, sees)}
                onStop={asking.stop}
              />
            )}
          </footer>
        </div>
      </div>
      {voice && !asking.closed && !shared && <Microphone />}
      {sharing?.answer && <AskShare answer={sharing.key} says={bare(partsOf(sharing.answer, format).says)} onClose={() => setSharing(null)} onStop={onStop} />}
    </aside>
    </>
  );
}

const Turn = ({ asked, children }: { asked: string; children: ReactNode }) => {
  const { t } = useHadi();
  return <>{asked && <div className="hd-question" dir="auto"><span className="hd-sr">{t.you}: </span>{question(asked)}</div>}{children}</>;
};

const Chips = ({ label, all, onPress }: { label: string; all: string[]; onPress: (question: string) => void }) => (
  <ul className="hd-asks" aria-label={label}>{all.map((x) => <li key={x}><button type="button" dir="auto" onClick={() => onPress(x)}>{x}</button></li>)}</ul>
);

/** The words of the conversation. It follows what is written, unless the person went up to read. */
function Log({ turns, of, children }: { /** Changes with whatever is new. */ turns: string; /** The conversation. */ of: string; children: ReactNode }) {
  const { t } = useHadi();
  const list = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const down = () => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; };
  const seen = useRef(of);
  const follows = useEffectEvent(() => {
    if (!away || seen.current !== of) down();
    seen.current = of;
  });
  useLayoutEffect(() => follows(), [turns, of]);
  return (
    <div className="nx-chat-log">
      <div ref={list} className="hd-assistant-list" role="log" aria-label={t.conversation} tabIndex={0} onScroll={({ currentTarget: el }) => setAway(el.scrollHeight - el.scrollTop - el.clientHeight > NEAR)}>{children}</div>
      {away && <Button className="hd-assistant-down" icon={<ArrowDown />} onClick={down}>{t.latest}</Button>}
    </div>
  );
}

function Box({ ref, busy, sees, detailed, onDetailed, onSend, onStop }: { ref: React.RefObject<HTMLTextAreaElement | null>; busy: boolean; sees: { label: string; onRemove: () => void } | null; detailed: boolean; onDetailed: (detailed: boolean) => void; onSend: (question: string) => void; onStop: () => void }) {
  const { t } = useHadi();
  const touch = useMedia("(pointer: coarse)");
  const [text, setText] = useState("");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.blockSize = "auto";
    el.style.blockSize = `${Math.min(el.scrollHeight + 2, BOX_MOST)}px`;
  }, [ref, text]);
  const send = () => {
    if (busy || !text.trim()) return;
    onSend(text.trim());
    setText("");
  };
  return (
    <div className="hd-askbox">
      {sees && (
        <div className="hd-row">
          <span className="hd-chip"><span className="hd-clip">{t.sees}: {sees.label}</span><button type="button" aria-label={`${t.remove}: ${sees.label}`} onClick={sees.onRemove}><X /></button></span>
        </div>
      )}
      <textarea
        ref={ref}
        rows={1}
        dir="auto"
        aria-label={t.ask}
        placeholder={t.ask}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || touch) return;
          e.preventDefault();
          send();
        }}
      />
      <div className="hd-askbox-end">
        <Segmented label={LENGTH.label} value={detailed ? "detailed" : "short"} onChange={(to) => onDetailed(to === "detailed")} options={[{ value: "short", label: LENGTH.short }, { value: "detailed", label: LENGTH.detailed }]} />
        {busy ? <IconButton className="hd-end" variant="main" label={t.stop} icon={<Square />} onClick={onStop} /> : <IconButton className="hd-end" variant="main" label={t.send} icon={<ArrowUp />} disabled={!text.trim()} onClick={send} />}
      </div>
    </div>
  );
}
