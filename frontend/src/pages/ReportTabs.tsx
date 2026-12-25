import { to } from "../addresses";
import { Ways } from "../parts";
import { MINE } from "../words/ai";
import { REPORTS } from "../words/reports";

/** The two views of Reports: the pages of the plan, and what comes to me by itself. */
export const ReportTabs = ({ value }: { value: "all" | "mine" }) => (
  <Ways label={REPORTS.all} value={value} tabs={[{ value: "all", label: REPORTS.all, href: to.reports() }, { value: "mine", label: MINE.tab, href: to.mine() }]} />
);
