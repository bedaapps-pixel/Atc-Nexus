import { useEffect, useRef, useState, type ReactNode } from "react";
import { Mark } from "./Mark";
import type { Paint } from "./works";

/** The page before the menu: a line that builds a transformer, and the way in over it. Signing in waits for nothing of the picture: it comes by itself, and where it can't be drawn the mark stands in its place. */
export function Entrance({ children }: { children: ReactNode }) {
  const page = useRef<HTMLDivElement>(null), picture = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"comes" | "drawn" | "none">("comes");
  useEffect(() => {
    let [gone, stop]: [boolean, (() => void) | null] = [false, null];
    const canvas = picture.current!;
    const paint = (): Paint => {
      const of = getComputedStyle(page.current ?? canvas), colour = (name: string) => of.getPropertyValue(`--${name}`).trim();
      return { floor: colour("floor"), line: colour("line"), steel: colour("steel"), copper: colour("copper"), green: colour("green"), deep: colour("deep"), white: colour("white"), belt: colour("belt"), night: colour("night") === "1" };
    };
    const covered = () => {
      const box = canvas.nextElementSibling?.getBoundingClientRect(), whole = canvas.getBoundingClientRect();
      return box && box.top < whole.bottom - whole.height / 2 ? Math.max(0, whole.right - box.left) / whole.width : 0;
    };
    import("./works").then(({ works }) => {
      if (gone) return;
      stop = works(canvas, paint, covered);
      setState(stop ? "drawn" : "none");
    }).catch(() => !gone && setState("none"));
    // The computer can take the picture back at any time: a sleep, a driver that starts again.
    const lost = () => { if (gone) return; stop?.(); stop = null; setState("none"); };
    canvas.addEventListener("webglcontextlost", lost);
    return () => { gone = true; canvas.removeEventListener("webglcontextlost", lost); stop?.(); };
  }, []);
  return (
    <div className="nx-entrance" ref={page} data-picture={state}>
      <canvas ref={picture} aria-hidden />
      {children}
      {state === "none" && <div className="nx-entrance-mark" aria-hidden><Mark size={240} /></div>}
    </div>
  );
}
