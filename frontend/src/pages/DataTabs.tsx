import { to } from "../addresses";
import type { Pairs } from "../api/pairs";
import type { Answered } from "../hooks";
import { Ways } from "../parts";
import { FILES, PAIRS } from "../words/data";

/** The views of Data. Each is an address of its own. The number on “Written twice?” is what somebody still has to look at. */
export const DataTabs = ({ value, pairs }: { value: "files" | "twice"; pairs: Answered<Pairs> }) => (
  <Ways
    label="What is on this page"
    value={value}
    tabs={[
      { value: "files", label: FILES, href: to.data() },
      { value: "twice", label: PAIRS.title, href: to.twice(), count: pairs.data ? pairs.data.toLook : pairs.busy ? null : undefined },
    ]}
  />
);
