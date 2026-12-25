import { Badge, Fold, PageBar, Section, useMedia } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { Fragment, useEffect, type ReactNode } from "react";
import { Link, useLocation, useNavigationType } from "react-router";
import { to } from "../addresses";
import { may, type User } from "../api/session";
import { To } from "../parts";
import { ADMIN, COLOURS, EVERYONE, GUIDE, TONES, type Step, type Topic } from "../words/guide";

/** The common tasks, step by step (P056): what the person may do, and below it what only a Super Admin does. Each has an address, `/guide#supplier`. */
export function GuideView({ user }: { user: User }) {
  const { hash, key } = useLocation();
  const how = useNavigationType();
  const small = useMedia("(max-width: 900px)");
  useEffect(() => {
    // Back finds the page as it was left (hooks.ts). Only a press, or an address that somebody was sent, leads to its place.
    if (!hash || (how === "POP" && key !== "default")) return;
    const head = document.getElementById(hash.slice(1));
    head?.scrollIntoView({ block: "start" });
    head?.focus({ preventScroll: true });
  }, [hash, key, how]);

  const mine = (of: Topic[]) => of.filter((t) => !t.right || may(user, t.right));
  const parts = [{ title: GUIDE.everyone, of: mine(EVERYONE) }, { title: GUIDE.admin, of: may(user, "accounts") ? mine(ADMIN) : [] }].filter((p) => p.of.length);
  const contents = (
    <nav aria-label={GUIDE.contents} className="nx-guide-ways">
      {parts.map(({ title, of }, i) => (
        <Fragment key={title}>
          <p className="hd-note">{title}</p>
          <ul>
            {[...of, ...(i === 0 ? [COLOURS] : [])].map((t) => <li key={t.id}><Link className="hd-link" to={to.guide(t.id)}>{t.title}</Link></li>)}
          </ul>
        </Fragment>
      ))}
    </nav>
  );
  return (
    <DataPage
      title={GUIDE.title}
      strip={<PageBar label={GUIDE.title} views={<p className="nx-says">{GUIDE.says}</p>} />}
      table={
        <div className="nx-guide">
          {!small && <div className="nx-guide-list" role="region" aria-label={GUIDE.contents} tabIndex={0}><h2>{GUIDE.contents}</h2>{contents}</div>}
          <div className="nx-scroll nx-guide-text" role="region" aria-label={GUIDE.title} tabIndex={0}>
            {small && <Fold title={GUIDE.contents}>{contents}</Fold>}
            {parts.length === 1 && <p className="hd-note">{GUIDE.less}</p>}
            {parts.map(({ title, of }, i) => (
              <Section key={title} title={title}>
                <div className="nx-pairs">
                  {of.map((t) => (
                    <One key={t.id} of={t}>
                      <ol>{t.steps.filter((s) => !s.right || may(user, s.right)).map((s, n) => <li key={n}><Says of={s} /></li>)}</ol>
                    </One>
                  ))}
                </div>
                {i === 0 && <Colours />}
              </Section>
            ))}
          </div>
        </div>
      }
    />
  );
}

const One = ({ of, children }: { of: Pick<Topic, "id" | "title">; children: ReactNode }) => (
  <section aria-labelledby={of.id}>
    <h3 id={of.id} tabIndex={-1}>{of.title}</h3>
    {children}
  </section>
);
/** What stands on a page is bold, and leads there when it has an address. */
const Says = ({ of }: { of: Step }) => of.says.map((part, i) => (typeof part === "string" ? <Fragment key={i}>{part}</Fragment> : <b key={i}>{part.href ? <To href={part.href} or={part.is}>{part.is}</To> : part.is}</b>));

const Colours = () => (
  <One of={COLOURS}>
    <p>{COLOURS.says}</p>
    <dl className="nx-tones">
      {TONES.map(({ tone, means, words }) => (
        <div key={tone}>
          <dt>{words.map((w) => <Badge key={w} tone={tone}>{w}</Badge>)}</dt>
          <dd>{means}</dd>
        </div>
      ))}
    </dl>
    <p><Says of={COLOURS.more} /></p>
  </One>
);
