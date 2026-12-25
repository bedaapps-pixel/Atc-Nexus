import { Button } from "hadi-ui";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router";
import { to } from "./addresses";
import { may, type User } from "./api/session";
import { Lit } from "./Lit";
import { Core, Dial, Files, Lift, Transformer } from "./Models";
import { SAYS, TOUR } from "./words/tour";

interface Stop {
  id: string;
  /** The page it speaks of. */
  at: string;
  /** What is lit there: the first of these that is in sight. */
  lit: string[];
  /** The card stands at the far end of it: what the words speak of stands under its beginning. */
  far?: boolean;
  sign: ReactNode;
  title: string;
  text: string;
}
const stopsFor = (user: User, small: boolean): Stop[] => [
  { id: "day", at: to.overview(), lit: small ? [".nx-hero", ".nx-over-cards > section"] : [".nx-band", ".nx-over-cards"], sign: <Transformer />, ...SAYS.day },
  { id: "orders", at: to.orders(), lit: [".nx-views"], far: true, sign: <Core />, ...SAYS.orders },
  { id: "suppliers", at: to.procurement(), lit: [".nx-groups .nx-head", ".nx-actions-bar"], sign: <Lift />, ...SAYS.suppliers },
  { id: "files", at: to.overview(), lit: [".nx-plan"], sign: <Files />, title: SAYS.files.title, text: may(user, "publish") ? `${SAYS.files.text} ${SAYS.upload}` : SAYS.files.text },
  { id: "find", at: to.overview(), lit: small ? [".hd-smallbar"] : [".nx-foot", ".hd-side-foot"], sign: <Dial />, title: SAYS.find.title, text: small ? SAYS.find.phone : SAYS.find.desk },
];

export interface TourProps {
  user: User;
  /** There is a bar on top, and the menu is a drawer. */
  small: boolean;
  onDone: () => void;
  /** It did not arrive, such as when a newer Nexus stands on the server than in this window. */
  onMissing: () => void;
}
/**
 * Five things on the real pages: each step opens the page it speaks of and lights the place. It is a window over the
 * page, so nothing under it can be pressed by mistake. Its pages are one step of the history, and at its end that step is
 * taken back: so the person stands where they were, with the list as it was left, and the Back of the browser ends it too.
 */
export function Tour({ user, small, onDone }: TourProps) {
  const go = useNavigate();
  const here = useLocation();
  const how = useNavigationType();
  const [begin] = useState(here.key);
  /** It asked for another page than the one it was opened on, and that page came. */
  const left = useRef(false);
  const away = useRef(false);
  const [n, setN] = useState(0);
  const next = useRef<HTMLButtonElement>(null);
  const stops = stopsFor(user, small);
  const stop = stops[n]!;
  const last = n === stops.length - 1;

  const end = () => {
    onDone();
    if (left.current) void go(-1);
  };
  const turn = (by: number) => {
    const then = n + by;
    if (then < 0) return;
    if (then >= stops.length) return end();
    setN(then);
  };

  const { at } = stop;
  const moved = useEffectEvent(() => {
    if (how !== "POP") away.current = left.current;
    else if (away.current || here.key !== begin) onDone();
  });
  useEffect(() => moved(), [here.key]);
  const open = useEffectEvent((page: string) => {
    if (here.pathname === page) return;
    void go(page, { replace: left.current });
    left.current = true;
  });
  useEffect(() => open(at), [at]);

  // After the window is open: before that nothing in it takes the focus.
  useEffect(() => next.current?.focus(), [n]);

  return (
    <Lit
      step={stop.id} lit={stop.lit} far={stop.far} there={() => location.pathname === at} labelledBy="nx-tour-title" describedBy="nx-tour-text"
      onEnd={end} onKey={(by) => { if (by < 0 || !last) turn(by); }}
    >
      <div className="nx-tour-head">
        {stop.sign}
        <h2 id="nx-tour-title" aria-live="polite">{stop.title}</h2>
        <span className="nx-tour-steps" role="img" aria-label={TOUR.of(n + 1, stops.length)}>{stops.map((s, i) => <i key={s.id} data-on={i <= n || undefined} />)}</span>
      </div>
      <div aria-live="polite">
        <p id="nx-tour-text">{stop.text}</p>
        {last && <p className="hd-note">{TOUR.again}</p>}
      </div>
      <div className="nx-tour-foot">
        {!last && <button type="button" className="hd-link nx-tour-skip" onClick={end}>{TOUR.skip}</button>}
        {n > 0 && <Button variant="quiet" onClick={() => turn(-1)}>{TOUR.back}</Button>}
        <Button ref={next} variant="main" onClick={() => turn(1)}>{last ? TOUR.done : TOUR.next}</Button>
      </div>
    </Lit>
  );
}
