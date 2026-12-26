import { lazy, Suspense, type ComponentProps, type ComponentType } from "react";
import { Alone } from "../Alone";
import type { Tells as Layer } from "./Tells";

type Loaded = { default: ComponentType<ComponentProps<typeof Layer>> };
/** It comes after the page itself, and only to whoever has the cards on. Where it does not arrive every page works as it did, without them. */
const Arrived = lazy(() => import("./Tells").then((m): Loaded => ({ default: m.Tells }), (): Loaded => ({ default: () => null })));

/** A fault in a card takes the cards away, and never the page under them. */
export const Tells = (props: ComponentProps<typeof Layer>) => <Alone><Suspense><Arrived {...props} /></Suspense></Alone>;
