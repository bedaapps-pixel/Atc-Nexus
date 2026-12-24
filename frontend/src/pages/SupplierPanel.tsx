import { Failed, Loading, Section, SidePanel } from "hadi-ui";
import { supplier, type Call } from "../api/buying";
import { useAnswer } from "../hooks";
import { CopyText } from "../parts";
import { COPY, UNNAMED } from "../words/buying";
import type { TabProps } from "./BuyingView";

/** Not the panel yet: T062 builds it here. */
export function SupplierPanel({ call, plan, months, view, onStop }: TabProps & { call: Call }) {
  const { data, error, busy, again } = useAnswer(`${plan.revision} ${months} ${call.key}`, () => supplier(call.key, plan.revision, months), onStop);
  return (
    <SidePanel title={call.supplier || UNNAMED} onClose={view.close} panelKey={call.key}>
      {error && !busy ? (
        <Failed title="The supplier could not be read" onRetry={again}>{error.message}</Failed>
      ) : data ? (
        <Section title="Message to send" level={3}><CopyText text={data.message} label={COPY.message} done="The message is copied." /></Section>
      ) : (
        <Loading rows={8} />
      )}
    </SidePanel>
  );
}
