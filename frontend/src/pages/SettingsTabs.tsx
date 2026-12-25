import { to } from "../addresses";
import { Ways } from "../parts";
import { LIST } from "../words/settings";
import { TITLE as RULES } from "../words/rules";

/** The views of Settings. Each is an address of its own: the rules are there before the first plan too. `excluded`: how many there are; null while that is read. */
export const SettingsTabs = ({ value, excluded }: { value: "excluded" | "rules"; excluded?: number | null }) => (
  <Ways
    label="What is set here"
    value={value}
    tabs={[
      { value: "excluded", label: LIST.title, href: to.settings(), count: excluded },
      { value: "rules", label: RULES, href: to.rules() },
    ]}
  />
);
