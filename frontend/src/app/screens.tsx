import { type ComponentType, lazy, type ReactNode, useState } from "react";
import { loadFile } from "@/lib/monitor";

export interface Screen {
  element: ReactNode;
  /** Reads the file early. A failure is left for the moment the screen is opened. */
  prepare: () => Promise<unknown>;
}

/** Each screen is a file of its own, read when it is first opened or shortly before. */
export function screen<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K): Screen {
  let ready: ComponentType | undefined;
  const keep = (file: Record<K, ComponentType>) => (ready = file[name]);
  const Later = lazy(() => loadFile(load).then((file) => ({ default: keep(file) })));
  function Show() {
    // A file that is here is drawn at once; React holds back a lazy one for 0.3 s after a loading sign.
    const [Shown] = useState(() => ready ?? Later);
    return <Shown />;
  }
  return { element: <Show />, prepare: () => load().then(keep, () => undefined) };
}
