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
export function Bell(props: Told) {
  const { format } = useHadi();
  const { data, open, all } = useNotices(1, props);
  return (
    <Notifications
      onReadAll={all}
      notes={(data?.rows ?? []).map((n) => ({ id: String(n.id), when: n.at, read: n.read, ...saysOfNotice(n, format), onOpen: () => { if (!n.read) open(n.id); } }))}
    />
  );
}

/** The foot of the menu. On a desk the bell and the assistant stand beside the account: no page has a bar on top there. */
export const Account = ({ bell, ask, children }: { bell: ReactNode; ask: ReactNode; children: ReactNode }) => (bell || ask ? <div className="nx-foot">{ask}{bell}{children}</div> : children);
