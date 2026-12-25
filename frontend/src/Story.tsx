/** The sign on every page that tells its story. The story itself comes with the first press. */
import { IconButton, useToast } from "hadi-ui";
import { BookOpen } from "lucide-react";
import { lazy, Suspense, use, useEffect, useRef, useState, type ComponentType } from "react";
import { useLocation } from "react-router";
import { chapters, goOnAt, isNext, Told, type ToldOf } from "./story-of";
import type { StoryProps } from "./StoryCard";
import { STORY } from "./words/story";

const Card = lazy<ComponentType<StoryProps>>(() => import("./StoryCard").then((m) => ({ default: m.StoryCard }), () => ({ default: Missing })));
function Missing({ onDone }: StoryProps) {
  const toast = useToast();
  useEffect(() => {
    toast(STORY.missing);
    onDone();
  }, [toast, onDone]);
  return null;
}

/** It knows its page by the address, and draws nothing where there is no story. */
export function StorySign() {
  const { pathname } = useLocation();
  const plan = use(Told);
  return plan && chapters().some((c) => c.path === pathname) ? <Sign key={pathname} at={pathname} of={plan} /> : null;
}
function Sign({ at, of }: { at: string; of: ToldOf }) {
  const sign = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(isNext(at));
  useEffect(() => { goOnAt(""); }, []);
  // One that opened by itself has nothing to go back to when it closes, but its sign.
  const was = useRef(open);
  useEffect(() => {
    if (was.current && !open && document.activeElement === document.body) sign.current?.focus({ preventScroll: true });
    was.current = open;
  }, [open]);
  return (
    <>
      <IconButton ref={sign} className="nx-story-sign" variant="quiet" label={STORY.open} icon={<BookOpen />} aria-haspopup="dialog" onClick={() => setOpen(true)} />
      {open && <Suspense><Card {...of} onDone={() => setOpen(false)} /></Suspense>}
    </>
  );
}
