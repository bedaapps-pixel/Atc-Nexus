import { useNavigate } from "react-router";
import { to } from "../addresses";
import type { Pairs } from "../api/pairs";
import type { Answered } from "../hooks";
import { Views } from "../parts";
import { FILES, PAIRS } from "../words/data";

/** The views of Data. Each is an address of its own. */
const TABS = [
  { value: "files", label: FILES, href: to.data() },
  { value: "twice", label: PAIRS.title, href: to.twice() },
];
/** The number on “Written twice?” is what somebody still has to look at. */
export function DataTabs({ value, pairs }: { value: "files" | "twice"; pairs: Answered<Pairs> }) {
  const go = useNavigate();
  const count = pairs.data ? pairs.data.toLook : pairs.busy ? null : undefined;
  return (
    <Views
      label="What is on this page"
      value={value}
      onChange={(next) => void go(TABS.find((t) => t.value === next)!.href)}
      tabs={TABS.map(({ value: of, label }) => ({ value: of, label, count: of === "twice" ? count : undefined }))}
    />
  );
}
