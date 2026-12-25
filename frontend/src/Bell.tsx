import { Notifications, useHadi } from "hadi-ui";
import type { ReactNode } from "react";
import type { ApiError } from "./api/call";
import { markRead, notices, type Notices } from "./api/notices";
import type { Glance } from "./api/tasks";
import { useLoad } from "./hooks";
import { saysOfNotice } from "./words/notices";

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

/** The bell (T124): the same notices as the list of the page Tasks, from every page. */
export function Bell({ onAnswer, ...props }: Told & OnAnswer) {
  const { format } = useHadi();
  const { data, open, all } = useNotices(1, props);
  return (
    <Notifications
      onReadAll={all}
      notes={(data?.rows ?? []).map((n) => ({ id: String(n.id), when: n.at, read: n.read, ...saysOfNotice(n, format), onOpen: () => { if (!n.read) open(n.id); if (n.kind === "shared") onAnswer?.(n.of.ask); } }))}
    />
  );
}

/** The foot of the menu. On a desk the assistant, the ring and the bell stand beside the account: no page has a bar on top there. */
export const Account = ({ bell, children }: { bell: ReactNode; children: ReactNode }) => (bell ? <div className="nx-foot">{children}{bell}</div> : children);
/** Who is signed in, by the first letters of the first and the last name. They are drawn (menu.css) and not written: the button says the whole name. */
export function Initials({ of }: { of: string }) {
  const names = of.trim().split(/\s+/);
  return <span className="nx-who" aria-hidden data-letters={[...new Set([names[0], names.at(-1)])].map((name) => [...(name ?? "")][0]).join("")} />;
}
