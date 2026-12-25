import { Button, Empty, Failed, Loading, useHadi } from "hadi-ui";
import { use } from "react";
import { Link } from "react-router";
import type { Notice } from "../api/notices";
import { OpenAsk } from "../ask";
import type { useNotices } from "../Bell";
import { NOTICES, saysOfNotice } from "../words/notices";

/** The list of notices (T124), a view of Tasks. What is unread is bold, has an edge, and says so to who hears the page. */
export function NoticeList({ of, onMore }: { of: ReturnType<typeof useNotices>; onMore: () => void }) {
  const { data, error, busy, again, open, all } = of;
  if (!data) return <div className="nx-scroll">{error && !busy ? <Failed title={NOTICES.failed} onRetry={again}>{error.message}</Failed> : <Loading rows={8} />}</div>;
  return (
    <div className="nx-scroll">
      <div className="nx-notices">
        <div className="hd-row">
          <p className="hd-note">{NOTICES.means}</p>
          {data.unread > 0 && <span className="hd-end"><Button onClick={all}>{NOTICES.all}</Button></span>}
        </div>
        {data.rows.length ? (
          <ul aria-label={NOTICES.title}>
            {data.rows.map((n) => <li key={n.id} data-new={!n.read || undefined}><One n={n} onOpen={() => { if (!n.read) open(n.id); }} /></li>)}
          </ul>
        ) : (
          <Empty title={NOTICES.none}>{NOTICES.noneMeans}</Empty>
        )}
        {data.next && <Button onClick={onMore} busy={busy}>{NOTICES.more}</Button>}
      </div>
    </div>
  );
}

function One({ n, onOpen }: { n: Notice; onOpen: () => void }) {
  const { format } = useHadi();
  const ask = use(OpenAsk);
  const { title, body, href } = saysOfNotice(n, format);
  const says = (
    <>
      <span className="nx-notice-head">
        {n.read ? <span>{title}</span> : <b><span className="hd-sr">{NOTICES.unread}: </span>{title}</b>}
        <time className="hd-note" dateTime={n.at}>{format.time(n.at)}</time>
      </span>
      {body && <span className="hd-note">{body}</span>}
    </>
  );
  if (n.kind === "shared") return <button type="button" onClick={() => { onOpen(); ask?.show({ answer: n.of.ask }); }}>{says}</button>;
  return <Link to={href} onClick={onOpen}>{says}</Link>;
}
