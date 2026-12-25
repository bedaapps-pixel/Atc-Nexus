import { lazy, type ComponentProps, type ComponentType } from "react";
import type { NexusRing as Ring } from "./NexusRing";

type Loaded = { default: ComponentType<ComponentProps<typeof Ring>> };
/** It comes after the page itself. Where it does not arrive every page works as it did, without the ring. */
export const NexusRing = lazy(() => import("./NexusRing").then((m): Loaded => ({ default: m.NexusRing }), (): Loaded => ({ default: () => null })));
