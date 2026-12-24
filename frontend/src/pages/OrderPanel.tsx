import { Failed, Loading, SidePanel, Status } from "hadi-ui";
import { order } from "../api/orders";
import { useAnswer } from "../hooks";
import { Code, type PageProps } from "../parts";
import { STATE } from "../words/orders";

export interface PanelProps extends PageProps {
  /** The row of the order in this plan. */
  n: number;
  /** The part to begin at: a kind of `TODO`, from the button that was pressed. */
  part: string;
  onClose: () => void;
  /** Opens another order here, by its number: Back returns to this one. */
  onFollow: (ref: string) => void;
}

/** Not the panel yet: T061 builds it here. */
export function OrderPanel({ n, plan, onStop, onClose }: PanelProps) {
  const { data, error, busy, again } = useAnswer(`${plan.revision} ${n}`, () => order(n, plan.revision), onStop);
  if (!data || error)
    return (
      <SidePanel title="Order" onClose={onClose} panelKey={String(n)}>
        {error && !busy ? <Failed title="The order could not be read" onRetry={again}>{error.message}</Failed> : <Loading rows={8} />}
      </SidePanel>
    );
  return (
    <SidePanel title={<Code>{data.order.ref}</Code>} sub={data.order.product} onClose={onClose} panelKey={data.order.ref}>
      <Status tone={STATE[data.order.status].tone}>{STATE[data.order.status].label}</Status>
      <p>{STATE[data.order.status].means}</p>
    </SidePanel>
  );
}
