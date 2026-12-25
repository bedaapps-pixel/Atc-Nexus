import { Button, Failed, Link, Loading, Popover, useHadi } from "hadi-ui";
import { Bell as Sign } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { to } from "./addresses";
import type { ApiError } from "./api/call";
import { markRead, notices, type Notices } from "./api/notices";
import { tasks, type Glance } from "./api/tasks";
import { useLoad } from "./hooks";
import { DAYS } from "./words";
import { BELL, NOTICES, saysOfNotice } from "./words/notices";
import { TASKS } from "./words/tasks";

interface Told {
  /** What the question of the minute said last. */
  told?: Glance;
  /** Something was read here: the frame asks at once. */
  onTold: () => void;
  onStop: (e: ApiError) => void;
}
/** An answer of the assistant that a colleague shared opens in its panel. */
type OnAnswer = { onAnswer?: (key: string) => void };

/** So many pages of them, one after the other. Read anew only when what is unread is another. */
export function useNotices(parts: number, { told, onTold, onStop }: Told) {
  const loaded = useLoad(
    told ? `notices ${parts} ${told.unread} ${told.newest}` : null,
    async (): Promise<Notices> => {
      let all = await notices();
      for (let i = 1; i < parts && all.next; i++) {
        const more = await notices(all.next);
        all = { ...more, rows: [...all.rows, ...more.rows] };
      }
      return all;
    },
    onStop,
  );
  const mark = (which: Parameters<typeof markRead>[0]) => void markRead(which).then(onTold, onStop);
  const newest = loaded.data?.rows[0]?.id;
  return { ...loaded, open: (id: number) => mark({ one: id }), all: () => { if (newest) mark({ until: newest }); } };
}

/** The bell (T124), in the corner of every page: what waits for the person, and under it what happened. The number on it is of what was not read. */
export function Bell({ mine, onAnswer, ...props }: Told & OnAnswer & { /** Whether the person may have tasks. */ mine: boolean }) {
  const { format } = useHadi();
  const { data, error, busy, again, open, all } = useNotices(1, props);
  const notes = data?.rows ?? [];
  const fresh = notes.filter((n) => !n.read).length;
  return (
    <Popover
      label={BELL.label}
      align="end"
      className="hd-notes nx-bell"
      trigger={
        <button type="button" className="hd-btn hd-btn-quiet hd-btn-icon" aria-label={fresh ? `${BELL.label}: ${fresh}` : BELL.label}>
          <Sign />
          {fresh > 0 && <b className="hd-count">{fresh > 99 ? "99+" : fresh}</b>}
        </button>
      }
    >
      {(close) => (
        <Begins>
          {mine && <Mine told={props.told} onStop={props.onStop} onClose={close} />}
          <div className="hd-notes-head">
            <strong>{BELL.label}{fresh > 0 && <b>{format.number(fresh)}</b>}</strong>
            {fresh > 0 && <Button variant="quiet" onClick={(e) => { e.currentTarget.closest<HTMLElement>("[tabindex]")?.focus(); all(); }}>{BELL.read}</Button>}
          </div>
          {error && !busy && !data ? (
            <Failed title={NOTICES.failed} onRetry={again}>{error.message}</Failed>
          ) : !data ? (
            <Loading rows={3} />
          ) : notes.length === 0 ? (
            <p className="hd-none hd-muted">{BELL.none}</p>
          ) : (
            <ul>
              {notes.map((n) => {
                const { title, body, href } = saysOfNotice(n, format);
                const press = () => { if (!n.read) open(n.id); close(); };
                const says = (
                  <>
                    <span className="hd-note-title">{title}</span>
                    {body && <span>{body}</span>}
                    <time className="hd-note" dateTime={n.at}>{format.time(n.at)}</time>
                  </>
                );
                return (
                  <li key={n.id} data-new={!n.read || undefined}>
                    {n.kind === "shared" ? <button type="button" onClick={() => { press(); onAnswer?.(n.of.ask); }}>{says}</button> : <Link href={href} onClick={press}>{says}</Link>}
                  </li>
                );
              })}
            </ul>
          )}
        </Begins>
      )}
    </Popover>
  );
}
/** The keyboard begins above the tasks, and not on the first button, which would mark all as read. */
function Begins({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  return <div ref={box} tabIndex={-1} className="nx-bell-in">{children}</div>;
}
/** So many of the tasks: those whose day has passed first, then as the page Tasks has them, the longest waiting first. */
const FIRST = 4;
function Mine({ told, onStop, onClose }: { told?: Glance; onStop: (e: ApiError) => void; onClose: () => void }) {
  const { format } = useHadi();
  const { data, error, busy, again } = useLoad(told?.mine === 0 ? null : `mine ${told?.mine} ${told?.touched}`, () => tasks("mine"), onStop);
  /** Before the question of the minute was answered the list itself says how many there are. */
  const many = told?.mine ?? data?.rows.length;
  const rows = [...(data?.rows ?? [])].sort((a, b) => Number(b.late) - Number(a.late)).slice(0, FIRST);
  return (
    <>
      <div className="hd-notes-head">
        <strong>{BELL.tasks}{!!many && <b>{format.number(many)}</b>}</strong>
        <Link className="hd-btn hd-btn-quiet" href={to.tasks()} onClick={onClose}>{BELL.every}</Link>
      </div>
      {many === 0 ? (
        <p className="hd-none hd-muted">{TASKS.none.mine}</p>
      ) : error && !busy ? (
        <Failed title={TASKS.failed} onRetry={again}>{error.message}</Failed>
      ) : !data ? (
        <Loading rows={3} />
      ) : (
        <ul>
          {rows.map((t) => (
            <li key={t.id} data-late={t.late || undefined}>
              <Link href={to.tasks({ open: t.id })} onClick={onClose}>
                <span className="hd-note-title"><b>{t.title}</b></span>
                <span className="hd-note">{[t.about?.label, t.due && BELL.due(format.date(t.due), t.late), BELL.waits(format.count(t.pending, DAYS))].filter(Boolean).join(" · ")}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The foot of the menu. On a desk the ring stands beside the account; its place is there before the ring is, so that an open menu stays open when it comes. */
export const Account = ({ ring, children }: { ring: ReactNode; children: ReactNode }) => (ring ? <div className="nx-foot">{children}{ring}</div> : children);
/** Who is signed in, by the first letters of the first and the last name. They are drawn (menu.css) and not written: the button says the whole name. */
export function Initials({ of }: { of: string }) {
  const names = of.trim().split(/\s+/);
  return <span className="nx-who" aria-hidden data-letters={[...new Set([names[0], names.at(-1)])].map((name) => [...(name ?? "")][0]).join("")} />;
}
