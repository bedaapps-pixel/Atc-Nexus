/** The sign on every page that tells its story. The story itself comes with the first press. */
import { IconButton, useToast } from "hadi-ui";
import { BookOpen } from "lucide-react";
import { lazy, Suspense, use, useEffect, useState, type ComponentType } from "react";
import { useLocation } from "react-router";
import { Told } from "./story-of";
import type { StoryProps } from "./StoryCard";
import { STORY } from "./words/story";

/** The pages whose story is written. */
export const WRITTEN: ReadonlySet<string> = new Set(["/orders"]);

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
  const [open, setOpen] = useState(false);
  if (!plan || !WRITTEN.has(pathname)) return null;
  return (
    <>
      <IconButton className="nx-story-sign" variant="quiet" label={STORY.open} icon={<BookOpen />} aria-haspopup="dialog" onClick={() => setOpen(true)} />
      {open && <Suspense><Card {...plan} onDone={() => setOpen(false)} /></Suspense>}
    </>
  );
}
