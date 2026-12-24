import { Failed, Loading, Section, SidePanel } from "hadi-ui";
import { toBuy, type Named } from "../api/buying";
import { keyOf } from "../api/materials";
import { useAnswer } from "../hooks";
import { Code, CopyText } from "../parts";
import { COPY } from "../words/buying";
import type { PanelProps } from "./SupplierPanel";

/** Not the panel yet: T063 builds it here. */
export function BuyPanel({ material, plan, months, onStop, onClose }: PanelProps & { material: Named & { n: number } }) {
  const { data, error, busy, again } = useAnswer(`${plan.revision} ${months} ${material.n}`, () => toBuy(material.n, plan.revision, months), onStop);
  return (
    <SidePanel title={<Code>{material.code}</Code>} sub={material.name} onClose={onClose} panelKey={keyOf(material)}>
      {error && !busy ? (
        <Failed title="The material could not be read" onRetry={again}>{error.message}</Failed>
      ) : data ? (
        <Section title="Request to send" level={3}><CopyText text={data.request} label={COPY.request} done="The request is copied." /></Section>
      ) : (
        <Loading rows={8} />
      )}
    </SidePanel>
  );
}
