import { Component, type ReactNode } from "react";
import { broke } from "./api/faults";

/** A fault in what stands within stays there, and never takes the page with it. It is written down like any other (T125). */
export class Alone extends Component<{ children: ReactNode; /** What stands in its place, with the number of the fault once that is known. Left out: nothing. */ instead?: (number: string | null) => ReactNode }, { broken: boolean; number: string | null }> {
  state = { broken: false, number: null as string | null };
  static getDerivedStateFromError = () => ({ broken: true });
  componentDidCatch(fault: unknown) {
    void broke(location.pathname, fault).then((number) => this.setState({ number }));
  }
  render() {
    const { broken, number } = this.state;
    return broken ? this.props.instead?.(number) : this.props.children;
  }
}
