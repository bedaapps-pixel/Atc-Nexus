/** “What’s new”: opens once by itself after a release, for each person and on whichever computer they come first, and stands in the menu of the account. What it says is written with each release in words/news.ts. */
import { useHadi, WhatsNew, type News as Item } from "hadi-ui";
import { Sparkles } from "lucide-react";
import { useEffect, useEffectEvent, useState, type ComponentType } from "react";
import { useLocation } from "react-router";
import { isOpen, to } from "./addresses";
import type { User } from "./api/session";
import { Mark } from "./Mark";
import { Card, Core, Dial, Files, Flagged, Gap, Lift, Months, Plate, Reel, Transformer } from "./Models";
import { held } from "./newest";
import { newest, unread, type Told } from "./unread";
import { NAMES, type OwnStore } from "./own";
import { PAGE } from "./words/menu";
import { NEWS, RELEASES } from "./words/news";
import "./news.css";

const SIGNS: Record<keyof typeof PAGE, ComponentType> = { overview: Transformer, materials: Reel, plan: Months, orders: Core, shortages: Gap, procurement: Lift, reports: Plate, tasks: Card, following: Flagged, data: Files, settings: Dial };

/** So long the page has to stand there before the window comes over it. */
const MOMENT = 400;
/** Somebody is about to write. */
const inField = () => !!document.activeElement?.matches("input, textarea, select, [contenteditable=true]");

interface NewsProps {
  user: User;
  /** Left out while the version before answers: then nobody knows what was seen, and nothing opens by itself. */
  own?: OwnStore;
  /** The page is there, and the tour is not over it. */
  ready: boolean;
  /** Asked for in the menu: every release, and not only what is new to this person. */
  asked: boolean;
  onClose: () => void;
}
export function News({ user, own, ready, asked, onClose }: NewsProps) {
  const { link: Link } = useHadi();
  const { pathname } = useLocation();
  const [waits, setWaits] = useState<Told[]>(() => (own ? unread(user, { tour: own.read(NAMES.tour), news: own.read(NAMES.news) }) : []));
  const [came, setCame] = useState(false);
  const seen = () => own?.write(NAMES.news, newest(RELEASES));

  // To whoever begins, all of Nexus is new: they are told from the next release on. The tour comes first, on the page where it begins.
  const [begins] = useState(() => own?.read(NAMES.tour) === undefined && own?.read(NAMES.news) === undefined);
  const begin = useEffectEvent(() => { if (begins) seen(); });
  useEffect(() => { if (ready) begin(); }, [ready]);

  // Over nothing that is being filled in or carried out: then it waits for the next page.
  const come = useEffectEvent(() => { if (!inField() && !held()) setCame(true); });
  const due = ready && waits.length > 0 && !came && !asked;
  useEffect(() => {
    if (!due) return;
    const timer = setTimeout(() => come(), MOMENT);
    return () => clearTimeout(timer);
  }, [due, pathname]);

  const told = asked ? unread(user) : came ? waits : [];
  const close = () => {
    if (waits.length) {
      seen();
      void own?.flush(); // whoever loads the page again right after this does not find it again
    }
    setWaits([]);
    setCame(false);
    onClose();
  };
  return (
    <WhatsNew
      open={told.length > 0}
      onClose={close}
      items={told.map(({ id, at, title, text, page, href, right }, n): Item => {
        const Sign = page && SIGNS[page];
        const way = page && (href ?? to[page]());
        return {
          id,
          date: at.slice(0, 10),
          title,
          body: <><span className="nx-news-sign" aria-hidden>{Sign ? <Sign /> : right === "assistant" ? <Sparkles /> : <Mark size={26} />}</span><p className="nx-news" tabIndex={-1} data-autofocus={n === 0 || undefined}>{text}</p></>,
          href: way && isOpen(way) ? way : undefined,
        };
      })}
      link={({ id, href }) => href && <Link href={href} className="hd-link" onClick={close}>{NEWS.open(PAGE[told.find((n) => n.id === id)!.page!])}</Link>}
    />
  );
}
