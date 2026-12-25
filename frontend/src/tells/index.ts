import { lazy, type ComponentProps, type ComponentType } from "react";
import type { Tells as Layer } from "./Tells";

type Loaded = { default: ComponentType<ComponentProps<typeof Layer>> };
/** It comes after the page itself, and only to whoever has the cards on. Where it does not arrive every page works as it did, without them. */
export const Tells = lazy(() => import("./Tells").then((m): Loaded => ({ default: m.Tells }), (): Loaded => ({ default: () => null })));
