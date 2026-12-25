import { Component, lazy, Suspense, type ComponentProps, type ComponentType, type ReactNode } from "react";
import { broke } from "../api/faults";
import type { Tells as Layer } from "./Tells";

type Loaded = { default: ComponentType<ComponentProps<typeof Layer>> };
/** It comes after the page itself, and only to whoever has the cards on. Where it does not arrive every page works as it did, without them. */
const Arrived = lazy(() => import("./Tells").then((m): Loaded => ({ default: m.Tells }), (): Loaded => ({ default: () => null })));

/** A fault in a card takes the cards away, and never the page under them. It is written down like any other (T125). */
class Alone extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  componentDidCatch(fault: unknown) {
    void broke(location.pathname, fault);
  }
  render() {
    return this.state.broken ? null : this.props.children;
  }
}
export const Tells = (props: ComponentProps<typeof Layer>) => <Alone><Suspense><Arrived {...props} /></Suspense></Alone>;
